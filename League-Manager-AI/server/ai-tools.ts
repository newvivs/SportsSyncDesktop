import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { randomUUID } from "crypto";
import { storage } from "./storage";
import { db } from "./db";
import { events } from "../shared/schema";
import { eq, and } from "drizzle-orm";

export const aiTools: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "list_user_organizations",
      description: "List all organizations the current user belongs to, along with their role in each.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "get_organization_details",
      description: "Get detailed information about an organization including its teams, members, and upcoming events.",
      parameters: {
        type: "object",
        properties: {
          organizationId: { type: "number", description: "The ID of the organization" },
        },
        required: ["organizationId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_organization_events",
      description: "List all events/classes for an organization. Use this to see what's scheduled.",
      parameters: {
        type: "object",
        properties: {
          organizationId: { type: "number", description: "The ID of the organization" },
        },
        required: ["organizationId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_event",
      description: "Create a new event or class for an organization. Only admins/coaches can do this. For recurring events, use the recurrence field.",
      parameters: {
        type: "object",
        properties: {
          organizationId: { type: "number", description: "The organization to create the event for" },
          title: { type: "string", description: "Event title (e.g., 'Morning Yoga', 'Legs and Core')" },
          eventType: { type: "string", enum: ["practice", "game", "tournament", "meeting", "class", "other"], description: "Type of event" },
          startTime: { type: "string", description: "Start time in ISO 8601 format (e.g., '2026-03-01T09:00:00.000Z')" },
          endTime: { type: "string", description: "End time in ISO 8601 format" },
          description: { type: "string", description: "Event description" },
          location: { type: "string", description: "Event location" },
          maxCapacity: { type: "number", description: "Maximum number of attendees" },
          recurrence: { type: "string", enum: ["none", "weekly"], description: "Recurrence pattern. 'weekly' creates events every week for ~6 months." },
          recurrenceCount: { type: "number", description: "Number of recurring events to create (default 24 for weekly)" },
        },
        required: ["organizationId", "title", "eventType", "startTime", "endTime"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_team",
      description: "Create a new team within an organization. Only admins/coaches can do this.",
      parameters: {
        type: "object",
        properties: {
          organizationId: { type: "number", description: "The organization to create the team in" },
          name: { type: "string", description: "Team name" },
          sport: { type: "string", description: "Sport type (e.g., 'CrossFit', 'Basketball', 'Soccer')" },
          ageGroup: { type: "string", description: "Age group (e.g., 'Adult', 'Youth', 'U12')" },
          season: { type: "string", description: "Season (e.g., 'Spring 2026', 'Year-round')" },
        },
        required: ["organizationId", "name", "sport"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_organization",
      description: "Update organization settings like name, description, or type. Only admins can do this.",
      parameters: {
        type: "object",
        properties: {
          organizationId: { type: "number", description: "The organization to update" },
          name: { type: "string", description: "New organization name" },
          description: { type: "string", description: "New description" },
          orgType: { type: "string", description: "Organization type (e.g., 'Gym/Workout', 'Sports League', 'Club')" },
        },
        required: ["organizationId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_event",
      description: "Delete a specific event by its ID. Only admins/coaches can do this.",
      parameters: {
        type: "object",
        properties: {
          eventId: { type: "number", description: "The ID of the event to delete" },
        },
        required: ["eventId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_recurring_events",
      description: "Delete ALL events in a recurring series by recurrence group ID. Use this to remove an entire class series at once instead of deleting one by one. Get the recurrenceGroupId from list_organization_events.",
      parameters: {
        type: "object",
        properties: {
          recurrenceGroupId: { type: "string", description: "The UUID of the recurrence group to delete" },
          organizationId: { type: "number", description: "The organization ID for permission checking" },
        },
        required: ["recurrenceGroupId", "organizationId"],
      },
    },
  },
];

interface ToolContext {
  userId: string;
}

export async function executeToolCall(
  toolName: string,
  args: Record<string, unknown>,
  ctx: ToolContext
): Promise<string> {
  try {
    switch (toolName) {
      case "list_user_organizations":
        return await listUserOrganizations(ctx);
      case "get_organization_details":
        return await getOrganizationDetails(args.organizationId as number, ctx);
      case "list_organization_events":
        return await listOrganizationEvents(args.organizationId as number, ctx);
      case "create_event":
        return await createEvent(args, ctx);
      case "create_team":
        return await createTeam(args, ctx);
      case "update_organization":
        return await updateOrganization(args, ctx);
      case "delete_event":
        return await deleteEvent(args.eventId as number, ctx);
      case "delete_recurring_events":
        return await deleteRecurringEvents(args.recurrenceGroupId as string, args.organizationId as number, ctx);
      default:
        return JSON.stringify({ error: `Unknown tool: ${toolName}` });
    }
  } catch (error) {
    console.error(`AI tool error (${toolName}):`, error);
    return JSON.stringify({ error: `Failed to execute ${toolName}: ${error instanceof Error ? error.message : "Unknown error"}` });
  }
}

async function listUserOrganizations(ctx: ToolContext): Promise<string> {
  const orgs = await storage.getOrganizationsByUser(ctx.userId);
  const results = [];
  for (const org of orgs) {
    const role = await storage.getUserOrgRole(org.id, ctx.userId);
    const canWrite = await storage.canWriteOrg(org.id, ctx.userId);
    results.push({
      id: org.id,
      name: org.name,
      description: org.description,
      orgType: org.orgType,
      userRole: role,
      canManage: canWrite,
    });
  }
  return JSON.stringify({ organizations: results });
}

async function getOrganizationDetails(orgId: number, ctx: ToolContext): Promise<string> {
  const isMember = await storage.isOrgMember(orgId, ctx.userId);
  const isSuperAdmin = await storage.isSuperAdmin(ctx.userId);
  if (!isMember && !isSuperAdmin) {
    return JSON.stringify({ error: "You are not a member of this organization." });
  }

  const org = await storage.getOrganization(orgId);
  if (!org) return JSON.stringify({ error: "Organization not found." });

  const teams = await storage.getTeamsByOrganization(orgId);
  const members = await storage.getOrgMembers(orgId);
  const role = await storage.getUserOrgRole(orgId, ctx.userId);
  const canWrite = await storage.canWriteOrg(orgId, ctx.userId);

  return JSON.stringify({
    organization: { id: org.id, name: org.name, description: org.description, orgType: org.orgType },
    teams: teams.map(t => ({ id: t.id, name: t.name, sport: t.sport, ageGroup: t.ageGroup, season: t.season })),
    memberCount: members.length,
    userRole: role,
    canManage: canWrite,
  });
}

async function listOrganizationEvents(orgId: number, ctx: ToolContext): Promise<string> {
  const isMember = await storage.isOrgMember(orgId, ctx.userId);
  const isSuperAdmin = await storage.isSuperAdmin(ctx.userId);
  if (!isMember && !isSuperAdmin) {
    return JSON.stringify({ error: "You are not a member of this organization." });
  }

  const events = await storage.getEventsByOrganization(orgId);
  const now = new Date();
  const upcoming = events
    .filter(e => new Date(e.startTime) >= now)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
    .slice(0, 20);

  const uniqueClasses = new Map<string, { title: string; recurrenceGroupId: string | null; count: number; nextTime: string; sampleId: number }>();
  const allUpcoming = events
    .filter(e => new Date(e.startTime) >= now)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  for (const e of allUpcoming) {
    const key = e.recurrenceGroupId || `single-${e.id}`;
    if (!uniqueClasses.has(key)) {
      uniqueClasses.set(key, {
        title: e.title,
        recurrenceGroupId: e.recurrenceGroupId,
        count: 1,
        nextTime: e.startTime instanceof Date ? e.startTime.toISOString() : String(e.startTime),
        sampleId: e.id,
      });
    } else {
      uniqueClasses.get(key)!.count++;
    }
  }

  return JSON.stringify({
    totalEvents: events.length,
    totalUpcoming: allUpcoming.length,
    upcomingEvents: upcoming.map(e => ({
      id: e.id,
      title: e.title,
      eventType: e.eventType,
      startTime: e.startTime,
      endTime: e.endTime,
      location: e.location,
      maxCapacity: e.maxCapacity,
      description: e.description,
      recurrenceGroupId: e.recurrenceGroupId,
    })),
    classSeries: Array.from(uniqueClasses.values()).slice(0, 30),
  });
}

async function createEvent(args: Record<string, unknown>, ctx: ToolContext): Promise<string> {
  const orgId = args.organizationId as number;
  const canWrite = await storage.canWriteOrg(orgId, ctx.userId);
  if (!canWrite) {
    return JSON.stringify({ error: "You don't have permission to create events for this organization. Only admins and coaches can do this." });
  }

  const org = await storage.getOrganization(orgId);
  if (!org) return JSON.stringify({ error: "Organization not found." });

  const recurrence = (args.recurrence as string) || "none";
  const recurrenceCount = (args.recurrenceCount as number) || 24;

  if (recurrence === "weekly") {
    const recurrenceGroupId = randomUUID();
    const startTime = new Date(args.startTime as string);
    const endTime = new Date(args.endTime as string);
    const duration = endTime.getTime() - startTime.getTime();
    const created = [];

    for (let i = 0; i < recurrenceCount; i++) {
      const eventStart = new Date(startTime.getTime() + i * 7 * 24 * 60 * 60 * 1000);
      const eventEnd = new Date(eventStart.getTime() + duration);
      const event = await storage.createEvent({
        organizationId: orgId,
        teamId: null,
        title: args.title as string,
        eventType: args.eventType as string,
        startTime: eventStart,
        endTime: eventEnd,
        description: (args.description as string) || null,
        location: (args.location as string) || null,
        maxCapacity: (args.maxCapacity as number) || null,
        recurrenceGroupId,
        createdBy: ctx.userId,
      });
      created.push(event);
    }

    return JSON.stringify({
      success: true,
      message: `Created ${created.length} recurring weekly events for "${args.title}" starting ${startTime.toLocaleDateString()}.`,
      eventCount: created.length,
      firstEventId: created[0]?.id,
      recurrenceGroupId,
    });
  } else {
    const event = await storage.createEvent({
      organizationId: orgId,
      teamId: null,
      title: args.title as string,
      eventType: args.eventType as string,
      startTime: new Date(args.startTime as string),
      endTime: new Date(args.endTime as string),
      description: (args.description as string) || null,
      location: (args.location as string) || null,
      maxCapacity: (args.maxCapacity as number) || null,
      recurrenceGroupId: null,
      createdBy: ctx.userId,
    });

    return JSON.stringify({
      success: true,
      message: `Created event "${event.title}" on ${new Date(event.startTime).toLocaleDateString()}.`,
      eventId: event.id,
    });
  }
}

async function createTeam(args: Record<string, unknown>, ctx: ToolContext): Promise<string> {
  const orgId = args.organizationId as number;
  const canWrite = await storage.canWriteOrg(orgId, ctx.userId);
  if (!canWrite) {
    return JSON.stringify({ error: "You don't have permission to create teams for this organization. Only admins and coaches can do this." });
  }

  const org = await storage.getOrganization(orgId);
  if (!org) return JSON.stringify({ error: "Organization not found." });

  const team = await storage.createTeam({
    organizationId: orgId,
    name: args.name as string,
    sport: args.sport as string,
    ageGroup: (args.ageGroup as string) || null,
    season: (args.season as string) || null,
  });

  return JSON.stringify({
    success: true,
    message: `Created team "${team.name}" in ${org.name}.`,
    teamId: team.id,
  });
}

async function updateOrganization(args: Record<string, unknown>, ctx: ToolContext): Promise<string> {
  const orgId = args.organizationId as number;
  const canWrite = await storage.canWriteOrg(orgId, ctx.userId);
  if (!canWrite) {
    return JSON.stringify({ error: "You don't have permission to update this organization. Only admins can do this." });
  }

  const updates: Record<string, unknown> = {};
  if (args.name) updates.name = args.name;
  if (args.description !== undefined) updates.description = args.description;
  if (args.orgType) updates.orgType = args.orgType;

  if (Object.keys(updates).length === 0) {
    return JSON.stringify({ error: "No updates provided." });
  }

  const org = await storage.updateOrganization(orgId, updates as any);
  if (!org) return JSON.stringify({ error: "Organization not found." });

  return JSON.stringify({
    success: true,
    message: `Updated organization "${org.name}" successfully.`,
    organization: { id: org.id, name: org.name, description: org.description, orgType: org.orgType },
  });
}

async function deleteRecurringEvents(recurrenceGroupId: string, orgId: number, ctx: ToolContext): Promise<string> {
  const canWrite = await storage.canWriteOrg(orgId, ctx.userId);
  if (!canWrite) {
    return JSON.stringify({ error: "You don't have permission to delete events for this organization." });
  }

  const matchingEvents = await db
    .select({ id: events.id, title: events.title })
    .from(events)
    .where(and(eq(events.recurrenceGroupId, recurrenceGroupId), eq(events.organizationId, orgId)));

  if (matchingEvents.length === 0) {
    return JSON.stringify({ error: "No events found with that recurrence group ID in this organization." });
  }

  const title = matchingEvents[0].title;
  await db.delete(events).where(and(eq(events.recurrenceGroupId, recurrenceGroupId), eq(events.organizationId, orgId)));

  return JSON.stringify({
    success: true,
    message: `Deleted all ${matchingEvents.length} recurring "${title}" events.`,
    deletedCount: matchingEvents.length,
  });
}

async function deleteEvent(eventId: number, ctx: ToolContext): Promise<string> {
  const event = await storage.getEvent(eventId);
  if (!event) return JSON.stringify({ error: "Event not found." });

  const orgId = event.organizationId || (event.teamId ? (await storage.getTeam(event.teamId))?.organizationId : null);
  if (!orgId) return JSON.stringify({ error: "Cannot determine organization for this event." });

  const canWrite = await storage.canWriteOrg(orgId, ctx.userId);
  if (!canWrite) {
    return JSON.stringify({ error: "You don't have permission to delete events for this organization." });
  }

  await storage.deleteEvent(eventId);
  return JSON.stringify({
    success: true,
    message: `Deleted event "${event.title}" scheduled for ${new Date(event.startTime).toLocaleDateString()}.`,
  });
}
