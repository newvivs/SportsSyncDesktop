import type { Express, Request, Response, NextFunction } from "express";
import { type Server } from "http";
import { storage } from "./storage";
import OpenAI from "openai";
import { aiTools, executeToolCall } from "./ai-tools";
import bcrypt from "bcrypt";
import crypto from "crypto";
import multer from "multer";
import path from "path";
import fs from "fs";
import sgMail from "@sendgrid/mail";
import { 
  insertOrganizationSchema, 
  insertTeamSchema, 
  insertEventSchema,
  insertTournamentSchema,
  insertBracketGameSchema,
  insertPlayerStatSchema,
  type OrgRole,
  type TeamRole,
  type TournamentFormat,
  organizationMembers,
  orgMemberFees,
  waiverFields,
  teamMembers,
  feeOptions,
  PLAN_LIMITS,
} from "@shared/schema";
import { db } from "./db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getUncachableStripeClient } from "./stripeClient";

const uploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `avatar-${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`);
  },
});

const upload = multer({
  storage: uploadStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [".jpg", ".jpeg", ".png", ".gif", ".webp"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  },
});

const waiverUploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `waiver-${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`);
  },
});

const waiverUpload = multer({
  storage: waiverUploadStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [".pdf", ".jpg", ".jpeg", ".png", ".gif", ".webp", ".doc", ".docx"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only PDF, image, and document files are allowed"));
    }
  },
});

if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
}

async function sendInviteEmail(email: string, inviteUrl: string, teamName: string, inviterName: string, role: string) {
  if (!process.env.SENDGRID_API_KEY) {
    throw new Error("Email service is not configured. Please set up the SENDGRID_API_KEY secret.");
  }
  if (!process.env.SENDGRID_FROM_EMAIL) {
    throw new Error("Sender email is not configured. Please set the SENDGRID_FROM_EMAIL environment variable to a verified sender email.");
  }

  const fromEmail = process.env.SENDGRID_FROM_EMAIL;

  function formatRole(r: string) {
    switch (r) {
      case "team_manager": return "Team Manager";
      case "assistant_coach": return "Assistant Coach";
      default: return r.charAt(0).toUpperCase() + r.slice(1);
    }
  }

  const msg = {
    to: email,
    from: fromEmail,
    subject: `You're invited to join ${teamName} on SportSync`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="text-align: center; margin-bottom: 30px;">
          <h1 style="color: #0d9488; margin: 0;">SportSync</h1>
        </div>
        <h2 style="color: #333;">You're Invited!</h2>
        <p style="color: #555; font-size: 16px; line-height: 1.6;">
          ${inviterName} has invited you to join <strong>${teamName}</strong> as a <strong>${formatRole(role)}</strong>.
        </p>
        <p style="color: #555; font-size: 16px; line-height: 1.6;">
          Click the button below to create your account and join the team:
        </p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${inviteUrl}" style="display: inline-block; background: #0d9488; color: white; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 16px;">
            Join ${teamName}
          </a>
        </div>
        <p style="color: #888; font-size: 14px; line-height: 1.6;">
          Or copy and paste this link into your browser:<br>
          <a href="${inviteUrl}" style="color: #0d9488;">${inviteUrl}</a>
        </p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;" />
        <p style="color: #999; font-size: 12px;">This invitation expires in 7 days. If you didn't expect this email, you can safely ignore it.</p>
      </div>
    `,
  };

  await sgMail.send(msg);
  return true;
}

async function sendEventNotificationEmails(teamId: number, createdEvents: any[], creatorUserId: string) {
  if (!process.env.SENDGRID_API_KEY || !process.env.SENDGRID_FROM_EMAIL) {
    console.log("SendGrid not configured, skipping event notification emails");
    return;
  }

  const fromEmail = process.env.SENDGRID_FROM_EMAIL;
  const members = await storage.getTeamMembers(teamId);
  const team = await storage.getTeam(teamId);
  const creator = await storage.getUser(creatorUserId);
  if (!team || !creator) return;

  const recipientEmails = members
    .filter(m => m.user?.email && m.userId !== creatorUserId)
    .map(m => m.user!.email);

  if (recipientEmails.length === 0) return;

  const eventSummary = createdEvents.length === 1
    ? `<strong>${createdEvents[0].title}</strong> on ${new Date(createdEvents[0].startTime).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })} at ${new Date(createdEvents[0].startTime).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`
    : `<strong>${createdEvents[0].title}</strong> (${createdEvents.length} recurring events starting ${new Date(createdEvents[0].startTime).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })})`;

  const eventList = createdEvents.slice(0, 5).map(e =>
    `<li style="margin-bottom:4px;">${new Date(e.startTime).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} at ${new Date(e.startTime).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}${e.location ? ` — ${e.location}` : ""}</li>`
  ).join("");
  const moreText = createdEvents.length > 5 ? `<p style="color:#888;font-size:14px;">...and ${createdEvents.length - 5} more events</p>` : "";

  for (const email of recipientEmails) {
    try {
      await sgMail.send({
        to: email,
        from: fromEmail,
        subject: `New Event: ${createdEvents[0].title} — ${team.name}`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
            <div style="text-align:center;margin-bottom:30px;">
              <h1 style="color:#0d9488;margin:0;">SportSync</h1>
            </div>
            <h2 style="color:#333;">New Event Scheduled</h2>
            <p style="color:#555;font-size:16px;line-height:1.6;">
              ${creator.firstName} ${creator.lastName} has scheduled a new event for <strong>${team.name}</strong>:
            </p>
            <div style="background:#f8fffe;border:1px solid #e0f2f1;border-radius:8px;padding:16px;margin:20px 0;">
              <p style="margin:0 0 8px;font-size:16px;">${eventSummary}</p>
              ${createdEvents[0].location ? `<p style="margin:0;color:#666;">Location: ${createdEvents[0].location}</p>` : ""}
              ${createdEvents.length > 1 ? `<ul style="margin-top:12px;padding-left:20px;color:#555;">${eventList}</ul>${moreText}` : ""}
            </div>
            <p style="color:#555;font-size:14px;">Log in to SportSync to RSVP and view full details.</p>
            <hr style="border:none;border-top:1px solid #eee;margin:30px 0;" />
            <p style="color:#999;font-size:12px;">You received this because you are a member of ${team.name}.</p>
          </div>
        `,
      });
    } catch (err) {
      console.error(`Failed to send event notification to ${email}:`, err);
    }
  }

  for (const event of createdEvents) {
    await storage.recordNotification(event.id, "event_created");
  }
}

async function sendEventReminderEmails(event: any) {
  if (!process.env.SENDGRID_API_KEY || !process.env.SENDGRID_FROM_EMAIL) return;

  const alreadySent = await storage.hasNotificationBeenSent(event.id, "event_reminder");
  if (alreadySent) return;

  const fromEmail = process.env.SENDGRID_FROM_EMAIL;
  const members = await storage.getTeamMembers(event.teamId);
  const team = await storage.getTeam(event.teamId);
  if (!team) return;

  const recipientEmails = members
    .filter(m => m.user?.email)
    .map(m => m.user!.email);

  if (recipientEmails.length === 0) return;

  const eventDate = new Date(event.startTime).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const eventTime = new Date(event.startTime).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

  for (const email of recipientEmails) {
    try {
      await sgMail.send({
        to: email,
        from: fromEmail,
        subject: `Reminder: ${event.title} tomorrow — ${team.name}`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;">
            <div style="text-align:center;margin-bottom:30px;">
              <h1 style="color:#0d9488;margin:0;">SportSync</h1>
            </div>
            <h2 style="color:#333;">Event Reminder</h2>
            <p style="color:#555;font-size:16px;line-height:1.6;">
              This is a reminder that you have an upcoming event for <strong>${team.name}</strong>:
            </p>
            <div style="background:#fffbeb;border:1px solid #fef3c7;border-radius:8px;padding:16px;margin:20px 0;">
              <p style="margin:0 0 8px;font-size:18px;font-weight:bold;color:#333;">${event.title}</p>
              <p style="margin:0 0 4px;color:#555;">Date: ${eventDate}</p>
              <p style="margin:0 0 4px;color:#555;">Time: ${eventTime}</p>
              ${event.location ? `<p style="margin:0;color:#555;">Location: ${event.location}</p>` : ""}
            </div>
            <p style="color:#555;font-size:14px;">Log in to SportSync to RSVP or update your response.</p>
            <hr style="border:none;border-top:1px solid #eee;margin:30px 0;" />
            <p style="color:#999;font-size:12px;">You received this because you are a member of ${team.name}.</p>
          </div>
        `,
      });
    } catch (err) {
      console.error(`Failed to send reminder to ${email}:`, err);
    }
  }

  await storage.recordNotification(event.id, "event_reminder");
}

let openai: OpenAI | null = null;
function getOpenAI() {
  if (!openai && process.env.AI_INTEGRATIONS_OPENAI_API_KEY) {
    openai = new OpenAI({
      apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    });
  }
  return openai;
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  next();
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {

  // ─── Auth Routes ───────────────────────────────────────────────

  app.post("/api/auth/register", async (req: Request, res: Response) => {
    try {
      const registerSchema = z.object({
        username: z.string().min(3, "Username must be at least 3 characters"),
        password: z.string().min(6, "Password must be at least 6 characters"),
        email: z.string().email("Invalid email address"),
        firstName: z.string().min(1, "First name is required"),
        lastName: z.string().min(1, "Last name is required"),
        phone: z.string().optional(),
        dateOfBirth: z.string().optional(),
      });
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid data", details: parsed.error.errors });
      }

      if (parsed.data.dateOfBirth) {
        const dob = new Date(parsed.data.dateOfBirth);
        const today = new Date();
        let age = today.getFullYear() - dob.getFullYear();
        const monthDiff = today.getMonth() - dob.getMonth();
        if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
          age--;
        }
        if (age < 18) {
          return res.status(400).json({ 
            error: "Players under 18 cannot create accounts. A parent or guardian must register and manage the player's profile." 
          });
        }
      }

      const existingUsername = await storage.getUserByUsername(parsed.data.username);
      if (existingUsername) {
        return res.status(409).json({ error: "Username already taken" });
      }
      const existingEmail = await storage.getUserByEmail(parsed.data.email);
      if (existingEmail) {
        return res.status(409).json({ error: "Email already in use" });
      }

      const hashedPassword = await bcrypt.hash(parsed.data.password, 10);
      const user = await storage.createUser({
        username: parsed.data.username,
        password: hashedPassword,
        email: parsed.data.email,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        phone: parsed.data.phone,
        dateOfBirth: parsed.data.dateOfBirth ? new Date(parsed.data.dateOfBirth) : undefined,
      });

      req.session.userId = user.id;
      const { password: _, ...safeUser } = user;
      res.status(201).json(safeUser);
    } catch (error) {
      console.error("Error registering:", error);
      res.status(500).json({ error: "Failed to register" });
    }
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const loginSchema = z.object({
        username: z.string().min(1),
        password: z.string().min(1),
      });
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Username and password are required" });
      }

      const user = await storage.getUserByUsername(parsed.data.username);
      if (!user) {
        return res.status(401).json({ error: "Invalid username or password" });
      }

      const validPassword = await bcrypt.compare(parsed.data.password, user.password);
      if (!validPassword) {
        return res.status(401).json({ error: "Invalid username or password" });
      }

      req.session.userId = user.id;
      const { password: _, ...safeUser } = user;
      res.json(safeUser);
    } catch (error) {
      console.error("Error logging in:", error);
      res.status(500).json({ error: "Failed to login" });
    }
  });

  app.post("/api/auth/logout", (req: Request, res: Response) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ error: "Failed to logout" });
      }
      res.clearCookie("connect.sid");
      res.json({ message: "Logged out" });
    });
  });

  app.get("/api/auth/me", async (req: Request, res: Response) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    try {
      const user = await storage.getUser(req.session.userId);
      if (!user) {
        return res.status(401).json({ error: "User not found" });
      }
      const { password: _, ...safeUser } = user;

      const orgMemberships = await storage.getOrganizationsByUser(user.id);
      const teamMemberships = await storage.getTeamsByUser(user.id);

      const orgRoles: { orgId: number; orgName: string; role: OrgRole | undefined }[] = [];
      for (const org of orgMemberships) {
        const role = await storage.getUserOrgRole(org.id, user.id);
        orgRoles.push({ orgId: org.id, orgName: org.name, role });
      }

      const teamRoles: { teamId: number; teamName: string; role: TeamRole | undefined }[] = [];
      for (const team of teamMemberships) {
        const role = await storage.getUserTeamRole(team.id, user.id);
        teamRoles.push({ teamId: team.id, teamName: team.name, role });
      }

      res.json({ 
        ...safeUser, 
        orgRoles,
        teamRoles,
      });
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ error: "Failed to fetch user" });
    }
  });

  // ─── Public Invitation Routes (no auth required) ───────────────

  app.get("/api/invites/:token", async (req: Request, res: Response) => {
    try {
      const invite = await storage.getInvitationByToken(req.params.token);
      if (!invite) {
        return res.status(404).json({ error: "Invitation not found" });
      }
      if (invite.status !== "pending") {
        return res.status(410).json({ error: "This invitation has already been used or cancelled" });
      }
      if (new Date() > new Date(invite.expiresAt)) {
        await storage.updateInvitationStatus(invite.id, "expired");
        return res.status(410).json({ error: "This invitation has expired" });
      }

      const team = await storage.getTeam(invite.teamId);
      const inviter = await storage.getUser(invite.invitedBy);

      res.json({
        id: invite.id,
        email: invite.email,
        role: invite.role,
        teamName: team?.name || "Unknown Team",
        teamSport: team?.sport,
        organizationId: team?.organizationId,
        inviterName: inviter ? `${inviter.firstName} ${inviter.lastName}` : "A team admin",
        expiresAt: invite.expiresAt,
      });
    } catch (error) {
      console.error("Error fetching invitation:", error);
      res.status(500).json({ error: "Failed to fetch invitation" });
    }
  });

  app.post("/api/auth/register-invite", upload.single("avatar"), async (req: Request, res: Response) => {
    try {
      const registerSchema = z.object({
        token: z.string().min(1, "Invitation token is required"),
        username: z.string().min(3, "Username must be at least 3 characters"),
        password: z.string().min(6, "Password must be at least 6 characters"),
        firstName: z.string().min(1, "First name is required"),
        lastName: z.string().min(1, "Last name is required"),
        phone: z.string().optional(),
        dateOfBirth: z.string().optional(),
        playerFirstName: z.string().optional(),
        playerLastName: z.string().optional(),
        playerDateOfBirth: z.string().optional(),
        playerHeight: z.string().optional(),
      });
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid data", details: parsed.error.errors });
      }

      const invite = await storage.getInvitationByToken(parsed.data.token);
      if (!invite) {
        return res.status(404).json({ error: "Invitation not found" });
      }
      if (invite.status !== "pending") {
        return res.status(410).json({ error: "This invitation has already been used or cancelled" });
      }
      if (new Date() > new Date(invite.expiresAt)) {
        await storage.updateInvitationStatus(invite.id, "expired");
        return res.status(410).json({ error: "This invitation has expired" });
      }

      if (parsed.data.dateOfBirth) {
        const dob = new Date(parsed.data.dateOfBirth);
        const today = new Date();
        let age = today.getFullYear() - dob.getFullYear();
        const monthDiff = today.getMonth() - dob.getMonth();
        if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
          age--;
        }
        if (age < 18) {
          return res.status(400).json({
            error: "Players under 18 cannot create accounts. A parent or guardian must register and manage the player's profile."
          });
        }
      }

      const existingUsername = await storage.getUserByUsername(parsed.data.username);
      if (existingUsername) {
        return res.status(409).json({ error: "Username already taken" });
      }
      const existingEmail = await storage.getUserByEmail(invite.email);
      if (existingEmail) {
        return res.status(409).json({ error: "An account with this email already exists. Please log in instead." });
      }

      const hashedPassword = await bcrypt.hash(parsed.data.password, 10);
      const avatarUrl = req.file ? `/uploads/${req.file.filename}` : undefined;

      const user = await storage.createUser({
        username: parsed.data.username,
        password: hashedPassword,
        email: invite.email,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        phone: parsed.data.phone,
        dateOfBirth: parsed.data.dateOfBirth ? new Date(parsed.data.dateOfBirth) : undefined,
        avatarUrl,
      });

      await storage.addTeamMember({
        teamId: invite.teamId,
        userId: user.id,
        role: invite.role as TeamRole,
        jerseyNumber: invite.jerseyNumber,
        position: invite.position,
        playerFirstName: parsed.data.playerFirstName,
        playerLastName: parsed.data.playerLastName,
        playerDateOfBirth: parsed.data.playerDateOfBirth,
        playerHeight: parsed.data.playerHeight,
      });

      const team = await storage.getTeam(invite.teamId);
      if (team) {
        const isOrgMember = await storage.isOrgMember(team.organizationId, user.id);
        if (!isOrgMember) {
          await storage.addOrgMember({
            organizationId: team.organizationId,
            userId: user.id,
            role: "member" as OrgRole,
          });
        }
      }

      await storage.updateInvitationStatus(invite.id, "accepted");

      req.session.userId = user.id;
      const { password: _, ...safeUser } = user;
      res.status(201).json(safeUser);
    } catch (error) {
      console.error("Error registering via invite:", error);
      res.status(500).json({ error: "Failed to register" });
    }
  });

  const express = await import("express");
  app.use("/uploads", express.default.static(uploadsDir));

  // ─── All routes below require authentication ───────────────────

  app.use("/api/organizations", requireAuth);
  app.use("/api/teams", requireAuth);
  app.use("/api/team-members", requireAuth);
  app.use("/api/team-member-fees", requireAuth);
  app.use("/api/org-members", requireAuth);
  app.use("/api/org-member-fees", requireAuth);
  app.use("/api/waivers", requireAuth);
  app.use("/api/events", requireAuth);
  app.use("/api/messages", requireAuth);
  app.use("/api/user", requireAuth);
  app.use("/api/ai", requireAuth);
  app.use("/api/stripe/create-checkout", requireAuth);
  app.use("/api/stripe/checkout-success", requireAuth);

  // ─── Stripe Payment Routes ─────────────────────────────────────

  app.post("/api/stripe/create-checkout", async (req: Request, res: Response) => {
    try {
      const { feeAssignmentId, feeType } = req.body;
      if (!feeAssignmentId || !feeType || !["org", "team"].includes(feeType)) {
        return res.status(400).json({ error: "feeAssignmentId and feeType (org|team) are required" });
      }

      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ error: "User not found" });

      let feeAssignment: any;
      let feeOption: any;

      if (feeType === "org") {
        feeAssignment = await storage.getOrgMemberFeeById(feeAssignmentId);
        if (!feeAssignment) return res.status(404).json({ error: "Fee assignment not found" });
        const orgMember = await storage.getOrgMemberById(feeAssignment.orgMemberId);
        if (!orgMember || orgMember.userId !== userId) {
          return res.status(403).json({ error: "Not authorized to pay this fee" });
        }
        const fees = await storage.getOrgMemberFees(feeAssignment.orgMemberId);
        const match = fees.find(f => f.id === feeAssignmentId);
        feeOption = match?.feeOption;
      } else {
        feeAssignment = await storage.getTeamMemberFeeById(feeAssignmentId);
        if (!feeAssignment) return res.status(404).json({ error: "Fee assignment not found" });
        const teamMember = await storage.getTeamMemberById(feeAssignment.teamMemberId);
        if (!teamMember || teamMember.userId !== userId) {
          return res.status(403).json({ error: "Not authorized to pay this fee" });
        }
        const fees = await storage.getTeamMemberFees(feeAssignment.teamMemberId);
        const match = fees.find(f => f.id === feeAssignmentId);
        feeOption = match?.feeOption;
      }

      if (!feeOption) return res.status(404).json({ error: "Fee option not found" });

      if (feeAssignment.paymentStatus === "paid") {
        return res.status(400).json({ error: "This fee has already been paid" });
      }

      const stripe = await getUncachableStripeClient();

      let customerId = user.stripeCustomerId;
      if (!customerId) {
        const customer = await stripe.customers.create({
          email: user.email,
          name: `${user.firstName} ${user.lastName}`,
          metadata: { userId: user.id },
        });
        await storage.updateUserStripeCustomerId(user.id, customer.id);
        customerId = customer.id;
      }

      const amountCents = Math.round(parseFloat(feeOption.amount) * 100);
      const feeName = feeOption.name || `Fee - $${parseFloat(feeOption.amount).toFixed(2)}/${feeOption.frequency}`;

      let lineItems: any[];
      if (feeOption.stripePriceId) {
        lineItems = [{ price: feeOption.stripePriceId, quantity: 1 }];
      } else {
        lineItems = [{
          price_data: {
            currency: 'usd',
            product_data: {
              name: feeName,
              description: `${feeOption.frequency} fee${feeOption.attendance > 0 ? ` (${feeOption.attendance}x attendance)` : ''}`,
            },
            unit_amount: amountCents,
          },
          quantity: 1,
        }];
      }

      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        payment_method_types: ['card'],
        line_items: lineItems,
        mode: 'payment',
        success_url: `${baseUrl}/api/stripe/checkout-success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${baseUrl}/organizations`,
        metadata: {
          feeAssignmentId: String(feeAssignmentId),
          feeType,
          userId: user.id,
        },
      });

      if (feeType === "org") {
        await storage.updateOrgMemberFeePayment(feeAssignmentId, {
          paymentStatus: "unpaid",
          stripeCheckoutSessionId: session.id,
        });
      } else {
        await storage.updateTeamMemberFeePayment(feeAssignmentId, {
          paymentStatus: "unpaid",
          stripeCheckoutSessionId: session.id,
        });
      }

      res.json({ url: session.url });
    } catch (error: any) {
      console.error("Error creating checkout session:", error);
      res.status(500).json({ error: "Failed to create checkout session" });
    }
  });

  app.get("/api/stripe/checkout-success", async (req: Request, res: Response) => {
    try {
      const sessionId = req.query.session_id as string;
      if (!sessionId) {
        return res.redirect("/organizations?payment=error");
      }

      const stripe = await getUncachableStripeClient();
      const session = await stripe.checkout.sessions.retrieve(sessionId);

      if (session.payment_status === "paid") {
        const { feeAssignmentId, feeType } = session.metadata || {};
        if (feeAssignmentId && feeType) {
          const id = parseInt(feeAssignmentId);
          const storedFee = feeType === "org"
            ? await storage.getOrgMemberFeeById(id)
            : await storage.getTeamMemberFeeById(id);

          if (storedFee && storedFee.stripeCheckoutSessionId === sessionId && storedFee.paymentStatus !== "paid") {
            const paymentData = {
              paymentStatus: "paid" as const,
              stripePaymentIntentId: session.payment_intent as string,
              paidAt: new Date(),
            };

            if (feeType === "org") {
              await storage.updateOrgMemberFeePayment(id, paymentData);
            } else {
              await storage.updateTeamMemberFeePayment(id, paymentData);
            }
          }
        }
      }

      return res.redirect("/organizations?payment=success");
    } catch (error: any) {
      console.error("Error processing checkout success:", error);
      return res.redirect("/organizations?payment=error");
    }
  });

  // ─── Subscription Plan Routes ─────────────────────────────────

  app.post("/api/subscription/select-plan", requireAuth, async (req: Request, res: Response) => {
    try {
      const { tier } = req.body;
      if (!tier || !["starter", "pro", "enterprise"].includes(tier)) {
        return res.status(400).json({ error: "Invalid plan tier" });
      }

      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      if (!user) return res.status(401).json({ error: "User not found" });

      if (tier === "starter") {
        await storage.updateUserSubscription(userId, "starter");
        return res.json({ success: true, tier: "starter" });
      }

      if (tier === "enterprise") {
        return res.json({ success: true, tier: "enterprise", contactSales: true });
      }

      if (tier === "pro") {
        const stripe = await getUncachableStripeClient();

        let customerId = user.stripeCustomerId;
        if (!customerId) {
          const customer = await stripe.customers.create({
            email: user.email,
            name: `${user.firstName} ${user.lastName}`,
            metadata: { userId: user.id },
          });
          await storage.updateUserStripeCustomerId(user.id, customer.id);
          customerId = customer.id;
        }

        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const session = await stripe.checkout.sessions.create({
          customer: customerId,
          payment_method_types: ['card'],
          line_items: [{
            price_data: {
              currency: 'usd',
              product_data: {
                name: 'SportSync Pro',
                description: 'Unlimited teams, AI Assistant, advanced scheduling, tournament management, and priority support',
              },
              unit_amount: 2900,
              recurring: { interval: 'month' },
            },
            quantity: 1,
          }],
          mode: 'subscription',
          success_url: `${baseUrl}/api/subscription/success?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${baseUrl}/select-plan?cancelled=true`,
          metadata: {
            userId: user.id,
            tier: 'pro',
          },
        });

        return res.json({ success: true, tier: "pro", checkoutUrl: session.url });
      }
    } catch (error: any) {
      console.error("Error selecting plan:", error);
      res.status(500).json({ error: "Failed to process plan selection" });
    }
  });

  app.get("/api/subscription/success", requireAuth, async (req: Request, res: Response) => {
    try {
      const sessionId = req.query.session_id as string;
      if (!sessionId) {
        return res.redirect("/select-plan?error=missing_session");
      }

      const stripe = await getUncachableStripeClient();
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const userId = req.session.userId!;

      if (session.metadata?.userId !== userId) {
        return res.redirect("/select-plan?error=invalid_session");
      }

      if (session.payment_status === "paid" || session.status === "complete") {
        const subscriptionId = session.subscription as string;
        await storage.updateUserSubscription(userId, "pro", subscriptionId);
      }

      return res.redirect("/dashboard?subscription=success");
    } catch (error: any) {
      console.error("Error processing subscription success:", error);
      return res.redirect("/select-plan?error=processing");
    }
  });

  app.get("/api/subscription/usage", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      const tier = user?.subscriptionTier || "starter";
      const limits = PLAN_LIMITS[tier] || PLAN_LIMITS.starter;
      const orgCount = await storage.countUserOrganizations(userId);
      const teamCount = await storage.countUserTeams(userId);
      res.json({
        tier,
        organizations: { current: orgCount, limit: limits.maxOrganizations === Infinity ? null : limits.maxOrganizations },
        teams: { current: teamCount, limit: limits.maxTeams === Infinity ? null : limits.maxTeams },
      });
    } catch (error) {
      console.error("Error fetching usage:", error);
      res.status(500).json({ error: "Failed to fetch usage" });
    }
  });

  // ─── Organizations (scoped to user memberships) ────────────────

  app.get("/api/organizations", async (req: Request, res: Response) => {
    try {
      const orgs = await storage.getOrganizationsByUser(req.session.userId!);
      res.json(orgs);
    } catch (error) {
      console.error("Error fetching organizations:", error);
      res.status(500).json({ error: "Failed to fetch organizations" });
    }
  });

  app.get("/api/organizations/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canRead = await storage.canReadOrg(id, userId);
      if (!canRead) {
        return res.status(403).json({ error: "Access denied" });
      }
      const org = await storage.getOrganization(id);
      if (!org) {
        return res.status(404).json({ error: "Organization not found" });
      }
      res.json(org);
    } catch (error) {
      console.error("Error fetching organization:", error);
      res.status(500).json({ error: "Failed to fetch organization" });
    }
  });

  app.post("/api/organizations", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      const tier = user?.subscriptionTier || "starter";
      const limits = PLAN_LIMITS[tier] || PLAN_LIMITS.starter;
      const orgCount = await storage.countUserOrganizations(userId);
      if (orgCount >= limits.maxOrganizations) {
        return res.status(403).json({
          error: "plan_limit",
          message: `Your ${tier} plan allows up to ${limits.maxOrganizations} organization${limits.maxOrganizations === 1 ? '' : 's'}. Upgrade to create more.`,
          currentCount: orgCount,
          limit: limits.maxOrganizations,
          tier,
        });
      }

      const parsed = insertOrganizationSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid data", details: parsed.error.errors });
      }
      const org = await storage.createOrganization(parsed.data);
      await storage.addOrgMember({
        organizationId: org.id,
        userId,
        role: "admin" as OrgRole,
      });
      res.status(201).json(org);
    } catch (error) {
      console.error("Error creating organization:", error);
      res.status(500).json({ error: "Failed to create organization" });
    }
  });

  app.post("/api/organizations/:id/logo", upload.single("logo"), async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(id, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      if (!req.file) {
        return res.status(400).json({ error: "No image file provided" });
      }
      const logoUrl = `/uploads/${req.file.filename}`;
      const org = await storage.updateOrganization(id, { logoUrl });
      if (!org) {
        return res.status(404).json({ error: "Organization not found" });
      }
      res.json(org);
    } catch (error) {
      console.error("Error uploading org logo:", error);
      res.status(500).json({ error: "Failed to upload logo" });
    }
  });

  app.patch("/api/organizations/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(id, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const org = await storage.updateOrganization(id, req.body);
      if (!org) {
        return res.status(404).json({ error: "Organization not found" });
      }
      res.json(org);
    } catch (error) {
      console.error("Error updating organization:", error);
      res.status(500).json({ error: "Failed to update organization" });
    }
  });

  app.delete("/api/organizations/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(id, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      await storage.deleteOrganization(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting organization:", error);
      res.status(500).json({ error: "Failed to delete organization" });
    }
  });

  // ─── Fee Options ─────────────────────────────────────

  app.get("/api/organizations/:id/fees", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canRead = await storage.canReadOrg(orgId, userId);
      if (!canRead) {
        return res.status(403).json({ error: "Access denied" });
      }
      const fees = await storage.getFeeOptionsByOrg(orgId);
      res.json(fees);
    } catch (error) {
      console.error("Error fetching fee options:", error);
      res.status(500).json({ error: "Failed to fetch fee options" });
    }
  });

  app.post("/api/organizations/:id/fees", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(orgId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const { name, amount, frequency, attendance } = req.body;
      if (!amount || !frequency) {
        return res.status(400).json({ error: "Amount and frequency are required" });
      }
      if (!["weekly", "monthly", "yearly"].includes(frequency)) {
        return res.status(400).json({ error: "Frequency must be weekly, monthly, or yearly" });
      }
      const fee = await storage.createFeeOption({
        organizationId: orgId,
        name,
        amount: String(amount),
        frequency,
        attendance: attendance != null && attendance !== "" ? parseInt(attendance) || 0 : 0,
      });
      res.status(201).json(fee);
    } catch (error) {
      console.error("Error creating fee option:", error);
      res.status(500).json({ error: "Failed to create fee option" });
    }
  });

  app.delete("/api/organizations/:orgId/fees/:feeId", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.orgId);
      const feeId = parseInt(req.params.feeId);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(orgId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      await storage.deleteFeeOption(feeId);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting fee option:", error);
      res.status(500).json({ error: "Failed to delete fee option" });
    }
  });

  // ─── Waivers ─────────────────────────────────────

  app.get("/api/organizations/:id/waivers", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canRead = await storage.canReadOrg(orgId, userId);
      if (!canRead) {
        return res.status(403).json({ error: "Access denied" });
      }
      const orgWaivers = await storage.getWaiversByOrg(orgId);
      res.json(orgWaivers);
    } catch (error) {
      console.error("Error fetching waivers:", error);
      res.status(500).json({ error: "Failed to fetch waivers" });
    }
  });

  app.post("/api/organizations/:id/waivers", waiverUpload.single("file"), async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(orgId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const { title, content } = req.body;
      if (!title) {
        return res.status(400).json({ error: "Title is required" });
      }
      if ((!content || !content.trim()) && !req.file) {
        return res.status(400).json({ error: "Either waiver content or a file upload is required" });
      }
      const fileUrl = req.file ? `/uploads/${req.file.filename}` : undefined;
      const waiver = await storage.createWaiver({
        organizationId: orgId,
        title,
        content: content || "",
        fileUrl: fileUrl || null,
      });
      res.status(201).json(waiver);
    } catch (error) {
      console.error("Error creating waiver:", error);
      res.status(500).json({ error: "Failed to create waiver" });
    }
  });

  app.patch("/api/waivers/:id", async (req: Request, res: Response) => {
    try {
      const waiverId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const waiver = await storage.getWaiver(waiverId);
      if (!waiver) {
        return res.status(404).json({ error: "Waiver not found" });
      }
      const canWrite = await storage.canWriteOrg(waiver.organizationId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const { title, content } = req.body;
      const updated = await storage.updateWaiver(waiverId, { title, content });
      res.json(updated);
    } catch (error) {
      console.error("Error updating waiver:", error);
      res.status(500).json({ error: "Failed to update waiver" });
    }
  });

  app.delete("/api/waivers/:id", async (req: Request, res: Response) => {
    try {
      const waiverId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const waiver = await storage.getWaiver(waiverId);
      if (!waiver) {
        return res.status(404).json({ error: "Waiver not found" });
      }
      const canWrite = await storage.canWriteOrg(waiver.organizationId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      await storage.deleteWaiver(waiverId);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting waiver:", error);
      res.status(500).json({ error: "Failed to delete waiver" });
    }
  });

  // ─── Waiver Fields (Annotation) ─────────────────────────────────────

  app.get("/api/waivers/:id/fields", async (req: Request, res: Response) => {
    try {
      const waiverId = parseInt(req.params.id);
      const waiver = await storage.getWaiver(waiverId);
      if (!waiver) return res.status(404).json({ error: "Waiver not found" });
      const userId = req.session.userId!;
      const canRead = await storage.canReadOrg(waiver.organizationId, userId);
      if (!canRead) return res.status(403).json({ error: "Access denied" });
      const fields = await storage.getWaiverFields(waiverId);
      res.json(fields);
    } catch (error) {
      console.error("Error fetching waiver fields:", error);
      res.status(500).json({ error: "Failed to fetch waiver fields" });
    }
  });

  app.post("/api/waivers/:id/fields", async (req: Request, res: Response) => {
    try {
      const waiverId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const waiver = await storage.getWaiver(waiverId);
      if (!waiver) return res.status(404).json({ error: "Waiver not found" });
      const canWrite = await storage.canWriteOrg(waiver.organizationId, userId);
      if (!canWrite) return res.status(403).json({ error: "Access denied" });
      const { fieldType, pageNumber, xPercent, yPercent, widthPercent, heightPercent, label, required } = req.body;
      if (!fieldType || xPercent == null || yPercent == null || widthPercent == null || heightPercent == null) {
        return res.status(400).json({ error: "Missing required field properties" });
      }
      const field = await storage.createWaiverField({
        waiverId,
        fieldType,
        pageNumber: pageNumber || 1,
        xPercent,
        yPercent,
        widthPercent,
        heightPercent,
        label: label || null,
        required: required !== false,
      });
      res.status(201).json(field);
    } catch (error) {
      console.error("Error creating waiver field:", error);
      res.status(500).json({ error: "Failed to create waiver field" });
    }
  });

  app.delete("/api/waiver-fields/:id", async (req: Request, res: Response) => {
    try {
      const fieldId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const [field] = await db.select().from(waiverFields).where(eq(waiverFields.id, fieldId));
      if (!field) return res.status(404).json({ error: "Field not found" });
      const waiver = await storage.getWaiver(field.waiverId);
      if (!waiver) return res.status(404).json({ error: "Waiver not found" });
      const canWrite = await storage.canWriteOrg(waiver.organizationId, userId);
      if (!canWrite) return res.status(403).json({ error: "Access denied" });
      await storage.deleteWaiverField(fieldId);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting waiver field:", error);
      res.status(500).json({ error: "Failed to delete waiver field" });
    }
  });

  app.put("/api/waivers/:id/fields", async (req: Request, res: Response) => {
    try {
      const waiverId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const waiver = await storage.getWaiver(waiverId);
      if (!waiver) return res.status(404).json({ error: "Waiver not found" });
      const canWrite = await storage.canWriteOrg(waiver.organizationId, userId);
      if (!canWrite) return res.status(403).json({ error: "Access denied" });
      const { fields } = req.body;
      if (!Array.isArray(fields)) return res.status(400).json({ error: "fields must be an array" });
      await storage.deleteWaiverFieldsByWaiver(waiverId);
      const created = await Promise.all(
        fields.map((f: any) =>
          storage.createWaiverField({
            waiverId,
            fieldType: f.fieldType,
            pageNumber: f.pageNumber || 1,
            xPercent: f.xPercent,
            yPercent: f.yPercent,
            widthPercent: f.widthPercent,
            heightPercent: f.heightPercent,
            label: f.label || null,
            required: f.required !== false,
          })
        )
      );
      res.json(created);
    } catch (error) {
      console.error("Error saving waiver fields:", error);
      res.status(500).json({ error: "Failed to save waiver fields" });
    }
  });

  app.get("/api/waivers/:id/signatures", async (req: Request, res: Response) => {
    try {
      const waiverId = parseInt(req.params.id);
      const waiver = await storage.getWaiver(waiverId);
      if (!waiver) {
        return res.status(404).json({ error: "Waiver not found" });
      }
      const userId = req.session.userId!;
      const canRead = await storage.canReadOrg(waiver.organizationId, userId);
      if (!canRead) {
        return res.status(403).json({ error: "Access denied" });
      }
      const sigs = await storage.getWaiverSignatures(waiverId);
      res.json(sigs);
    } catch (error) {
      console.error("Error fetching waiver signatures:", error);
      res.status(500).json({ error: "Failed to fetch signatures" });
    }
  });

  app.get("/api/team-members/:memberId/waivers", async (req: Request, res: Response) => {
    try {
      const memberId = parseInt(req.params.memberId);
      const sigs = await storage.getSignaturesForMember(memberId);
      res.json(sigs);
    } catch (error) {
      console.error("Error fetching member waivers:", error);
      res.status(500).json({ error: "Failed to fetch member waivers" });
    }
  });

  app.post("/api/waivers/:id/sign", async (req: Request, res: Response) => {
    try {
      const waiverId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const waiver = await storage.getWaiver(waiverId);
      if (!waiver) {
        return res.status(404).json({ error: "Waiver not found" });
      }
      const canRead = await storage.canReadOrg(waiver.organizationId, userId);
      if (!canRead) {
        return res.status(403).json({ error: "Access denied" });
      }
      const { teamMemberId, orgMemberId, signedName } = req.body;
      if ((!teamMemberId && !orgMemberId) || !signedName) {
        return res.status(400).json({ error: "Member ID and signed name are required" });
      }
      const canWrite = await storage.canWriteOrg(waiver.organizationId, userId);
      if (!canWrite) {
        if (teamMemberId) {
          const tm = await storage.getTeamMemberById(teamMemberId);
          if (!tm || tm.userId !== userId) {
            return res.status(403).json({ error: "You can only sign waivers for yourself" });
          }
        }
        if (orgMemberId) {
          const om = await storage.getOrgMembership(waiver.organizationId, userId);
          if (!om || om.id !== orgMemberId) {
            return res.status(403).json({ error: "You can only sign waivers for yourself" });
          }
        }
      }
      const sig = await storage.signWaiver({
        waiverId,
        teamMemberId: teamMemberId || null,
        orgMemberId: orgMemberId || null,
        signedName,
      });
      res.status(201).json(sig);
    } catch (error) {
      console.error("Error signing waiver:", error);
      res.status(500).json({ error: "Failed to sign waiver" });
    }
  });

  // ─── Team Member Fee Assignments ─────────────────────────────────────

  app.get("/api/team-members/:memberId/fees", async (req: Request, res: Response) => {
    try {
      const memberId = parseInt(req.params.memberId);
      const fees = await storage.getTeamMemberFees(memberId);
      res.json(fees);
    } catch (error) {
      console.error("Error fetching member fees:", error);
      res.status(500).json({ error: "Failed to fetch member fees" });
    }
  });

  app.post("/api/team-members/:memberId/fees", async (req: Request, res: Response) => {
    try {
      const memberId = parseInt(req.params.memberId);
      const { feeOptionId } = req.body;
      if (!feeOptionId) {
        return res.status(400).json({ error: "feeOptionId is required" });
      }
      const assignment = await storage.assignFeeToMember({
        teamMemberId: memberId,
        feeOptionId,
      });
      res.status(201).json(assignment);
    } catch (error) {
      console.error("Error assigning fee:", error);
      res.status(500).json({ error: "Failed to assign fee" });
    }
  });

  app.delete("/api/team-member-fees/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await storage.removeFeeFromMember(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error removing fee assignment:", error);
      res.status(500).json({ error: "Failed to remove fee assignment" });
    }
  });

  // ─── Team Member Credentials ─────────────────────────────────────

  app.patch("/api/teams/:teamId/members/:memberId/credentials", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.params.teamId);
      const memberId = parseInt(req.params.memberId);
      const currentUserId = req.session.userId!;
      const canWrite = await storage.canWriteTeam(teamId, currentUserId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }

      const members = await storage.getTeamMembers(teamId);
      const member = members.find(m => m.id === memberId);
      if (!member || !member.user) {
        return res.status(404).json({ error: "Member not found" });
      }

      const { username, password } = req.body;
      const updates: any = {};

      if (username !== undefined && username !== "") {
        if (username.length < 3) {
          return res.status(400).json({ error: "Username must be at least 3 characters" });
        }
        const existingByUsername = await storage.getUserByUsername(username);
        if (existingByUsername && existingByUsername.id !== member.user.id) {
          return res.status(400).json({ error: "Username already taken" });
        }
        updates.username = username;
      }

      if (password !== undefined && password !== "") {
        if (password.length < 6) {
          return res.status(400).json({ error: "Password must be at least 6 characters" });
        }
        updates.password = await bcrypt.hash(password, 10);
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: "No changes provided" });
      }

      const updated = await storage.updateUser(member.user.id, updates);
      res.json({ success: true, username: updated?.username });
    } catch (error) {
      console.error("Error updating team member credentials:", error);
      res.status(500).json({ error: "Failed to update credentials" });
    }
  });

  app.post("/api/teams/:teamId/members/:memberId/send-login-info", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.params.teamId);
      const memberId = parseInt(req.params.memberId);
      const currentUserId = req.session.userId!;
      const canWrite = await storage.canWriteTeam(teamId, currentUserId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      if (!process.env.SENDGRID_API_KEY) {
        return res.status(500).json({ error: "Email service is not configured. Please set up the SENDGRID_API_KEY secret." });
      }
      if (!process.env.SENDGRID_FROM_EMAIL) {
        return res.status(500).json({ error: "Sender email is not configured. Please set the SENDGRID_FROM_EMAIL environment variable." });
      }

      const members = await storage.getTeamMembers(teamId);
      const member = members.find(m => m.id === memberId);
      if (!member || !member.user) {
        return res.status(404).json({ error: "Member not found" });
      }

      const team = await storage.getTeam(teamId);
      if (!team) {
        return res.status(404).json({ error: "Team not found" });
      }
      const org = await storage.getOrganization(team.organizationId);

      const protocol = req.headers["x-forwarded-proto"] || req.protocol || "https";
      const host = req.headers["x-forwarded-host"] || req.headers.host || "";
      const appUrl = host ? `${protocol}://${host}` : "";
      const loginUrl = appUrl ? `${appUrl}/auth` : "";

      await sgMail.send({
        to: member.user.email,
        from: process.env.SENDGRID_FROM_EMAIL,
        subject: `Your SportSync Login Information — ${team.name}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="text-align: center; margin-bottom: 30px;">
              <h1 style="color: #0d9488; margin: 0;">SportSync</h1>
            </div>
            <h2 style="color: #333;">Your Login Information</h2>
            <p style="color: #555; font-size: 16px; line-height: 1.6;">
              Hi ${member.user.firstName},
            </p>
            <p style="color: #555; font-size: 16px; line-height: 1.6;">
              Your account is set up for <strong>${team.name}</strong>${org ? ` (${org.name})` : ""} on SportSync. Here are your login details:
            </p>
            <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #0d9488;">
              <p style="margin: 0 0 10px; color: #333; font-size: 16px;">
                <strong>Username:</strong> ${(member.user as any).username}
              </p>
              <p style="margin: 0; color: #333; font-size: 16px;">
                <strong>Password:</strong> <em>The password set by your admin</em>
              </p>
            </div>
            ${loginUrl ? `<div style="text-align: center; margin: 30px 0;">
              <a href="${loginUrl}" style="background: #0d9488; color: white; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 16px;">Login to SportSync</a>
            </div>` : ""}
          </div>
        `,
      });
      res.json({ success: true });
    } catch (error) {
      console.error("Error sending login info:", error);
      res.status(500).json({ error: "Failed to send login info" });
    }
  });

  app.patch("/api/teams/:teamId/members/:memberId/role", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.params.teamId);
      const memberId = parseInt(req.params.memberId);
      const currentUserId = req.session.userId!;
      const canWrite = await storage.canWriteTeam(teamId, currentUserId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }

      const { role } = req.body;
      const validRoles = ["player", "parent", "coach", "assistant_coach", "team_manager"];
      if (!role || !validRoles.includes(role)) {
        return res.status(400).json({ error: "Invalid role" });
      }

      const members = await storage.getTeamMembers(teamId);
      const member = members.find(m => m.id === memberId);
      if (!member) {
        return res.status(404).json({ error: "Member not found" });
      }

      await db.update(teamMembers).set({ role }).where(eq(teamMembers.id, memberId));
      res.json({ success: true });
    } catch (error) {
      console.error("Error updating team member role:", error);
      res.status(500).json({ error: "Failed to update role" });
    }
  });

  app.delete("/api/teams/:teamId/members/:memberId", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.params.teamId);
      const memberId = parseInt(req.params.memberId);
      const currentUserId = req.session.userId!;
      const canWrite = await storage.canWriteTeam(teamId, currentUserId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }

      const members = await storage.getTeamMembers(teamId);
      const member = members.find(m => m.id === memberId);
      if (!member) {
        return res.status(404).json({ error: "Member not found" });
      }

      await storage.removeTeamMember(memberId);
      res.status(204).send();
    } catch (error) {
      console.error("Error removing team member:", error);
      res.status(500).json({ error: "Failed to remove member" });
    }
  });

  // ─── Org Member Fees ─────────────────────────────────────────

  app.get("/api/org-members/:memberId/fees", async (req: Request, res: Response) => {
    try {
      const memberId = parseInt(req.params.memberId);
      const fees = await storage.getOrgMemberFees(memberId);
      res.json(fees);
    } catch (error) {
      console.error("Error fetching org member fees:", error);
      res.status(500).json({ error: "Failed to fetch member fees" });
    }
  });

  app.post("/api/org-members/:memberId/fees", async (req: Request, res: Response) => {
    try {
      const memberId = parseInt(req.params.memberId);
      const userId = req.session.userId!;
      const [orgMember] = await db.select().from(organizationMembers).where(eq(organizationMembers.id, memberId));
      if (!orgMember) return res.status(404).json({ error: "Member not found" });
      const canWrite = await storage.canWriteOrg(orgMember.organizationId, userId);
      if (!canWrite) return res.status(403).json({ error: "Access denied" });
      const { feeOptionId } = req.body;
      if (!feeOptionId) {
        return res.status(400).json({ error: "feeOptionId is required" });
      }
      const assignment = await storage.assignFeeToOrgMember({
        orgMemberId: memberId,
        feeOptionId,
      });
      res.status(201).json(assignment);
    } catch (error) {
      console.error("Error assigning fee to org member:", error);
      res.status(500).json({ error: "Failed to assign fee" });
    }
  });

  app.delete("/api/org-member-fees/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const userId = req.session.userId!;
      const [feeAssignment] = await db.select().from(orgMemberFees).where(eq(orgMemberFees.id, id));
      if (!feeAssignment) return res.status(404).json({ error: "Fee assignment not found" });
      const [orgMember] = await db.select().from(organizationMembers).where(eq(organizationMembers.id, feeAssignment.orgMemberId));
      if (!orgMember) return res.status(404).json({ error: "Member not found" });
      const canWrite = await storage.canWriteOrg(orgMember.organizationId, userId);
      if (!canWrite) return res.status(403).json({ error: "Access denied" });
      await storage.removeFeeFromOrgMember(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error removing org member fee:", error);
      res.status(500).json({ error: "Failed to remove fee assignment" });
    }
  });

  app.get("/api/org-members/:memberId/waivers", async (req: Request, res: Response) => {
    try {
      const memberId = parseInt(req.params.memberId);
      const signatures = await storage.getSignaturesForOrgMember(memberId);
      res.json(signatures);
    } catch (error) {
      console.error("Error fetching org member waivers:", error);
      res.status(500).json({ error: "Failed to fetch waiver signatures" });
    }
  });

  // ─── Organization Members ─────────────────────────────────────

  app.get("/api/organizations/:id/members", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canRead = await storage.canReadOrg(orgId, userId);
      if (!canRead) {
        return res.status(403).json({ error: "Access denied" });
      }
      const canWrite = await storage.canWriteOrg(orgId, userId);
      const members = await storage.getOrgMembers(orgId);
      if (canWrite) {
        const safeMembers = members.map(m => {
          if (m.user) {
            const { password, ...safeUser } = m.user;
            return { ...m, user: safeUser };
          }
          return m;
        });
        res.json(safeMembers);
      } else {
        const limitedMembers = members.map(m => {
          if (m.user) {
            const { id, firstName, lastName, avatarUrl } = m.user;
            return { ...m, user: { id, firstName, lastName, avatarUrl } };
          }
          return m;
        });
        res.json(limitedMembers);
      }
    } catch (error) {
      console.error("Error fetching org members:", error);
      res.status(500).json({ error: "Failed to fetch organization members" });
    }
  });

  app.post("/api/organizations/:id/members", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(orgId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const memberSchema = z.object({
        userId: z.string(),
        role: z.enum(["admin", "head_coach", "member"]),
      });
      const parsed = memberSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid data", details: parsed.error.errors });
      }
      const member = await storage.addOrgMember({
        organizationId: orgId,
        userId: parsed.data.userId,
        role: parsed.data.role as OrgRole,
      });
      res.status(201).json(member);
    } catch (error) {
      console.error("Error adding org member:", error);
      res.status(500).json({ error: "Failed to add organization member" });
    }
  });

  app.post("/api/organizations/:id/members/add-new", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(orgId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const org = await storage.getOrganization(orgId);
      if (!org || org.orgType !== "Gym/Workout") {
        return res.status(400).json({ error: "This feature is only available for Gym/Workout organizations" });
      }
      const { firstName, lastName, email, username, password, dateOfBirth } = req.body;
      if (!firstName || !email || !username || !password) {
        return res.status(400).json({ error: "First name, email, username, and password are required" });
      }
      if (username.length < 3) {
        return res.status(400).json({ error: "Username must be at least 3 characters" });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: "Password must be at least 6 characters" });
      }
      const existingByEmail = await storage.getUserByEmail(email);
      if (existingByEmail) {
        return res.status(400).json({ error: "A user with this email already exists" });
      }
      const existingByUsername = await storage.getUserByUsername(username);
      if (existingByUsername) {
        return res.status(400).json({ error: "Username already taken" });
      }
      const hashedPassword = await bcrypt.hash(password, 10);
      const newUser = await storage.createUser({
        username,
        password: hashedPassword,
        email,
        firstName,
        lastName: lastName || "",
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
      });
      const member = await storage.addOrgMember({
        organizationId: orgId,
        userId: newUser.id,
        role: "member" as OrgRole,
      });
      res.status(201).json({ ...member, user: { id: newUser.id, firstName: newUser.firstName, lastName: newUser.lastName, email: newUser.email } });
    } catch (error) {
      console.error("Error adding gym member:", error);
      res.status(500).json({ error: "Failed to add member" });
    }
  });

  app.delete("/api/organizations/:orgId/members/:memberId", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.orgId);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(orgId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const memberId = parseInt(req.params.memberId);
      await storage.removeOrgMember(memberId);
      res.status(204).send();
    } catch (error) {
      console.error("Error removing org member:", error);
      res.status(500).json({ error: "Failed to remove organization member" });
    }
  });

  app.patch("/api/organizations/:orgId/members/:memberId/role", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.orgId);
      const memberId = parseInt(req.params.memberId);
      if (!Number.isFinite(orgId) || !Number.isFinite(memberId)) {
        return res.status(400).json({ error: "Invalid parameters" });
      }
      const userId = req.session.userId!;
      const isSuperAdmin = await storage.isSuperAdmin(userId);
      const userRole = await storage.getUserOrgRole(orgId, userId);
      if (!isSuperAdmin && userRole !== "admin") {
        return res.status(403).json({ error: "Only organization admins can change member roles" });
      }
      const { role } = req.body;
      const validRoles = ["admin", "head_coach", "member"];
      if (!role || !validRoles.includes(role)) {
        return res.status(400).json({ error: "Invalid role. Must be one of: admin, head_coach, member" });
      }
      const updated = await storage.updateOrgMemberRole(orgId, memberId, role);
      if (!updated) {
        return res.status(404).json({ error: "Member not found in this organization" });
      }
      res.json(updated);
    } catch (error) {
      console.error("Error updating org member role:", error);
      res.status(500).json({ error: "Failed to update member role" });
    }
  });

  // ─── User Permissions ─────────────────────────────────────────

  app.get("/api/user/permissions", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const isSuperAdmin = await storage.isSuperAdmin(userId);
      const orgs = await storage.getOrganizationsByUser(userId);
      const userTeams = await storage.getTeamsByUser(userId);
      
      const orgPermissions: { [key: number]: { role: OrgRole | undefined; canWrite: boolean } } = {};
      const teamPermissions: { [key: number]: { role: TeamRole | undefined; canWrite: boolean } } = {};
      
      for (const org of orgs) {
        const role = await storage.getUserOrgRole(org.id, userId);
        const canWrite = isSuperAdmin || await storage.canWriteOrg(org.id, userId);
        orgPermissions[org.id] = { role, canWrite };
      }
      
      for (const team of userTeams) {
        const role = await storage.getUserTeamRole(team.id, userId);
        const canWrite = isSuperAdmin || await storage.canWriteTeam(team.id, userId);
        teamPermissions[team.id] = { role, canWrite };
      }
      
      res.json({ 
        userId,
        isSuperAdmin,
        organizations: orgPermissions,
        teams: teamPermissions,
      });
    } catch (error) {
      console.error("Error fetching user permissions:", error);
      res.status(500).json({ error: "Failed to fetch user permissions" });
    }
  });

  app.patch("/api/user/me", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const { username, firstName, lastName, email, phone, dateOfBirth, currentPassword, newPassword } = req.body;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ error: "User not found" });

      const updates: Partial<{ username: string; password: string; firstName: string; lastName: string; email: string; phone: string; dateOfBirth: Date }> = {};

      if (username && username !== user.username) {
        const existing = await storage.getUserByUsername(username);
        if (existing && existing.id !== userId) {
          return res.status(400).json({ error: "Username already taken" });
        }
        updates.username = username;
      }

      if (firstName !== undefined && firstName !== user.firstName) updates.firstName = firstName;
      if (lastName !== undefined && lastName !== user.lastName) updates.lastName = lastName;
      if (email !== undefined && email !== user.email) updates.email = email;
      if (phone !== undefined && phone !== user.phone) updates.phone = phone;
      if (dateOfBirth !== undefined) {
        const dob = dateOfBirth ? new Date(dateOfBirth) : null;
        if (dob && !isNaN(dob.getTime())) updates.dateOfBirth = dob;
      }

      if (newPassword) {
        if (!currentPassword) {
          return res.status(400).json({ error: "Current password is required to set a new password" });
        }
        const valid = await bcrypt.compare(currentPassword, user.password);
        if (!valid) {
          return res.status(400).json({ error: "Current password is incorrect" });
        }
        updates.password = await bcrypt.hash(newPassword, 10);
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: "No changes provided" });
      }

      const updated = await storage.updateUser(userId, updates);
      if (updated) {
        const { password, ...safeUser } = updated;
        res.json(safeUser);
      } else {
        res.status(500).json({ error: "Failed to update profile" });
      }
    } catch (error) {
      console.error("Error updating user profile:", error);
      res.status(500).json({ error: "Failed to update profile" });
    }
  });

  // ─── Teams (scoped to user memberships) ────────────────────────

  app.get("/api/teams", async (req: Request, res: Response) => {
    try {
      const userTeams = await storage.getTeamsByUser(req.session.userId!);
      res.json(userTeams);
    } catch (error) {
      console.error("Error fetching teams:", error);
      res.status(500).json({ error: "Failed to fetch teams" });
    }
  });

  app.get("/api/teams/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const userId = req.session.userId!;
      const isMember = await storage.isTeamMember(id, userId);
      if (!isMember) {
        return res.status(403).json({ error: "Access denied" });
      }
      const team = await storage.getTeam(id);
      if (!team) {
        return res.status(404).json({ error: "Team not found" });
      }
      res.json(team);
    } catch (error) {
      console.error("Error fetching team:", error);
      res.status(500).json({ error: "Failed to fetch team" });
    }
  });

  app.post("/api/teams", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const user = await storage.getUser(userId);
      const tier = user?.subscriptionTier || "starter";
      const limits = PLAN_LIMITS[tier] || PLAN_LIMITS.starter;
      const teamCount = await storage.countUserTeams(userId);
      if (teamCount >= limits.maxTeams) {
        return res.status(403).json({
          error: "plan_limit",
          message: `Your ${tier} plan allows up to ${limits.maxTeams} team${limits.maxTeams === 1 ? '' : 's'}. Upgrade to create more.`,
          currentCount: teamCount,
          limit: limits.maxTeams,
          tier,
        });
      }

      const parsed = insertTeamSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid data", details: parsed.error.errors });
      }
      const canWrite = await storage.canWriteOrg(parsed.data.organizationId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const team = await storage.createTeam(parsed.data);
      await storage.addTeamMember({
        teamId: team.id,
        userId,
        role: "team_manager" as TeamRole,
      });
      res.status(201).json(team);
    } catch (error) {
      console.error("Error creating team:", error);
      res.status(500).json({ error: "Failed to create team" });
    }
  });

  app.patch("/api/teams/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteTeam(id, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const team = await storage.updateTeam(id, req.body);
      if (!team) {
        return res.status(404).json({ error: "Team not found" });
      }
      res.json(team);
    } catch (error) {
      console.error("Error updating team:", error);
      res.status(500).json({ error: "Failed to update team" });
    }
  });

  app.delete("/api/teams/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteTeam(id, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      await storage.deleteTeam(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting team:", error);
      res.status(500).json({ error: "Failed to delete team" });
    }
  });

  // ─── Team Members ─────────────────────────────────────────────

  app.get("/api/teams/:id/members", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const isMember = await storage.isTeamMember(teamId, userId);
      if (!isMember) {
        return res.status(403).json({ error: "Access denied" });
      }
      const members = await storage.getTeamMembers(teamId);
      res.json(members);
    } catch (error) {
      console.error("Error fetching team members:", error);
      res.status(500).json({ error: "Failed to fetch team members" });
    }
  });

  app.post("/api/teams/:id/members", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteTeam(teamId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const { email, role, jerseyNumber, position, firstName, lastName, dateOfBirth, address, username, password } = req.body;
      
      if (!email || !firstName) {
        return res.status(400).json({ error: "Email and first name are required" });
      }

      let user = await storage.getUserByEmail(email);
      if (!user) {
        if (!username || !password) {
          return res.status(400).json({ error: "Username and password are required for new members" });
        }
        if (username.length < 3) {
          return res.status(400).json({ error: "Username must be at least 3 characters" });
        }
        if (password.length < 6) {
          return res.status(400).json({ error: "Password must be at least 6 characters" });
        }
        const existingUser = await storage.getUserByUsername(username);
        if (existingUser) {
          return res.status(400).json({ error: "Username already taken" });
        }
        const hashedPassword = await bcrypt.hash(password, 10);
        user = await storage.createUser({
          username,
          password: hashedPassword,
          email,
          firstName,
          lastName: lastName || "",
          dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
        });
      }

      const member = await storage.addTeamMember({
        teamId,
        userId: user.id,
        role,
        jerseyNumber,
        position,
        playerFirstName: firstName || null,
        playerLastName: lastName || null,
        playerDateOfBirth: dateOfBirth || null,
        address: address || null,
      });
      res.status(201).json(member);
    } catch (error) {
      console.error("Error adding team member:", error);
      res.status(500).json({ error: "Failed to add team member" });
    }
  });

  // ─── Team Invitations ────────────────────────────────────────

  app.post("/api/teams/:id/invite", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteTeam(teamId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }

      const inviteSchema = z.object({
        email: z.string().email("Please enter a valid email"),
        role: z.enum(["player", "parent", "team_manager", "coach", "assistant_coach"]),
        jerseyNumber: z.string().optional(),
        position: z.string().optional(),
      });
      const parsed = inviteSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid data", details: parsed.error.errors });
      }

      const existingUser = await storage.getUserByEmail(parsed.data.email);
      if (existingUser) {
        const isMember = await storage.isTeamMember(teamId, existingUser.id);
        if (isMember) {
          return res.status(409).json({ error: "This person is already a member of this team" });
        }
      }

      const team = await storage.getTeam(teamId);
      if (!team) {
        return res.status(404).json({ error: "Team not found" });
      }

      const inviter = await storage.getUser(userId);
      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7);

      const invitation = await storage.createInvitation({
        token,
        email: parsed.data.email,
        teamId,
        role: parsed.data.role,
        jerseyNumber: parsed.data.jerseyNumber,
        position: parsed.data.position,
        status: "pending",
        invitedBy: userId,
        expiresAt,
      });

      const baseUrl = `${req.protocol}://${req.get("host")}`;
      const inviteUrl = `${baseUrl}/invite/${token}`;

      let emailSent = false;
      try {
        await sendInviteEmail(
          parsed.data.email,
          inviteUrl,
          team.name,
          inviter ? `${inviter.firstName} ${inviter.lastName}` : "A team admin",
          parsed.data.role
        );
        emailSent = true;
      } catch (emailError: any) {
        console.error("Failed to send invite email:", emailError.message);
      }

      res.status(201).json({ 
        invitation, 
        inviteUrl, 
        emailSent,
      });
    } catch (error) {
      console.error("Error creating invitation:", error);
      res.status(500).json({ error: "Failed to send invitation" });
    }
  });

  app.get("/api/teams/:id/invitations", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteTeam(teamId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const teamInvites = await storage.getInvitationsByTeam(teamId);
      res.json(teamInvites);
    } catch (error) {
      console.error("Error fetching invitations:", error);
      res.status(500).json({ error: "Failed to fetch invitations" });
    }
  });

  app.delete("/api/teams/:teamId/invitations/:inviteId", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.params.teamId);
      const inviteId = parseInt(req.params.inviteId);
      const userId = req.session.userId!;
      const canWrite = await storage.canWriteTeam(teamId, userId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const invite = await storage.getInvitation(inviteId);
      if (!invite) {
        return res.status(404).json({ error: "Invitation not found" });
      }
      if (invite.teamId !== teamId) {
        return res.status(403).json({ error: "Invitation does not belong to this team" });
      }
      if (invite.status !== "pending") {
        return res.status(400).json({ error: "Only pending invitations can be removed" });
      }
      await storage.deleteInvitation(inviteId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting invitation:", error);
      res.status(500).json({ error: "Failed to delete invitation" });
    }
  });

  // ─── Organization Events (Gym/Workout) ───────────────────────

  app.get("/api/organizations/:id/events", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const isSuperAdmin = await storage.isSuperAdmin(userId);
      const membership = await storage.getOrgMembership(orgId, userId);
      if (!membership && !isSuperAdmin) {
        return res.status(403).json({ error: "Access denied" });
      }
      const canWrite = await storage.canWriteOrg(orgId, userId);
      let orgEvents = await storage.getEventsByOrganization(orgId);

      if (!canWrite) {
        const userTeams = await storage.getTeamsByUser(userId);
        const userTeamIds = new Set(userTeams.filter(t => t.organizationId === orgId).map(t => t.id));
        orgEvents = orgEvents.filter(event => {
          if (!event.teamId) return true;
          return userTeamIds.has(event.teamId);
        });
      }

      const eventsWithRsvp = await Promise.all(
        orgEvents.map(async (event) => {
          const userRsvp = await storage.getUserRsvpForEvent(event.id, userId);
          return { ...event, userRsvp: userRsvp || null };
        })
      );
      res.json(eventsWithRsvp);
    } catch (error) {
      console.error("Error fetching org events:", error);
      res.status(500).json({ error: "Failed to fetch organization events" });
    }
  });

  // ─── Team Events ──────────────────────────────────────────────

  app.get("/api/teams/:id/events", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const isMember = await storage.isTeamMember(teamId, userId);
      if (!isMember) {
        return res.status(403).json({ error: "Access denied" });
      }
      const teamEvents = await storage.getEventsByTeam(teamId);
      const eventsWithRsvp = await Promise.all(
        teamEvents.map(async (event) => {
          const userRsvp = await storage.getUserRsvpForEvent(event.id, userId);
          return { ...event, userRsvp: userRsvp || null };
        })
      );
      res.json(eventsWithRsvp);
    } catch (error) {
      console.error("Error fetching team events:", error);
      res.status(500).json({ error: "Failed to fetch team events" });
    }
  });

  // ─── Events (scoped to user's teams) ──────────────────────────

  app.get("/api/events", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const isSuperAdmin = await storage.isSuperAdmin(userId);
      if (isSuperAdmin) {
        const allEvents = await storage.getAllEvents();
        return res.json(allEvents);
      }
      const userTeams = await storage.getTeamsByUser(userId);
      const allEvents: any[] = [];
      for (const team of userTeams) {
        const teamEvents = await storage.getEventsByTeam(team.id);
        allEvents.push(...teamEvents);
      }
      const userOrgs = await storage.getOrganizationsByUser(userId);
      for (const org of userOrgs) {
        const orgEvents = await storage.getEventsByOrganization(org.id);
        allEvents.push(...orgEvents);
      }
      allEvents.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
      res.json(allEvents);
    } catch (error) {
      console.error("Error fetching events:", error);
      res.status(500).json({ error: "Failed to fetch events" });
    }
  });

  app.get("/api/events/upcoming", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const upcoming = await storage.getUpcomingEventsByUser(userId);
      const eventsWithRsvp = await Promise.all(
        upcoming.map(async (event) => {
          const userRsvp = await storage.getUserRsvpForEvent(event.id, userId);
          return { ...event, userRsvp: userRsvp || null };
        })
      );
      res.json(eventsWithRsvp);
    } catch (error) {
      console.error("Error fetching upcoming events:", error);
      res.status(500).json({ error: "Failed to fetch upcoming events" });
    }
  });

  app.get("/api/events/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const event = await storage.getEvent(id);
      if (!event) {
        return res.status(404).json({ error: "Event not found" });
      }
      const userId = req.session.userId!;
      const isSuperAdmin = await storage.isSuperAdmin(userId);
      if (!isSuperAdmin) {
        if (event.teamId) {
          const isMember = await storage.isTeamMember(event.teamId, userId);
          if (!isMember) return res.status(403).json({ error: "Access denied" });
        } else if (event.organizationId) {
          const membership = await storage.getOrgMembership(event.organizationId, userId);
          if (!membership) return res.status(403).json({ error: "Access denied" });
        }
      }
      res.json(event);
    } catch (error) {
      console.error("Error fetching event:", error);
      res.status(500).json({ error: "Failed to fetch event" });
    }
  });

  app.get("/api/events/:id/ical", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const event = await storage.getEvent(id);
      if (!event) {
        return res.status(404).json({ error: "Event not found" });
      }
      const userId = req.session.userId!;
      const isSuperAdmin = await storage.isSuperAdmin(userId);
      if (!isSuperAdmin) {
        if (event.teamId) {
          const isMember = await storage.isTeamMember(event.teamId, userId);
          if (!isMember) return res.status(403).json({ error: "Access denied" });
        } else if (event.organizationId) {
          const membership = await storage.getOrgMembership(event.organizationId, userId);
          if (!membership) return res.status(403).json({ error: "Access denied" });
        }
      }

      const pad = (n: number) => n.toString().padStart(2, "0");
      const toICSDate = (d: Date) => {
        const dt = new Date(d);
        return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}${pad(dt.getUTCSeconds())}Z`;
      };
      const escapeICS = (str: string) => str.replace(/[\\;,\n]/g, (m) => m === "\n" ? "\\n" : `\\${m}`);

      const dtStart = toICSDate(event.startTime);
      const dtEnd = toICSDate(event.endTime);
      const now = toICSDate(new Date());
      const uid = `event-${event.id}@sportsync`;

      let description = event.eventType.charAt(0).toUpperCase() + event.eventType.slice(1);
      if (event.opponent) description += ` vs ${event.opponent}`;
      if (event.description) description += `\\n${event.description}`;
      if (event.notes) description += `\\n${event.notes}`;

      const ics = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//SportSync//Event//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${now}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        `SUMMARY:${escapeICS(event.title)}`,
        ...(event.location ? [`LOCATION:${escapeICS(event.location)}`] : []),
        `DESCRIPTION:${escapeICS(description)}`,
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n");

      const filename = event.title.replace(/[^a-zA-Z0-9]/g, "_").substring(0, 50);
      res.setHeader("Content-Type", "text/calendar; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}.ics"`);
      res.send(ics);
    } catch (error) {
      console.error("Error generating iCal:", error);
      res.status(500).json({ error: "Failed to generate calendar file" });
    }
  });

  app.post("/api/events", async (req: Request, res: Response) => {
    try {
      const eventSchema = insertEventSchema.extend({
        startTime: z.string().or(z.date()),
        endTime: z.string().or(z.date()),
        recurrenceFrequency: z.enum(["none", "daily", "weekly", "biweekly", "monthly"]).optional(),
        recurrenceEndDate: z.string().optional(),
      });
      const parsed = eventSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid data", details: parsed.error.errors });
      }
      const userId = req.session.userId!;
      if (parsed.data.organizationId && parsed.data.teamId) {
        return res.status(400).json({ error: "Event cannot belong to both a team and an organization" });
      }
      if (parsed.data.organizationId && !parsed.data.teamId) {
        const canWrite = await storage.canWriteOrg(parsed.data.organizationId, userId);
        if (!canWrite) {
          return res.status(403).json({ error: "Access denied" });
        }
      } else if (parsed.data.teamId) {
        const canWrite = await storage.canWriteTeam(parsed.data.teamId, userId);
        if (!canWrite) {
          return res.status(403).json({ error: "Access denied" });
        }
      } else {
        return res.status(400).json({ error: "Either teamId or organizationId is required" });
      }

      const { recurrenceFrequency, recurrenceEndDate, ...eventFields } = parsed.data;
      const startTime = new Date(eventFields.startTime);
      const endTime = new Date(eventFields.endTime);
      const duration = endTime.getTime() - startTime.getTime();

      const createdEvents: any[] = [];

      if (recurrenceFrequency && recurrenceFrequency !== "none" && recurrenceEndDate) {
        const groupId = crypto.randomUUID();
        const endRecurrence = new Date(recurrenceEndDate);
        endRecurrence.setHours(23, 59, 59, 999);
        let currentStart = new Date(startTime);

        while (currentStart <= endRecurrence) {
          const currentEnd = new Date(currentStart.getTime() + duration);
          const eventData = {
            ...eventFields,
            startTime: currentStart,
            endTime: currentEnd,
            recurrenceGroupId: groupId,
            createdBy: userId,
          };
          const event = await storage.createEvent(eventData);
          createdEvents.push(event);

          switch (recurrenceFrequency) {
            case "daily":
              currentStart = new Date(currentStart);
              currentStart.setDate(currentStart.getDate() + 1);
              break;
            case "weekly":
              currentStart = new Date(currentStart);
              currentStart.setDate(currentStart.getDate() + 7);
              break;
            case "biweekly":
              currentStart = new Date(currentStart);
              currentStart.setDate(currentStart.getDate() + 14);
              break;
            case "monthly":
              currentStart = new Date(currentStart);
              currentStart.setMonth(currentStart.getMonth() + 1);
              break;
          }
        }
      } else {
        const eventData = {
          ...eventFields,
          startTime,
          endTime,
          createdBy: userId,
        };
        const event = await storage.createEvent(eventData);
        createdEvents.push(event);
      }

      if (parsed.data.teamId) {
        sendEventNotificationEmails(parsed.data.teamId, createdEvents, userId).catch(err =>
          console.error("Failed to send event notification emails:", err)
        );
      }

      res.status(201).json(createdEvents.length === 1 ? createdEvents[0] : createdEvents);
    } catch (error) {
      console.error("Error creating event:", error);
      res.status(500).json({ error: "Failed to create event" });
    }
  });

  app.patch("/api/events/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const existingEvent = await storage.getEvent(id);
      if (!existingEvent) {
        return res.status(404).json({ error: "Event not found" });
      }
      const userId = req.session.userId!;
      let hasAccess = false;
      const isSuperAdmin = await storage.isSuperAdmin(userId);
      if (isSuperAdmin) {
        hasAccess = true;
      } else if (existingEvent.teamId) {
        hasAccess = await storage.canWriteTeam(existingEvent.teamId, userId);
      } else if (existingEvent.organizationId) {
        hasAccess = await storage.canWriteOrg(existingEvent.organizationId, userId);
      }
      if (!hasAccess) {
        return res.status(403).json({ error: "Access denied" });
      }
      const eventData = { ...req.body };
      if (eventData.startTime) eventData.startTime = new Date(eventData.startTime);
      if (eventData.endTime) eventData.endTime = new Date(eventData.endTime);
      const event = await storage.updateEvent(id, eventData);
      res.json(event);
    } catch (error) {
      console.error("Error updating event:", error);
      res.status(500).json({ error: "Failed to update event" });
    }
  });

  app.delete("/api/events/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const existingEvent = await storage.getEvent(id);
      if (!existingEvent) {
        return res.status(404).json({ error: "Event not found" });
      }
      const userId = req.session.userId!;
      let hasAccess = false;
      const isSuperAdmin = await storage.isSuperAdmin(userId);
      if (isSuperAdmin) {
        hasAccess = true;
      } else if (existingEvent.teamId) {
        hasAccess = await storage.canWriteTeam(existingEvent.teamId, userId);
      } else if (existingEvent.organizationId) {
        hasAccess = await storage.canWriteOrg(existingEvent.organizationId, userId);
      }
      if (!hasAccess) {
        return res.status(403).json({ error: "Access denied" });
      }
      await storage.deleteEvent(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting event:", error);
      res.status(500).json({ error: "Failed to delete event" });
    }
  });

  // ─── RSVPs ────────────────────────────────────────────────────

  app.get("/api/events/:id/rsvps", async (req: Request, res: Response) => {
    try {
      const eventId = parseInt(req.params.id);
      const existingEvent = await storage.getEvent(eventId);
      if (!existingEvent) {
        return res.status(404).json({ error: "Event not found" });
      }
      const userId = req.session.userId!;
      let hasAccess = false;
      if (existingEvent.teamId) {
        hasAccess = await storage.isTeamMember(existingEvent.teamId, userId);
      } else if (existingEvent.organizationId) {
        hasAccess = await storage.canReadOrg(existingEvent.organizationId, userId);
      }
      if (!hasAccess) {
        return res.status(403).json({ error: "Access denied" });
      }
      const eventRsvps = await storage.getRsvpsForEvent(eventId);
      res.json(eventRsvps);
    } catch (error) {
      console.error("Error fetching RSVPs:", error);
      res.status(500).json({ error: "Failed to fetch RSVPs" });
    }
  });

  app.post("/api/events/:id/rsvp", async (req: Request, res: Response) => {
    try {
      const eventId = parseInt(req.params.id);
      const userId = req.session.userId!;
      const existingEvent = await storage.getEvent(eventId);
      if (!existingEvent) {
        return res.status(404).json({ error: "Event not found" });
      }

      if (existingEvent.organizationId && !existingEvent.teamId) {
        const membership = await storage.getOrgMembership(existingEvent.organizationId, userId);
        const isSuperAdmin = await storage.isSuperAdmin(userId);
        if (!membership && !isSuperAdmin) {
          return res.status(403).json({ error: "Access denied" });
        }
      } else if (existingEvent.teamId) {
        const isMember = await storage.isTeamMember(existingEvent.teamId, userId);
        if (!isMember) {
          return res.status(403).json({ error: "Access denied" });
        }
      }

      const { status, notes } = req.body;

      if (status === "going" && existingEvent.organizationId && !existingEvent.teamId) {
        if (existingEvent.maxCapacity) {
          const currentCount = await storage.getEventRsvpCount(eventId);
          const existingRsvp = await storage.getUserRsvpForEvent(eventId, userId);
          const alreadyGoing = existingRsvp?.status === "going";
          if (!alreadyGoing && currentCount >= existingEvent.maxCapacity) {
            return res.status(400).json({ error: "This event is full. Maximum capacity has been reached." });
          }
        }

        const attendance = await storage.getOrgMemberAttendanceUsage(userId, existingEvent.organizationId);
        if (attendance) {
          const existingRsvp = await storage.getUserRsvpForEvent(eventId, userId);
          const alreadyGoing = existingRsvp?.status === "going";
          if (!alreadyGoing && attendance.used >= attendance.limit) {
            return res.status(400).json({ error: `You have used all ${attendance.limit} sessions in your current billing period. Your plan renews on ${attendance.periodEnd.toLocaleDateString()}.` });
          }
        }
      }

      let lateCancellation = false;
      if (status === "not_going") {
        const existingRsvp = await storage.getUserRsvpForEvent(eventId, userId);
        if (existingRsvp && existingRsvp.status === "going") {
          const now = new Date();
          const eventStart = new Date(existingEvent.startTime);
          const minutesBefore = (eventStart.getTime() - now.getTime()) / (1000 * 60);

          if (existingEvent.organizationId) {
            const org = await storage.getOrganization(existingEvent.organizationId);
            if (org?.cancellationDeadline && minutesBefore < org.cancellationDeadline) {
              const isSuperAdmin = await storage.isSuperAdmin(userId);
              const canWrite = existingEvent.organizationId ? await storage.canWriteOrg(existingEvent.organizationId, userId) : false;
              if (!isSuperAdmin && !canWrite) {
                const deadline = org.cancellationDeadline;
                let deadlineText = `${deadline} minutes`;
                if (deadline % 1440 === 0) deadlineText = `${deadline / 1440} day(s)`;
                else if (deadline % 60 === 0) deadlineText = `${deadline / 60} hour(s)`;
                return res.status(400).json({ error: `Cancellation is locked. You cannot cancel within ${deadlineText} of the class start time.` });
              }
            }
          }

          if (minutesBefore < 15) {
            lateCancellation = true;
          }
        }
      }

      const rsvp = await storage.createOrUpdateRsvp({
        eventId,
        userId,
        status,
        notes,
        lateCancellation,
      });
      res.json(rsvp);
    } catch (error) {
      console.error("Error updating RSVP:", error);
      res.status(500).json({ error: "Failed to update RSVP" });
    }
  });

  // ─── Attendance Usage ────────────────────────────────────────────

  app.get("/api/teams/:teamId/members/:userId/attendance", async (req: Request, res: Response) => {
    try {
      const { teamId, userId: targetUserId } = req.params;
      const currentUserId = req.session.userId!;
      const isMember = await storage.isTeamMember(parseInt(teamId), currentUserId);
      if (!isMember) {
        return res.status(403).json({ error: "Access denied" });
      }
      const usage = await storage.getMemberAttendanceUsage(targetUserId, parseInt(teamId));
      res.json(usage);
    } catch (error) {
      console.error("Error fetching attendance usage:", error);
      res.status(500).json({ error: "Failed to fetch attendance usage" });
    }
  });

  app.get("/api/teams/:teamId/attendance", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.params.teamId);
      const currentUserId = req.session.userId!;
      const isMember = await storage.isTeamMember(teamId, currentUserId);
      if (!isMember) {
        return res.status(403).json({ error: "Access denied" });
      }
      const teamMembersList = await storage.getTeamMembers(teamId);
      const attendanceMap: Record<string, { used: number; limit: number; frequency: string; periodStart: Date; periodEnd: Date } | null> = {};
      for (const member of teamMembersList) {
        attendanceMap[member.userId] = await storage.getMemberAttendanceUsage(member.userId, teamId);
      }
      res.json(attendanceMap);
    } catch (error) {
      console.error("Error fetching team attendance:", error);
      res.status(500).json({ error: "Failed to fetch team attendance" });
    }
  });

  // ─── Org Member Attendance ──────────────────────────────────────

  app.get("/api/organizations/:orgId/members/:userId/attendance", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.orgId);
      const targetUserId = req.params.userId;
      const currentUserId = req.session.userId!;
      const membership = await storage.getOrgMembership(orgId, currentUserId);
      const isSuperAdmin = await storage.isSuperAdmin(currentUserId);
      if (!membership && !isSuperAdmin) {
        return res.status(403).json({ error: "Access denied" });
      }
      const usage = await storage.getOrgMemberAttendanceUsage(targetUserId, orgId);
      res.json(usage);
    } catch (error) {
      console.error("Error fetching org member attendance:", error);
      res.status(500).json({ error: "Failed to fetch attendance usage" });
    }
  });

  app.get("/api/events/:id/rsvp-count", async (req: Request, res: Response) => {
    try {
      const eventId = parseInt(req.params.id);
      const count = await storage.getEventRsvpCount(eventId);
      const event = await storage.getEvent(eventId);
      res.json({ count, maxCapacity: event?.maxCapacity || null });
    } catch (error) {
      console.error("Error fetching RSVP count:", error);
      res.status(500).json({ error: "Failed to fetch RSVP count" });
    }
  });

  // ─── Billing Date Management ──────────────────────────────────

  app.patch("/api/organizations/:orgId/members/:memberId/billing-date", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.orgId);
      const memberId = parseInt(req.params.memberId);
      const currentUserId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(orgId, currentUserId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      const { billingDate } = req.body;
      if (billingDate !== null && (typeof billingDate !== "number" || billingDate < 1 || billingDate > 28)) {
        return res.status(400).json({ error: "Billing date must be a number between 1 and 28, or null" });
      }
      const updated = await storage.updateOrgMemberBillingDate(memberId, billingDate);
      if (!updated) {
        return res.status(404).json({ error: "Member not found" });
      }
      res.json(updated);
    } catch (error) {
      console.error("Error updating billing date:", error);
      res.status(500).json({ error: "Failed to update billing date" });
    }
  });

  // ─── Update Member Credentials ──────────────────────────────

  app.patch("/api/organizations/:orgId/members/:memberId/credentials", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.orgId);
      const memberId = parseInt(req.params.memberId);
      const currentUserId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(orgId, currentUserId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }

      const members = await storage.getOrgMembers(orgId);
      const member = members.find(m => m.id === memberId);
      if (!member || !member.user) {
        return res.status(404).json({ error: "Member not found" });
      }

      const { username, password } = req.body;
      const updates: any = {};

      if (username !== undefined && username !== "") {
        if (username.length < 3) {
          return res.status(400).json({ error: "Username must be at least 3 characters" });
        }
        const existingByUsername = await storage.getUserByUsername(username);
        if (existingByUsername && existingByUsername.id !== member.user.id) {
          return res.status(400).json({ error: "Username already taken" });
        }
        updates.username = username;
      }

      if (password !== undefined && password !== "") {
        if (password.length < 6) {
          return res.status(400).json({ error: "Password must be at least 6 characters" });
        }
        updates.password = await bcrypt.hash(password, 10);
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: "No changes provided" });
      }

      const updated = await storage.updateUser(member.user.id, updates);
      res.json({ success: true, username: updated?.username });
    } catch (error) {
      console.error("Error updating member credentials:", error);
      res.status(500).json({ error: "Failed to update credentials" });
    }
  });

  // ─── Send Login Info ─────────────────────────────────────────

  app.post("/api/organizations/:orgId/members/:memberId/send-login-info", async (req: Request, res: Response) => {
    try {
      const orgId = parseInt(req.params.orgId);
      const memberId = parseInt(req.params.memberId);
      const currentUserId = req.session.userId!;
      const canWrite = await storage.canWriteOrg(orgId, currentUserId);
      if (!canWrite) {
        return res.status(403).json({ error: "Access denied" });
      }
      if (!process.env.SENDGRID_API_KEY) {
        return res.status(500).json({ error: "Email service is not configured. Please set up the SENDGRID_API_KEY secret." });
      }
      if (!process.env.SENDGRID_FROM_EMAIL) {
        return res.status(500).json({ error: "Sender email is not configured. Please set the SENDGRID_FROM_EMAIL environment variable." });
      }

      const members = await storage.getOrgMembers(orgId);
      const member = members.find(m => m.id === memberId);
      if (!member || !member.user) {
        return res.status(404).json({ error: "Member not found" });
      }

      const org = await storage.getOrganization(orgId);
      if (!org) {
        return res.status(404).json({ error: "Organization not found" });
      }

      const userEmail = member.user.email;
      const userName = `${member.user.firstName} ${member.user.lastName}`;
      const protocol = req.headers["x-forwarded-proto"] || req.protocol || "https";
      const host = req.headers["x-forwarded-host"] || req.headers.host || "";
      const appUrl = host ? `${protocol}://${host}` : "";
      const loginUrl = appUrl ? `${appUrl}/auth` : "";

      await sgMail.send({
        to: userEmail,
        from: process.env.SENDGRID_FROM_EMAIL,
        subject: `Your SportSync Login Information — ${org.name}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="text-align: center; margin-bottom: 30px;">
              <h1 style="color: #0d9488; margin: 0;">SportSync</h1>
            </div>
            <h2 style="color: #333;">Your Login Information</h2>
            <p style="color: #555; font-size: 16px; line-height: 1.6;">
              Hi ${member.user.firstName},
            </p>
            <p style="color: #555; font-size: 16px; line-height: 1.6;">
              Your account is set up for <strong>${org.name}</strong> on SportSync. Here are your login details:
            </p>
            <div style="background: #f8f9fa; border-radius: 8px; padding: 20px; margin: 20px 0; border-left: 4px solid #0d9488;">
              <p style="margin: 0 0 8px 0; color: #555; font-size: 14px;"><strong>Email / Username:</strong></p>
              <p style="margin: 0 0 16px 0; color: #333; font-size: 16px;">${userEmail}</p>
              <p style="margin: 0; color: #555; font-size: 14px;"><strong>Password:</strong> Use the password you created when you registered. If you don't remember it, use the "Forgot Password" option on the login page.</p>
            </div>
            ${loginUrl ? `
            <div style="text-align: center; margin: 30px 0;">
              <a href="${loginUrl}" style="display: inline-block; background: #0d9488; color: white; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 16px;">
                Log In to SportSync
              </a>
            </div>
            <p style="color: #888; font-size: 14px; line-height: 1.6;">
              Or copy and paste this link into your browser:<br>
              <a href="${loginUrl}" style="color: #0d9488;">${loginUrl}</a>
            </p>
            ` : ""}
            <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;" />
            <p style="color: #999; font-size: 12px;">
              This email was sent by the admin of ${org.name}. If you didn't expect this email, you can safely ignore it.
            </p>
          </div>
        `,
      });

      res.json({ success: true, message: `Login information sent to ${userEmail}` });
    } catch (error) {
      console.error("Error sending login info:", error);
      res.status(500).json({ error: "Failed to send login information" });
    }
  });

  // ─── Messages (team-scoped with membership check) ─────────────

  app.get("/api/messages", async (req: Request, res: Response) => {
    try {
      const teamId = parseInt(req.query.teamId as string);
      if (!teamId) {
        return res.status(400).json({ error: "Team ID is required" });
      }
      const userId = req.session.userId!;
      const isMember = await storage.isTeamMember(teamId, userId);
      if (!isMember) {
        return res.status(403).json({ error: "Access denied" });
      }
      const teamMessages = await storage.getMessagesByTeam(teamId);
      res.json(teamMessages);
    } catch (error) {
      console.error("Error fetching messages:", error);
      res.status(500).json({ error: "Failed to fetch messages" });
    }
  });

  app.post("/api/messages", async (req: Request, res: Response) => {
    try {
      const messageSchema = z.object({
        teamId: z.number(),
        content: z.string().min(1),
      });
      const parsed = messageSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid data", details: parsed.error.errors });
      }
      const userId = req.session.userId!;
      const isMember = await storage.isTeamMember(parsed.data.teamId, userId);
      if (!isMember) {
        return res.status(403).json({ error: "Access denied" });
      }
      const message = await storage.createMessage({
        teamId: parsed.data.teamId,
        userId,
        content: parsed.data.content,
      });
      const user = await storage.getUser(userId);
      res.status(201).json({ ...message, user });
    } catch (error) {
      console.error("Error creating message:", error);
      res.status(500).json({ error: "Failed to create message" });
    }
  });

  // ─── Direct Messages ──────────────────────────────────────────

  app.use("/api/dm", requireAuth);

  app.get("/api/dm/conversations", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const partners = await storage.getConversationPartners(userId);
      res.json(partners);
    } catch (error) {
      console.error("Error fetching conversations:", error);
      res.status(500).json({ error: "Failed to fetch conversations" });
    }
  });

  app.get("/api/dm/:teamId/:partnerId", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId!;
      const teamId = parseInt(req.params.teamId);
      const partnerId = req.params.partnerId;

      const isMember = await storage.isTeamMember(teamId, userId);
      if (!isMember) {
        return res.status(403).json({ error: "Access denied" });
      }
      const partnerIsMember = await storage.isTeamMember(teamId, partnerId);
      if (!partnerIsMember) {
        return res.status(400).json({ error: "Partner is not a member of this team" });
      }

      await storage.markDirectMessagesRead(teamId, partnerId, userId);

      const dms = await storage.getDirectMessages(teamId, userId, partnerId);
      res.json(dms);
    } catch (error) {
      console.error("Error fetching direct messages:", error);
      res.status(500).json({ error: "Failed to fetch messages" });
    }
  });

  app.post("/api/dm", async (req: Request, res: Response) => {
    try {
      const dmSchema = z.object({
        teamId: z.number(),
        receiverId: z.string(),
        content: z.string().min(1),
      });
      const parsed = dmSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid data", details: parsed.error.errors });
      }
      const userId = req.session.userId!;
      const isMember = await storage.isTeamMember(parsed.data.teamId, userId);
      if (!isMember) {
        return res.status(403).json({ error: "Access denied" });
      }
      const receiverIsMember = await storage.isTeamMember(parsed.data.teamId, parsed.data.receiverId);
      if (!receiverIsMember) {
        return res.status(400).json({ error: "Recipient is not a member of this team" });
      }
      const dm = await storage.sendDirectMessage({
        teamId: parsed.data.teamId,
        senderId: userId,
        receiverId: parsed.data.receiverId,
        content: parsed.data.content,
      });
      const sender = await storage.getUser(userId);
      res.status(201).json({ ...dm, sender });
    } catch (error) {
      console.error("Error sending direct message:", error);
      res.status(500).json({ error: "Failed to send message" });
    }
  });

  // ─── Workouts ──────────────────────────────────────────────────

  app.get("/api/organizations/:orgId/workouts", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const orgId = parseInt(req.params.orgId);
      const canRead = await storage.canReadOrg(orgId, userId);
      if (!canRead) return res.status(403).json({ error: "Not a member" });

      const dateParam = req.query.date as string;
      const date = dateParam ? new Date(dateParam) : new Date();
      const results = await storage.getWorkoutsByOrgAndDate(orgId, date);
      res.json(results);
    } catch (error) {
      console.error("Error fetching workouts:", error);
      res.status(500).json({ error: "Failed to fetch workouts" });
    }
  });

  app.post("/api/organizations/:orgId/workouts", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const orgId = parseInt(req.params.orgId);
      const canWrite = await storage.canWriteOrg(orgId, userId);
      if (!canWrite) return res.status(403).json({ error: "Only admins can create workouts" });

      const { title, description, workoutDate, exercises } = req.body;
      if (!title || !workoutDate) return res.status(400).json({ error: "Title and date are required" });

      const parsedDate = new Date(workoutDate);
      const normalizedDate = new Date(Date.UTC(parsedDate.getUTCFullYear(), parsedDate.getUTCMonth(), parsedDate.getUTCDate()));

      const workout = await storage.createWorkout({
        organizationId: orgId,
        title,
        description: description || null,
        exercises: exercises || null,
        workoutDate: normalizedDate,
        createdBy: userId,
      });
      res.status(201).json(workout);
    } catch (error) {
      console.error("Error creating workout:", error);
      res.status(500).json({ error: "Failed to create workout" });
    }
  });

  app.put("/api/workouts/:id", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const workoutId = parseInt(req.params.id);
      const workout = await storage.getWorkout(workoutId);
      if (!workout) return res.status(404).json({ error: "Workout not found" });

      const canWrite = await storage.canWriteOrg(workout.organizationId, userId);
      if (!canWrite) return res.status(403).json({ error: "Only admins can edit workouts" });

      const { title, description, workoutDate, exercises } = req.body;
      const updates: Record<string, unknown> = {};
      if (title !== undefined) updates.title = title;
      if (description !== undefined) updates.description = description;
      if (workoutDate !== undefined) updates.workoutDate = new Date(workoutDate);
      if (exercises !== undefined) updates.exercises = exercises;

      const updated = await storage.updateWorkout(workoutId, updates as any);
      res.json(updated);
    } catch (error) {
      console.error("Error updating workout:", error);
      res.status(500).json({ error: "Failed to update workout" });
    }
  });

  app.delete("/api/workouts/:id", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const workoutId = parseInt(req.params.id);
      const workout = await storage.getWorkout(workoutId);
      if (!workout) return res.status(404).json({ error: "Workout not found" });

      const canWrite = await storage.canWriteOrg(workout.organizationId, userId);
      if (!canWrite) return res.status(403).json({ error: "Only admins can delete workouts" });

      await storage.deleteWorkout(workoutId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting workout:", error);
      res.status(500).json({ error: "Failed to delete workout" });
    }
  });

  // ─── Workout Results ──────────────────────────────────────────

  app.post("/api/workouts/:workoutId/results", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const workoutId = parseInt(req.params.workoutId);
      const workout = await storage.getWorkout(workoutId);
      if (!workout) return res.status(404).json({ error: "Workout not found" });

      const canRead = await storage.canReadOrg(workout.organizationId, userId);
      if (!canRead) return res.status(403).json({ error: "You must be a member of this organization" });

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const wDate = new Date(workout.workoutDate);
      wDate.setHours(0, 0, 0, 0);
      if (wDate > today) return res.status(400).json({ error: "Cannot log results for a future workout" });

      const { exerciseName, resultType, weight, reps, sets, timeSeconds, rounds, distance, calories, notes, rx } = req.body;
      if (!exerciseName) return res.status(400).json({ error: "Exercise name is required" });

      if (workout.exercises) {
        try {
          const allowedExercises: string[] = JSON.parse(workout.exercises);
          if (allowedExercises.length > 0 && !allowedExercises.includes(exerciseName)) {
            return res.status(400).json({ error: `Exercise "${exerciseName}" is not allowed for this workout. Allowed: ${allowedExercises.join(", ")}` });
          }
        } catch {}
      }

      const result = await storage.createWorkoutResult({
        workoutId,
        organizationId: workout.organizationId,
        userId,
        exerciseName,
        resultType: resultType || "weight",
        weight: weight ?? null,
        reps: reps ?? null,
        sets: sets ?? null,
        timeSeconds: timeSeconds ?? null,
        rounds: rounds ?? null,
        distance: distance ?? null,
        calories: calories ?? null,
        notes: notes ?? null,
        rx: rx ?? false,
      });
      res.status(201).json(result);
    } catch (error) {
      console.error("Error creating workout result:", error);
      res.status(500).json({ error: "Failed to log result" });
    }
  });

  app.get("/api/workouts/:workoutId/results", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const workoutId = parseInt(req.params.workoutId);
      const workout = await storage.getWorkout(workoutId);
      if (!workout) return res.status(404).json({ error: "Workout not found" });
      const canRead = await storage.canReadOrg(workout.organizationId, userId);
      if (!canRead) return res.status(403).json({ error: "You must be a member of this organization" });
      const results = await storage.getResultsByWorkout(workoutId);
      res.json(results);
    } catch (error) {
      console.error("Error fetching workout results:", error);
      res.status(500).json({ error: "Failed to fetch results" });
    }
  });

  app.put("/api/workout-results/:id", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const resultId = parseInt(req.params.id);
      const existing = await storage.getWorkoutResult(resultId);
      if (!existing) return res.status(404).json({ error: "Result not found" });
      if (existing.userId !== userId) return res.status(403).json({ error: "You can only edit your own results" });

      const { exerciseName, resultType, weight, reps, sets, timeSeconds, rounds, distance, calories, notes, rx } = req.body;

      if (exerciseName) {
        const workout = await storage.getWorkout(existing.workoutId);
        if (workout?.exercises) {
          try {
            const allowedExercises: string[] = JSON.parse(workout.exercises);
            if (allowedExercises.length > 0 && !allowedExercises.includes(exerciseName)) {
              return res.status(400).json({ error: `Exercise "${exerciseName}" is not allowed for this workout. Allowed: ${allowedExercises.join(", ")}` });
            }
          } catch {}
        }
      }

      const updated = await storage.updateWorkoutResult(resultId, {
        exerciseName,
        resultType,
        weight: weight ?? null,
        reps: reps ?? null,
        sets: sets ?? null,
        timeSeconds: timeSeconds ?? null,
        rounds: rounds ?? null,
        distance: distance ?? null,
        calories: calories ?? null,
        notes: notes ?? null,
        rx: rx ?? false,
      });
      res.json(updated);
    } catch (error) {
      console.error("Error updating workout result:", error);
      res.status(500).json({ error: "Failed to update result" });
    }
  });

  app.delete("/api/workout-results/:id", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const resultId = parseInt(req.params.id);
      const existing = await storage.getWorkoutResult(resultId);
      if (!existing) return res.status(404).json({ error: "Result not found" });
      if (existing.userId !== userId) {
        const canWrite = await storage.canWriteOrg(existing.organizationId, userId);
        if (!canWrite) return res.status(403).json({ error: "You can only delete your own results" });
      }

      await storage.deleteWorkoutResult(resultId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting workout result:", error);
      res.status(500).json({ error: "Failed to delete result" });
    }
  });

  app.get("/api/organizations/:orgId/my-results", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const orgId = parseInt(req.params.orgId);
      const canRead = await storage.canReadOrg(orgId, userId);
      if (!canRead) return res.status(403).json({ error: "You must be a member of this organization" });
      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      const results = await storage.getResultsByUser(userId, orgId, limit);
      res.json(results);
    } catch (error) {
      console.error("Error fetching user results:", error);
      res.status(500).json({ error: "Failed to fetch results" });
    }
  });

  app.get("/api/organizations/:orgId/my-prs", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const orgId = parseInt(req.params.orgId);
      const canRead = await storage.canReadOrg(orgId, userId);
      if (!canRead) return res.status(403).json({ error: "You must be a member of this organization" });
      const prs = await storage.getUserPRs(userId, orgId);
      res.json(prs);
    } catch (error) {
      console.error("Error fetching PRs:", error);
      res.status(500).json({ error: "Failed to fetch PRs" });
    }
  });

  app.get("/api/organizations/:orgId/exercise-history/:exerciseName", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const orgId = parseInt(req.params.orgId);
      const canRead = await storage.canReadOrg(orgId, userId);
      if (!canRead) return res.status(403).json({ error: "You must be a member of this organization" });
      const exerciseName = decodeURIComponent(req.params.exerciseName);
      const history = await storage.getUserExerciseHistory(userId, orgId, exerciseName);
      res.json(history);
    } catch (error) {
      console.error("Error fetching exercise history:", error);
      res.status(500).json({ error: "Failed to fetch exercise history" });
    }
  });

  // ─── AI Chat ──────────────────────────────────────────────────

  app.post("/api/ai/chat", async (req: Request, res: Response) => {
    try {
      const userId = req.session.userId;
      if (!userId) return res.status(401).json({ error: "Not authenticated" });

      const { message, history, timezone } = req.body;

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");

      const user = await storage.getUser(userId);
      const isSuperAdmin = await storage.isSuperAdmin(userId);
      const orgs = await storage.getOrganizationsByUser(userId);
      const orgSummary = orgs.map(o => `${o.name} (ID: ${o.id}, type: ${o.orgType || "general"})`).join(", ");

      const userTimezone = timezone || "America/New_York";
      const now = new Date();
      const userLocalTime = now.toLocaleString("en-US", { timeZone: userTimezone });

      const systemPrompt = `You are SportSync AI, an intelligent assistant for a sports team management platform. You MUST use your tools to take actions when the user asks you to do something.

Current user: ${user?.firstName || user?.username || "User"} (${isSuperAdmin ? "Super Admin" : "Member"})
User's organizations: ${orgSummary || "None yet"}
Today's date: ${new Date().toISOString().split("T")[0]}
User's timezone: ${userTimezone}
User's local time: ${userLocalTime}

You have these tools available and MUST use them when the user requests an action:
- list_user_organizations: List all organizations the user belongs to
- get_organization_details: Get details about a specific organization
- list_organization_events: List upcoming events for an organization
- create_event: Create a new event or class (for admins/coaches)
- create_team: Create a new team (for admins/coaches)
- update_organization: Update org settings (for admins)
- delete_event: Delete a specific event by ID (for admins/coaches)

CRITICAL RULES:
1. ALWAYS call tools when the user asks to create, delete, update, or view anything. NEVER just describe what you would do - actually do it by calling the tool.
2. If you need an organization ID, first call list_user_organizations to find it.
3. If you need an event ID to delete, first call list_organization_events to find it.
4. For recurring events, use recurrence: "weekly" with a recurrenceCount.
5. IMPORTANT: For time inputs, convert the user's local time to UTC ISO 8601 format. The user is in ${userTimezone}. For example, if they say "9:00 AM" and they are in America/New_York (UTC-5), use "14:00:00.000Z". Always do this timezone conversion.
6. If a tool returns an error about permissions, explain it clearly.
7. After performing an action, confirm what was done (including the correct local time) and tell them to refresh the page.
8. Be concise. Don't be verbose.
9. When you see "[Action completed: ...]" messages in the conversation history, those are the results of your previous tool calls. Use this context to answer follow-up questions.`;

      const ai = getOpenAI();
      if (!ai) {
        res.write(`data: ${JSON.stringify({ content: "AI assistant is not configured. Please set up the OpenAI API key." })}\n\n`);
        res.write("data: [DONE]\n\n");
        return res.end();
      }

      const chatMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
        { role: "system", content: systemPrompt },
      ];

      if (history && Array.isArray(history)) {
        for (const msg of history) {
          if (msg.role === "user" || msg.role === "assistant") {
            chatMessages.push({ role: msg.role, content: msg.content });
          }
        }
      }

      chatMessages.push({ role: "user", content: message });

      const MAX_TOOL_ROUNDS = 5;
      let round = 0;

      while (round < MAX_TOOL_ROUNDS) {
        round++;

        const response = await ai.chat.completions.create({
          model: "gpt-5.2",
          messages: chatMessages,
          tools: aiTools,
          tool_choice: "auto",
        });

        const choice = response.choices[0];
        if (!choice) {
          console.error("[AI Chat] No choice in response");
          res.write(`data: ${JSON.stringify({ content: "I wasn't able to generate a response. Please try again." })}\n\n`);
          break;
        }

        const assistantMessage = choice.message;
        chatMessages.push(assistantMessage);

        console.log(`[AI Chat] Round ${round}, finish_reason: ${choice.finish_reason}, tool_calls: ${JSON.stringify(assistantMessage.tool_calls?.map((t: any) => t.function?.name) || [])}, has_content: ${!!assistantMessage.content}`);

        const hasToolCalls = assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0;

        if (hasToolCalls) {
          for (const tc of assistantMessage.tool_calls!) {
            const toolCall = tc as any;
            const fnName = toolCall.function?.name || toolCall.name || "unknown";
            const fnArgs = toolCall.function?.arguments || "{}";
            try {
              const args = JSON.parse(fnArgs);
              console.log(`[AI Chat] Executing tool: ${fnName}`, JSON.stringify(args));
              res.write(`data: ${JSON.stringify({ toolCall: { name: fnName, args } })}\n\n`);

              const result = await executeToolCall(fnName, args, { userId });
              console.log(`[AI Chat] Tool result: ${result.substring(0, 300)}`);

              chatMessages.push({
                role: "tool",
                tool_call_id: toolCall.id,
                content: result,
              });

              const parsed = JSON.parse(result);
              if (parsed.success) {
                res.write(`data: ${JSON.stringify({ actionResult: { tool: fnName, result: parsed } })}\n\n`);
              } else if (parsed.error) {
                res.write(`data: ${JSON.stringify({ toolError: { tool: fnName, error: parsed.error } })}\n\n`);
              }
            } catch (toolErr) {
              console.error(`[AI Chat] Tool execution error for ${fnName}:`, toolErr);
              chatMessages.push({
                role: "tool",
                tool_call_id: toolCall.id,
                content: JSON.stringify({ error: `Tool execution failed: ${toolErr instanceof Error ? toolErr.message : "Unknown error"}` }),
              });
              res.write(`data: ${JSON.stringify({ toolError: { tool: fnName, error: "Tool execution failed" } })}\n\n`);
            }
          }
        } else {
          if (assistantMessage.content) {
            res.write(`data: ${JSON.stringify({ content: assistantMessage.content })}\n\n`);
          } else {
            console.warn("[AI Chat] Model returned no content and no tool calls");
            res.write(`data: ${JSON.stringify({ content: "I processed your request but didn't have anything specific to say. Could you rephrase or ask me something else?" })}\n\n`);
          }
          break;
        }
      }

      if (round >= MAX_TOOL_ROUNDS) {
        const finalResponse = await ai.chat.completions.create({
          model: "gpt-5.2",
          messages: chatMessages,
          max_completion_tokens: 1024,
        });
        const finalContent = finalResponse.choices[0]?.message?.content;
        if (finalContent) {
          res.write(`data: ${JSON.stringify({ content: finalContent })}\n\n`);
        }
      }

      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    } catch (error) {
      console.error("Error in AI chat:", error);
      if (res.headersSent) {
        res.write(`data: ${JSON.stringify({ error: "Failed to process message" })}\n\n`);
        res.end();
      } else {
        res.status(500).json({ error: "Failed to process AI chat" });
      }
    }
  });

  // ==================== TOURNAMENT ROUTES ====================

  const searchNearbySchema = z.object({
    sport: z.string().min(1).max(50),
    location: z.string().min(1).max(100),
    ageGroup: z.string().max(20).optional(),
    month: z.string().max(20).optional(),
    year: z.string().max(4).optional(),
  });

  app.post("/api/tournaments/search-nearby", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const parsed = searchNearbySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid input. Provide sport (max 50 chars) and location (max 100 chars)." });
      }
      const { sport, location, ageGroup, month, year } = parsed.data;

      const ai = getOpenAI();
      if (!ai) {
        return res.status(503).json({ error: "AI service not available" });
      }

      const today = new Date();
      const todayStr = today.toISOString().split("T")[0];
      const currentMonth = today.toLocaleString("en-US", { month: "long" });
      const currentYear = today.getFullYear();

      const searchMonth = month || currentMonth;
      const searchYear = year ? parseInt(year) : currentYear;

      let startDateStr: string;
      let endDateStr: string;

      if (month) {
        const monthNames = ["January","February","March","April","May","June","July","August","September","October","November","December"];
        const monthIndex = monthNames.indexOf(month);
        if (monthIndex >= 0) {
          const start = new Date(searchYear, monthIndex, 1);
          const end = new Date(searchYear, monthIndex + 1, 0);
          startDateStr = start.toISOString().split("T")[0];
          endDateStr = end.toISOString().split("T")[0];
        } else {
          startDateStr = todayStr;
          const threeMonthsLater = new Date(today);
          threeMonthsLater.setMonth(threeMonthsLater.getMonth() + 3);
          endDateStr = threeMonthsLater.toISOString().split("T")[0];
        }
      } else {
        startDateStr = todayStr;
        const threeMonthsLater = new Date(today);
        threeMonthsLater.setMonth(threeMonthsLater.getMonth() + 3);
        endDateStr = threeMonthsLater.toISOString().split("T")[0];
      }

      const sportLower = sport.toLowerCase();
      const sportSearchTerms: Record<string, string[]> = {
        swimming: ["swim meet", "swim invitational", "swim championship", "USA Swimming meet", "swim competition"],
        basketball: ["basketball tournament", "basketball showcase", "basketball invitational", "hoops tournament"],
        soccer: ["soccer tournament", "soccer cup", "soccer league", "futsal tournament", "soccer showcase"],
        baseball: ["baseball tournament", "baseball classic", "baseball invitational"],
        softball: ["softball tournament", "softball invitational", "softball showcase"],
        volleyball: ["volleyball tournament", "volleyball invitational", "volleyball classic"],
        football: ["football tournament", "football jamboree", "football invitational"],
        tennis: ["tennis tournament", "tennis open", "tennis championship"],
        "track and field": ["track meet", "track invitational", "track and field championship"],
        wrestling: ["wrestling tournament", "wrestling invitational", "wrestling meet"],
        lacrosse: ["lacrosse tournament", "lacrosse invitational", "lacrosse showcase"],
        hockey: ["hockey tournament", "hockey showcase", "hockey invitational"],
        "water polo": ["water polo tournament", "water polo invitational", "water polo cup"],
      };

      const searchTerms = sportSearchTerms[sportLower] || [`${sport} tournament`, `${sport} competition`, `${sport} invitational`];
      const dateRange = month ? `${month} ${searchYear}` : `${currentMonth} ${currentYear}`;

      const searchQueries = [
        `${searchTerms[0]} near ${location} ${dateRange}`,
        `${searchTerms[1] || searchTerms[0]} ${location} ${dateRange} schedule`,
        `upcoming ${sport} events ${location} ${dateRange}`,
      ];

      const response = await ai.responses.create({
        model: "gpt-4o-mini",
        tools: [{ type: "web_search_preview" as any }],
        instructions: `You are a sports event search assistant specializing in finding REAL ${sport} events.

IMPORTANT CONTEXT:
- Sport: ${sport}
- For Swimming: search for "swim meets", "swim invitationals", "swim championships", "USA Swimming sanctioned meets". Do NOT include water polo or artistic/synchronized swimming.
- For other sports: use appropriate terminology (tournaments, invitationals, showcases, cups, etc.)
- Location: near ${location} (within ~150 mile radius)
- Date range: ONLY events on or after ${todayStr} (today) through ${endDateStr}. Do NOT include any events that have already passed.

SEARCH STRATEGY - YOU MUST DO AT LEAST 5 SEPARATE WEB SEARCHES:
1. "${searchQueries[0]}"
2. "${searchQueries[1]}"
3. "${searchQueries[2]}"
4. "${sport} ${location} upcoming events schedule ${searchYear}"
5. "${searchTerms[0]} southern california ${dateRange}" (or regional equivalent)
Also search sport-specific websites and directories. For example:
- Swimming: socalswim.org, usaswimming.org, swimphone.com, teamunify sites, swimmeet.com
- Basketball: exposureevents.com, travelsports.com, aauevents.com, basketball tournament directories
- Soccer: gotsoccer.com, tourneycentral.com
- Other sports: search the relevant national/regional governing body websites

After ALL searches are complete, compile every unique event you found into a JSON array. Include ALL events found — do not limit or summarize. Return ONLY the JSON array with no other text, markdown, or code fences.

Each object must have these exact fields:
- "name": string (exact event name from search results)
- "sport": "${sport}"
- "location": string (specific city, state and venue name)
- "startDate": string (YYYY-MM-DD format, MUST be on or after ${todayStr})
- "endDate": string (YYYY-MM-DD format)
- "description": string (brief description, max 200 chars)
- "estimatedTeams": number (estimated participants/teams, 1-200)
- "entryFee": string (e.g. "$150 per team" or "Contact organizer" if unknown)
- "ageGroups": string[] (e.g. ["U12", "U14"] or ["Open"])
- "format": string (e.g. "Timed Finals", "Round Robin", "Single Elimination", etc.)
- "registrationUrl": string (direct URL to event page or registration, if found)

CRITICAL RULES:
- ONLY include events you actually found via web search.
- ONLY include ${sport} events — exclude other sports entirely.
- ONLY include FUTURE events (on or after ${todayStr}). NEVER include past events.
- Use real names, real venues, real dates from search results.
- Include ALL events found across all searches — do not limit the count.
- Include registration/info URLs when found.`,
        input: `Search extensively for ALL real upcoming ${sport} events near ${location}${ageGroup ? ` for age group ${ageGroup}` : ""} happening ${month ? `in ${month} ${searchYear}` : `from ${currentMonth} ${currentYear} through the next 3 months`}. Today is ${todayStr} — only include events on or after today. Do at least 5 different web searches to be thorough. Check event listing sites, local sports organizations, and ${sport}-specific directories. I want to see EVERY event available, not just a few. Include showcases, invitationals, championships, league events, and any other ${sport} competitions in the area.`,
      } as any);

      const outputText = (response as any).output_text || "[]";
      const content = outputText;
      const jsonMatch = content.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        return res.json([]);
      }

      let results: any[];
      try {
        results = JSON.parse(jsonMatch[0]);
      } catch {
        return res.json([]);
      }

      if (!Array.isArray(results)) return res.json([]);

      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      const sanitized = results
        .filter((t: any) => {
          if (!t || typeof t.name !== "string" || typeof t.location !== "string") return false;
          const start = dateRegex.test(t.startDate) ? t.startDate : null;
          if (start && start < todayStr) return false;
          return true;
        })
        .map((t: any) => ({
          name: String(t.name).slice(0, 200),
          sport: String(t.sport || sport).slice(0, 50),
          location: String(t.location).slice(0, 200),
          startDate: dateRegex.test(t.startDate) ? t.startDate : todayStr,
          endDate: dateRegex.test(t.endDate) ? t.endDate : todayStr,
          description: String(t.description || "").slice(0, 300),
          estimatedTeams: typeof t.estimatedTeams === "number" ? Math.min(Math.max(t.estimatedTeams, 1), 200) : 0,
          entryFee: String(t.entryFee || "TBD").slice(0, 50),
          ageGroups: Array.isArray(t.ageGroups) ? t.ageGroups.filter((a: any) => typeof a === "string").slice(0, 10).map((a: string) => a.slice(0, 20)) : [],
          format: String(t.format || "TBD").slice(0, 50),
          registrationUrl: typeof t.registrationUrl === "string" ? String(t.registrationUrl).slice(0, 500) : null,
        }));

      res.json(sanitized);
    } catch (error) {
      console.error("Error searching nearby tournaments:", error);
      res.status(500).json({ error: "Failed to search for tournaments" });
    }
  });

  app.get("/api/tournaments", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const sport = req.query.sport as string | undefined;
      const results = await storage.searchTournaments(sport || undefined);
      res.json(results);
    } catch (error) {
      console.error("Error fetching tournaments:", error);
      res.status(500).json({ error: "Failed to fetch tournaments" });
    }
  });

  app.get("/api/tournaments/:id", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const id = parseInt(req.params.id);
      const tournament = await storage.getTournament(id);
      if (!tournament) return res.status(404).json({ error: "Tournament not found" });
      const tTeams = await storage.getTournamentTeams(id);
      const games = await storage.getTournamentGames(id);
      res.json({ ...tournament, teams: tTeams, games });
    } catch (error) {
      console.error("Error fetching tournament:", error);
      res.status(500).json({ error: "Failed to fetch tournament" });
    }
  });

  app.post("/api/tournaments", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const body = insertTournamentSchema.parse({
        ...req.body,
        startDate: new Date(req.body.startDate),
        endDate: new Date(req.body.endDate),
        createdBy: req.session.userId,
      });
      const tournament = await storage.createTournament(body);
      res.status(201).json(tournament);
    } catch (error) {
      console.error("Error creating tournament:", error);
      res.status(400).json({ error: "Failed to create tournament" });
    }
  });

  app.patch("/api/tournaments/:id", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const id = parseInt(req.params.id);
      const tournament = await storage.getTournament(id);
      if (!tournament) return res.status(404).json({ error: "Tournament not found" });
      if (tournament.createdBy !== req.session.userId) {
        const isAdmin = await storage.isSuperAdmin(req.session.userId);
        if (!isAdmin) return res.status(403).json({ error: "Access denied" });
      }
      const updates: Record<string, any> = { ...req.body };
      if (updates.startDate) updates.startDate = new Date(updates.startDate);
      if (updates.endDate) updates.endDate = new Date(updates.endDate);
      const updated = await storage.updateTournament(id, updates);
      res.json(updated);
    } catch (error) {
      console.error("Error updating tournament:", error);
      res.status(400).json({ error: "Failed to update tournament" });
    }
  });

  app.delete("/api/tournaments/:id", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const id = parseInt(req.params.id);
      const tournament = await storage.getTournament(id);
      if (!tournament) return res.status(404).json({ error: "Tournament not found" });
      if (tournament.createdBy !== req.session.userId) {
        const isAdmin = await storage.isSuperAdmin(req.session.userId);
        if (!isAdmin) return res.status(403).json({ error: "Access denied" });
      }
      await storage.deleteTournament(id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting tournament:", error);
      res.status(500).json({ error: "Failed to delete tournament" });
    }
  });

  app.get("/api/tournaments/:id/teams", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const id = parseInt(req.params.id);
      const tTeams = await storage.getTournamentTeams(id);
      res.json(tTeams);
    } catch (error) {
      console.error("Error fetching tournament teams:", error);
      res.status(500).json({ error: "Failed to fetch tournament teams" });
    }
  });

  app.get("/api/teams/:teamId/tournaments", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const teamId = parseInt(req.params.teamId);
      const teamTournaments = await storage.getTournamentsByTeam(teamId);
      res.json(teamTournaments);
    } catch (error) {
      console.error("Error fetching team tournaments:", error);
      res.status(500).json({ error: "Failed to fetch team tournaments" });
    }
  });

  app.post("/api/tournaments/import", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const { name, sport, location, startDate, endDate, description, entryFee, ageGroups, format, teamId, externalUrl } = req.body;
      if (!name || !startDate || !endDate) {
        return res.status(400).json({ error: "Name, startDate, and endDate are required" });
      }
      const tournament = await storage.createTournament({
        name,
        sport: sport || null,
        location: location || null,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        description: description || null,
        entryFee: entryFee || null,
        ageGroups: ageGroups || null,
        format: format || "custom",
        externalUrl: externalUrl || null,
        organizationId: null,
        notes: null,
      });
      if (teamId) {
        const team = await storage.getTeam(parseInt(teamId));
        if (team) {
          await storage.addTournamentTeam({ tournamentId: tournament.id, teamId: parseInt(teamId), seed: null });
        }
      }
      res.status(201).json(tournament);
    } catch (error) {
      console.error("Error importing tournament:", error);
      res.status(500).json({ error: "Failed to import tournament" });
    }
  });

  app.post("/api/tournaments/:id/teams", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const tournamentId = parseInt(req.params.id);
      const { teamId, seed } = req.body;
      if (!teamId) return res.status(400).json({ error: "teamId is required" });
      const tournament = await storage.getTournament(tournamentId);
      if (!tournament) return res.status(404).json({ error: "Tournament not found" });
      const team = await storage.getTeam(teamId);
      if (!team) return res.status(404).json({ error: "Team not found" });
      const existing = await storage.getTournamentTeams(tournamentId);
      if (existing.some(e => e.teamId === teamId)) {
        return res.status(400).json({ error: "Team already in tournament" });
      }
      const entry = await storage.addTournamentTeam({ tournamentId, teamId, seed: seed || null });
      res.status(201).json(entry);
    } catch (error) {
      console.error("Error adding team to tournament:", error);
      res.status(400).json({ error: "Failed to add team to tournament" });
    }
  });

  app.delete("/api/tournaments/:id/teams/:teamId", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const tournamentId = parseInt(req.params.id);
      const teamId = parseInt(req.params.teamId);
      await storage.removeTournamentTeam(tournamentId, teamId);
      res.json({ success: true });
    } catch (error) {
      console.error("Error removing team from tournament:", error);
      res.status(500).json({ error: "Failed to remove team from tournament" });
    }
  });

  app.get("/api/tournaments/:id/games", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const id = parseInt(req.params.id);
      const games = await storage.getTournamentGames(id);
      res.json(games);
    } catch (error) {
      console.error("Error fetching tournament games:", error);
      res.status(500).json({ error: "Failed to fetch tournament games" });
    }
  });

  app.post("/api/tournaments/:id/games", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const tournamentId = parseInt(req.params.id);
      const tournament = await storage.getTournament(tournamentId);
      if (!tournament) return res.status(404).json({ error: "Tournament not found" });
      const { teamId, opponent, title, startTime, endTime, location } = req.body;
      if (!teamId || !startTime || !endTime) {
        return res.status(400).json({ error: "teamId, startTime and endTime are required" });
      }
      const tTeams = await storage.getTournamentTeams(tournamentId);
      if (!tTeams.some(t => t.teamId === teamId)) {
        return res.status(400).json({ error: "Team is not part of this tournament" });
      }
      const event = await storage.createEvent({
        teamId,
        title: title || `${tournament.name} Game`,
        eventType: "game",
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        location: location || tournament.location || null,
        opponent: opponent || null,
        tournamentId,
        description: null,
        homeScore: null,
        awayScore: null,
        notes: null,
        recurrenceGroupId: null,
        createdBy: req.session.userId,
      });
      res.status(201).json(event);
    } catch (error) {
      console.error("Error creating tournament game:", error);
      res.status(400).json({ error: "Failed to create tournament game" });
    }
  });

  // Public tournament listing - no auth required
  app.get("/api/public/tournaments", async (req: Request, res: Response) => {
    try {
      const allPublic = await storage.getPublicTournaments();
      const results = await Promise.all(allPublic.map(async (t) => {
        const tTeams = await storage.getTournamentTeams(t.id);
        return { ...t, teams: tTeams, teamCount: tTeams.length };
      }));
      res.json(results);
    } catch (error) {
      console.error("Error fetching public tournaments:", error);
      res.status(500).json({ error: "Failed to fetch public tournaments" });
    }
  });

  // Public tournament detail - no auth required
  app.get("/api/public/tournaments/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const tournament = await storage.getTournament(id);
      if (!tournament || !tournament.isPublic) return res.status(404).json({ error: "Tournament not found" });
      const tTeams = await storage.getTournamentTeams(id);
      const bracketGamesList = await storage.getBracketGames(id);
      const rawStats = await storage.getPlayerStats(id);
      const stats = rawStats.map(s => {
        const { player, ...rest } = s as any;
        return {
          ...rest,
          player: player ? { id: player.id, firstName: player.firstName, lastName: player.lastName, avatarUrl: player.avatarUrl } : undefined,
        };
      });
      res.json({ ...tournament, teams: tTeams, bracketGames: bracketGamesList, stats });
    } catch (error) {
      console.error("Error fetching public tournament detail:", error);
      res.status(500).json({ error: "Failed to fetch tournament" });
    }
  });

  // Bracket Games CRUD
  app.get("/api/tournaments/:id/bracket", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const id = parseInt(req.params.id);
      const games = await storage.getBracketGames(id);
      res.json(games);
    } catch (error) {
      console.error("Error fetching bracket:", error);
      res.status(500).json({ error: "Failed to fetch bracket" });
    }
  });

  app.post("/api/tournaments/:id/bracket/generate", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const tournamentId = parseInt(req.params.id);
      const tournament = await storage.getTournament(tournamentId);
      if (!tournament) return res.status(404).json({ error: "Tournament not found" });

      await storage.deleteBracketGamesByTournament(tournamentId);
      const tTeams = await storage.getTournamentTeams(tournamentId);
      const teamIds = tTeams.map(t => t.teamId);
      const format = (tournament.format || "single_elimination") as TournamentFormat;

      if (format === "single_elimination" || format === "double_elimination") {
        const numTeams = teamIds.length;
        if (numTeams < 2) return res.status(400).json({ error: "Need at least 2 teams" });

        const nextPow2 = Math.pow(2, Math.ceil(Math.log2(numTeams)));
        const totalRounds = Math.ceil(Math.log2(nextPow2));
        const totalGames = nextPow2 - 1;

        const gameIds: number[] = [];
        for (let i = 0; i < totalGames; i++) {
          let round = 1;
          let gamesInRound = nextPow2 / 2;
          let cumulative = 0;
          while (i >= cumulative + gamesInRound) {
            cumulative += gamesInRound;
            round++;
            gamesInRound = Math.floor(gamesInRound / 2);
          }
          const position = i - cumulative;

          const game = await storage.createBracketGame({
            tournamentId,
            round,
            position,
            homeTeamId: null,
            awayTeamId: null,
            homeScore: null,
            awayScore: null,
            winnerId: null,
            status: "scheduled",
            scheduledTime: null,
            location: tournament.location || null,
            courtField: null,
            nextGameId: null,
          });
          gameIds.push(game.id);
        }

        // Link games: winner of game advances to next round
        let gameIndex = 0;
        let gamesInRound = nextPow2 / 2;
        for (let round = 1; round < totalRounds; round++) {
          const nextRoundStart = gameIndex + gamesInRound;
          for (let pos = 0; pos < gamesInRound; pos++) {
            const nextGameIdx = nextRoundStart + Math.floor(pos / 2);
            if (nextGameIdx < gameIds.length) {
              await storage.updateBracketGame(gameIds[gameIndex + pos], { nextGameId: gameIds[nextGameIdx] });
            }
          }
          gameIndex += gamesInRound;
          gamesInRound = Math.floor(gamesInRound / 2);
        }

        // Seed teams into first round with byes
        const shuffled = [...teamIds].sort(() => Math.random() - 0.5);
        const firstRoundGames = nextPow2 / 2;
        for (let i = 0; i < firstRoundGames; i++) {
          const homeIdx = i;
          const awayIdx = nextPow2 - 1 - i;
          const homeTeam = homeIdx < shuffled.length ? shuffled[homeIdx] : null;
          const awayTeam = awayIdx < shuffled.length ? shuffled[awayIdx] : null;

          if (homeTeam && !awayTeam) {
            // Bye: advance home team
            const game = await storage.getBracketGame(gameIds[i]);
            await storage.updateBracketGame(gameIds[i], { homeTeamId: homeTeam, winnerId: homeTeam, status: "completed" });
            if (game?.nextGameId) {
              const nextGame = await storage.getBracketGame(game.nextGameId);
              if (nextGame) {
                if (i % 2 === 0) {
                  await storage.updateBracketGame(game.nextGameId, { homeTeamId: homeTeam });
                } else {
                  await storage.updateBracketGame(game.nextGameId, { awayTeamId: homeTeam });
                }
              }
            }
          } else {
            await storage.updateBracketGame(gameIds[i], {
              homeTeamId: homeTeam,
              awayTeamId: awayTeam,
            });
          }
        }
      } else if (format === "round_robin" || format === "pool_play") {
        let position = 0;
        for (let i = 0; i < teamIds.length; i++) {
          for (let j = i + 1; j < teamIds.length; j++) {
            await storage.createBracketGame({
              tournamentId,
              round: 1,
              position: position++,
              homeTeamId: teamIds[i],
              awayTeamId: teamIds[j],
              homeScore: null,
              awayScore: null,
              winnerId: null,
              status: "scheduled",
              scheduledTime: null,
              location: tournament.location || null,
              courtField: null,
              nextGameId: null,
            });
          }
        }
      }

      const games = await storage.getBracketGames(tournamentId);
      res.json(games);
    } catch (error) {
      console.error("Error generating bracket:", error);
      res.status(500).json({ error: "Failed to generate bracket" });
    }
  });

  app.patch("/api/bracket-games/:id/score", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const id = parseInt(req.params.id);
      const { homeScore, awayScore } = req.body;
      if (homeScore === undefined || awayScore === undefined) {
        return res.status(400).json({ error: "homeScore and awayScore are required" });
      }

      const game = await storage.getBracketGame(id);
      if (!game) return res.status(404).json({ error: "Game not found" });

      const winnerId = homeScore > awayScore ? game.homeTeamId : awayScore > homeScore ? game.awayTeamId : null;

      await storage.updateBracketGame(id, {
        homeScore,
        awayScore,
        winnerId,
        status: "completed",
      });

      // Advance winner to next game
      if (winnerId && game.nextGameId) {
        const nextGame = await storage.getBracketGame(game.nextGameId);
        if (nextGame) {
          // Find which slot this game feeds into
          const sameRoundGames = await storage.getBracketGames(game.tournamentId);
          const currentRoundGames = sameRoundGames.filter(g => g.round === game.round && g.nextGameId === game.nextGameId);
          const isFirstFeeder = currentRoundGames.length > 0 && currentRoundGames[0].id === game.id;
          if (isFirstFeeder) {
            await storage.updateBracketGame(game.nextGameId, { homeTeamId: winnerId });
          } else {
            await storage.updateBracketGame(game.nextGameId, { awayTeamId: winnerId });
          }
        }
      }

      const updated = await storage.getBracketGame(id);
      res.json(updated);
    } catch (error) {
      console.error("Error updating score:", error);
      res.status(500).json({ error: "Failed to update score" });
    }
  });

  // Player Stats CRUD
  app.get("/api/tournaments/:id/stats", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const id = parseInt(req.params.id);
      const rawStats = await storage.getPlayerStats(id);
      const stats = rawStats.map((s: any) => {
        const { player, ...rest } = s;
        return {
          ...rest,
          player: player ? { id: player.id, firstName: player.firstName, lastName: player.lastName, avatarUrl: player.avatarUrl } : undefined,
        };
      });
      res.json(stats);
    } catch (error) {
      console.error("Error fetching player stats:", error);
      res.status(500).json({ error: "Failed to fetch stats" });
    }
  });

  app.get("/api/players/:id/stats", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const playerId = req.params.id;
      const stats = await storage.getPlayerStatsByPlayer(playerId);
      const user = await storage.getUser(playerId);
      const safePlayer = user ? { id: user.id, firstName: user.firstName, lastName: user.lastName, avatarUrl: user.avatarUrl } : null;
      res.json({ player: safePlayer, stats });
    } catch (error) {
      console.error("Error fetching player stats:", error);
      res.status(500).json({ error: "Failed to fetch player stats" });
    }
  });

  app.get("/api/players/:id/profile", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const playerId = req.params.id;
      const user = await storage.getUser(playerId);
      if (!user) return res.status(404).json({ error: "Player not found" });
      const stats = await storage.getPlayerStatsByPlayer(playerId);
      const allTeamMembers = await storage.getTeamMembersByUser(playerId);
      const teamsData = await Promise.all(allTeamMembers.map(async (tm) => {
        const team = await storage.getTeam(tm.teamId);
        return { ...tm, team };
      }));
      const sanitizedStats = stats.map((s: any) => {
        const { player, ...rest } = s;
        return rest;
      });
      res.json({
        player: { id: user.id, firstName: user.firstName, lastName: user.lastName, avatarUrl: user.avatarUrl },
        stats: sanitizedStats,
        teams: teamsData,
      });
    } catch (error) {
      console.error("Error fetching player profile:", error);
      res.status(500).json({ error: "Failed to fetch player profile" });
    }
  });

  app.post("/api/tournaments/:id/stats", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const tournamentId = parseInt(req.params.id);
      const stat = await storage.createPlayerStat({
        ...req.body,
        tournamentId,
      });
      res.status(201).json(stat);
    } catch (error) {
      console.error("Error creating player stat:", error);
      res.status(400).json({ error: "Failed to create stat" });
    }
  });

  app.patch("/api/player-stats/:id", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const id = parseInt(req.params.id);
      const updated = await storage.updatePlayerStat(id, req.body);
      res.json(updated);
    } catch (error) {
      console.error("Error updating player stat:", error);
      res.status(400).json({ error: "Failed to update stat" });
    }
  });

  app.delete("/api/player-stats/:id", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const id = parseInt(req.params.id);
      await storage.deletePlayerStat(id);
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting player stat:", error);
      res.status(500).json({ error: "Failed to delete stat" });
    }
  });

  app.get("/api/bracket-games/:id/stats", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const id = parseInt(req.params.id);
      const stats = await storage.getPlayerStatsByGame(id);
      res.json(stats);
    } catch (error) {
      console.error("Error fetching game stats:", error);
      res.status(500).json({ error: "Failed to fetch game stats" });
    }
  });

  app.get("/api/sports", async (req: Request, res: Response) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    try {
      const allTeams = await storage.getAllTeams();
      const sports = [...new Set(allTeams.map(t => t.sport).filter(Boolean))].sort();
      res.json(sports);
    } catch (error) {
      console.error("Error fetching sports:", error);
      res.status(500).json({ error: "Failed to fetch sports" });
    }
  });

  return httpServer;
}

export function startReminderScheduler() {
  const INTERVAL = 60 * 60 * 1000;
  
  async function checkAndSendReminders() {
    try {
      const upcomingEvents = await storage.getEventsNeedingReminder();
      for (const event of upcomingEvents) {
        try {
          await sendEventReminderEmails(event);
        } catch (err) {
          console.error(`Failed to send reminder for event ${event.id}:`, err);
        }
      }
      if (upcomingEvents.length > 0) {
        console.log(`Processed ${upcomingEvents.length} event reminders`);
      }
    } catch (err) {
      console.error("Error in reminder scheduler:", err);
    }
  }

  checkAndSendReminders();
  setInterval(checkAndSendReminders, INTERVAL);
  console.log("Event reminder scheduler started (checking every hour)");
}
