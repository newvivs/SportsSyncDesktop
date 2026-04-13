import { sql } from "drizzle-orm";
import { pgTable, text, varchar, serial, integer, timestamp, boolean, numeric, real, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Users table - base user information
export const SUBSCRIPTION_TIERS = ["starter", "pro", "enterprise"] as const;
export type SubscriptionTier = (typeof SUBSCRIPTION_TIERS)[number];

export const PLAN_LIMITS: Record<string, { maxTeams: number; maxOrganizations: number }> = {
  starter: { maxTeams: 2, maxOrganizations: 1 },
  pro: { maxTeams: Infinity, maxOrganizations: Infinity },
  enterprise: { maxTeams: Infinity, maxOrganizations: Infinity },
};

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  email: text("email").notNull().unique(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  phone: text("phone"),
  avatarUrl: text("avatar_url"),
  dateOfBirth: timestamp("date_of_birth"),
  isSuperAdmin: boolean("is_super_admin").default(false).notNull(),
  stripeCustomerId: text("stripe_customer_id"),
  subscriptionTier: text("subscription_tier"),
  stripeSubscriptionId: text("stripe_subscription_id"),
});

export const insertUserSchema = createInsertSchema(users).omit({ id: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

// Organizations table
export const ORG_TYPES = [
  "Youth Sports League",
  "Adult Recreational League",
  "School/University Athletics",
  "Travel/Club Team",
  "Community Sports Program",
  "Gym/Workout",
  "Professional Organization",
  "Other",
] as const;
export type OrgType = (typeof ORG_TYPES)[number];

export const organizations = pgTable("organizations", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  logoUrl: text("logo_url"),
  orgType: text("org_type"),
  fees: text("fees"),
  cancellationDeadline: integer("cancellation_deadline"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertOrganizationSchema = createInsertSchema(organizations).omit({ id: true, createdAt: true });
export type InsertOrganization = z.infer<typeof insertOrganizationSchema>;
export type Organization = typeof organizations.$inferSelect;

// Fee Options table - multiple fee tiers per organization
export type FeeFrequency = "weekly" | "monthly" | "yearly";

export const feeOptions = pgTable("fee_options", {
  id: serial("id").primaryKey(),
  organizationId: integer("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name"),
  amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
  frequency: text("frequency").notNull().$type<FeeFrequency>(),
  attendance: integer("attendance").default(0).notNull(),
  stripePriceId: text("stripe_price_id"),
  stripeProductId: text("stripe_product_id"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertFeeOptionSchema = createInsertSchema(feeOptions).omit({ id: true, createdAt: true });
export type InsertFeeOption = z.infer<typeof insertFeeOptionSchema>;
export type FeeOption = typeof feeOptions.$inferSelect;

// Teams table
export const teams = pgTable("teams", {
  id: serial("id").primaryKey(),
  organizationId: integer("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sport: text("sport").notNull(),
  ageGroup: text("age_group"),
  season: text("season"),
  logoUrl: text("logo_url"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertTeamSchema = createInsertSchema(teams).omit({ id: true, createdAt: true });
export type InsertTeam = z.infer<typeof insertTeamSchema>;
export type Team = typeof teams.$inferSelect;

// Organization Roles - admin and head_coach have full read/write, member has read-only
export type OrgRole = "admin" | "head_coach" | "member";
export const ORG_WRITE_ROLES: OrgRole[] = ["admin", "head_coach"];
export const ORG_READ_ROLES: OrgRole[] = ["admin", "head_coach", "member"];

// Organization Members table - connects users to organizations with roles
export const organizationMembers = pgTable("organization_members", {
  id: serial("id").primaryKey(),
  organizationId: integer("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull().$type<OrgRole>(),
  billingDate: integer("billing_date"),
  joinedAt: timestamp("joined_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertOrgMemberSchema = createInsertSchema(organizationMembers).omit({ id: true, joinedAt: true });
export type InsertOrgMember = z.infer<typeof insertOrgMemberSchema>;
export type OrgMember = typeof organizationMembers.$inferSelect;

// Team Roles - coach, assistant_coach, team_manager have read/write; player, parent have read-only
export type TeamRole = "player" | "parent" | "team_manager" | "coach" | "assistant_coach";
export const TEAM_WRITE_ROLES: TeamRole[] = ["team_manager", "coach", "assistant_coach"];
export const TEAM_READ_ROLES: TeamRole[] = ["player", "parent", "team_manager", "coach", "assistant_coach"];

// Team Members table - connects users to teams with roles
export const teamMembers = pgTable("team_members", {
  id: serial("id").primaryKey(),
  teamId: integer("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull().$type<TeamRole>(),
  jerseyNumber: text("jersey_number"),
  position: text("position"),
  playerFirstName: text("player_first_name"),
  playerLastName: text("player_last_name"),
  playerDateOfBirth: text("player_date_of_birth"),
  playerHeight: text("player_height"),
  address: text("address"),
  joinedAt: timestamp("joined_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertTeamMemberSchema = createInsertSchema(teamMembers).omit({ id: true, joinedAt: true });
export type InsertTeamMember = z.infer<typeof insertTeamMemberSchema>;
export type TeamMember = typeof teamMembers.$inferSelect;

// Team Member Fees - associates fee options with team members
export type PaymentStatus = "unpaid" | "paid" | "failed";

export const teamMemberFees = pgTable("team_member_fees", {
  id: serial("id").primaryKey(),
  teamMemberId: integer("team_member_id").notNull().references(() => teamMembers.id, { onDelete: "cascade" }),
  feeOptionId: integer("fee_option_id").notNull().references(() => feeOptions.id, { onDelete: "cascade" }),
  paymentStatus: text("payment_status").default("unpaid").notNull().$type<PaymentStatus>(),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  stripeCheckoutSessionId: text("stripe_checkout_session_id"),
  paidAt: timestamp("paid_at"),
  assignedAt: timestamp("assigned_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertTeamMemberFeeSchema = createInsertSchema(teamMemberFees).omit({ id: true, assignedAt: true });
export type InsertTeamMemberFee = z.infer<typeof insertTeamMemberFeeSchema>;
export type TeamMemberFee = typeof teamMemberFees.$inferSelect;

export const orgMemberFees = pgTable("org_member_fees", {
  id: serial("id").primaryKey(),
  orgMemberId: integer("org_member_id").notNull().references(() => organizationMembers.id, { onDelete: "cascade" }),
  feeOptionId: integer("fee_option_id").notNull().references(() => feeOptions.id, { onDelete: "cascade" }),
  paymentStatus: text("payment_status").default("unpaid").notNull().$type<PaymentStatus>(),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  stripeCheckoutSessionId: text("stripe_checkout_session_id"),
  paidAt: timestamp("paid_at"),
  assignedAt: timestamp("assigned_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertOrgMemberFeeSchema = createInsertSchema(orgMemberFees).omit({ id: true, assignedAt: true });
export type InsertOrgMemberFee = z.infer<typeof insertOrgMemberFeeSchema>;
export type OrgMemberFee = typeof orgMemberFees.$inferSelect;

// Waivers table - organization-level waiver documents
export const waivers = pgTable("waivers", {
  id: serial("id").primaryKey(),
  organizationId: integer("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  content: text("content").notNull(),
  fileUrl: text("file_url"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertWaiverSchema = createInsertSchema(waivers).omit({ id: true, createdAt: true });
export type InsertWaiver = z.infer<typeof insertWaiverSchema>;
export type Waiver = typeof waivers.$inferSelect;

// Waiver Fields table - marks areas on documents for signatures/initials
export const waiverFields = pgTable("waiver_fields", {
  id: serial("id").primaryKey(),
  waiverId: integer("waiver_id").notNull().references(() => waivers.id, { onDelete: "cascade" }),
  fieldType: text("field_type").notNull().$type<"signature" | "initial">(),
  pageNumber: integer("page_number").notNull().default(1),
  xPercent: real("x_percent").notNull(),
  yPercent: real("y_percent").notNull(),
  widthPercent: real("width_percent").notNull(),
  heightPercent: real("height_percent").notNull(),
  label: text("label"),
  required: boolean("required").notNull().default(true),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertWaiverFieldSchema = createInsertSchema(waiverFields).omit({ id: true, createdAt: true });
export type InsertWaiverField = z.infer<typeof insertWaiverFieldSchema>;
export type WaiverField = typeof waiverFields.$inferSelect;

// Waiver Signatures table - tracks which members have signed which waivers
export const waiverSignatures = pgTable("waiver_signatures", {
  id: serial("id").primaryKey(),
  waiverId: integer("waiver_id").notNull().references(() => waivers.id, { onDelete: "cascade" }),
  teamMemberId: integer("team_member_id").references(() => teamMembers.id, { onDelete: "cascade" }),
  orgMemberId: integer("org_member_id").references(() => organizationMembers.id, { onDelete: "cascade" }),
  signedName: text("signed_name").notNull(),
  signedAt: timestamp("signed_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertWaiverSignatureSchema = createInsertSchema(waiverSignatures).omit({ id: true, signedAt: true });
export type InsertWaiverSignature = z.infer<typeof insertWaiverSignatureSchema>;
export type WaiverSignature = typeof waiverSignatures.$inferSelect;

// Tournaments table
export type TournamentStatus = "upcoming" | "in_progress" | "completed";
export type TournamentFormat = "single_elimination" | "double_elimination" | "round_robin" | "pool_play" | "custom";

export const tournaments = pgTable("tournaments", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  sport: text("sport"),
  location: text("location"),
  startDate: timestamp("start_date").notNull(),
  endDate: timestamp("end_date").notNull(),
  notes: text("notes"),
  description: text("description"),
  entryFee: text("entry_fee"),
  ageGroups: text("age_groups"),
  maxTeams: integer("max_teams"),
  registrationDeadline: timestamp("registration_deadline"),
  imageUrl: text("image_url"),
  divisions: text("divisions"),
  status: text("status").default("upcoming").$type<TournamentStatus>(),
  format: text("format").default("single_elimination").$type<TournamentFormat>(),
  isPublic: boolean("is_public").default(true),
  externalUrl: text("external_url"),
  createdBy: varchar("created_by").references(() => users.id),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertTournamentSchema = createInsertSchema(tournaments).omit({ id: true, createdAt: true });
export type InsertTournament = z.infer<typeof insertTournamentSchema>;
export type Tournament = typeof tournaments.$inferSelect;

// Tournament Teams - links teams to tournaments
export const tournamentTeams = pgTable("tournament_teams", {
  id: serial("id").primaryKey(),
  tournamentId: integer("tournament_id").notNull().references(() => tournaments.id, { onDelete: "cascade" }),
  teamId: integer("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  seed: integer("seed"),
  addedAt: timestamp("added_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertTournamentTeamSchema = createInsertSchema(tournamentTeams).omit({ id: true, addedAt: true });
export type InsertTournamentTeam = z.infer<typeof insertTournamentTeamSchema>;
export type TournamentTeam = typeof tournamentTeams.$inferSelect;

// Events table
export type EventType = "practice" | "class" | "game" | "tournament" | "meeting" | "other";
export type RecurrenceFrequency = "none" | "daily" | "weekly" | "biweekly" | "monthly";

export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  teamId: integer("team_id").references(() => teams.id, { onDelete: "cascade" }),
  organizationId: integer("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  eventType: text("event_type").notNull().$type<EventType>(),
  location: text("location"),
  startTime: timestamp("start_time").notNull(),
  endTime: timestamp("end_time").notNull(),
  opponent: text("opponent"),
  homeScore: integer("home_score"),
  awayScore: integer("away_score"),
  notes: text("notes"),
  maxCapacity: integer("max_capacity"),
  recurrenceGroupId: text("recurrence_group_id"),
  tournamentId: integer("tournament_id").references(() => tournaments.id, { onDelete: "set null" }),
  createdBy: varchar("created_by").references(() => users.id),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertEventSchema = createInsertSchema(events).omit({ id: true, createdAt: true });
export type InsertEvent = z.infer<typeof insertEventSchema>;
export type Event = typeof events.$inferSelect;

// Event Notifications table - tracks sent notifications to avoid duplicates
export type NotificationType = "event_created" | "event_reminder";

export const eventNotifications = pgTable("event_notifications", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  type: text("type").notNull().$type<NotificationType>(),
  sentAt: timestamp("sent_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertEventNotificationSchema = createInsertSchema(eventNotifications).omit({ id: true, sentAt: true });
export type InsertEventNotification = z.infer<typeof insertEventNotificationSchema>;
export type EventNotification = typeof eventNotifications.$inferSelect;

// RSVP table
export type RsvpStatus = "going" | "not_going" | "maybe";

export const rsvps = pgTable("rsvps", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status").notNull().$type<RsvpStatus>(),
  notes: text("notes"),
  lateCancellation: boolean("late_cancellation").default(false).notNull(),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertRsvpSchema = createInsertSchema(rsvps).omit({ id: true, updatedAt: true });
export type InsertRsvp = z.infer<typeof insertRsvpSchema>;
export type Rsvp = typeof rsvps.$inferSelect;

// Messages table - team chat
export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  teamId: integer("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertMessageSchema = createInsertSchema(messages).omit({ id: true, createdAt: true });
export type InsertMessage = z.infer<typeof insertMessageSchema>;
export type Message = typeof messages.$inferSelect;

// AI Chat Conversations table
export const aiConversations = pgTable("ai_conversations", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertAiConversationSchema = createInsertSchema(aiConversations).omit({ id: true, createdAt: true });
export type InsertAiConversation = z.infer<typeof insertAiConversationSchema>;
export type AiConversation = typeof aiConversations.$inferSelect;

// AI Chat Messages table
export const aiMessages = pgTable("ai_messages", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id").notNull().references(() => aiConversations.id, { onDelete: "cascade" }),
  role: text("role").notNull().$type<"user" | "assistant">(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertAiMessageSchema = createInsertSchema(aiMessages).omit({ id: true, createdAt: true });
export type InsertAiMessage = z.infer<typeof insertAiMessageSchema>;
export type AiMessage = typeof aiMessages.$inferSelect;

export type InvitationStatus = "pending" | "accepted" | "expired" | "cancelled";

export const invitations = pgTable("invitations", {
  id: serial("id").primaryKey(),
  token: text("token").notNull().unique(),
  email: text("email").notNull(),
  teamId: integer("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  role: text("role").notNull().$type<TeamRole>(),
  jerseyNumber: text("jersey_number"),
  position: text("position"),
  status: text("status").notNull().$type<InvitationStatus>().default("pending"),
  invitedBy: varchar("invited_by").notNull().references(() => users.id),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertInvitationSchema = createInsertSchema(invitations).omit({ id: true, createdAt: true });
export type InsertInvitation = z.infer<typeof insertInvitationSchema>;
export type Invitation = typeof invitations.$inferSelect;

// Direct Messages table - 1:1 messaging between team members
export const directMessages = pgTable("direct_messages", {
  id: serial("id").primaryKey(),
  teamId: integer("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  senderId: varchar("sender_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  receiverId: varchar("receiver_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertDirectMessageSchema = createInsertSchema(directMessages).omit({ id: true, createdAt: true, readAt: true });
export type InsertDirectMessage = z.infer<typeof insertDirectMessageSchema>;
export type DirectMessage = typeof directMessages.$inferSelect;

export const workouts = pgTable("workouts", {
  id: serial("id").primaryKey(),
  organizationId: integer("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  exercises: text("exercises"),
  workoutDate: timestamp("workout_date").notNull(),
  createdBy: varchar("created_by").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertWorkoutSchema = createInsertSchema(workouts).omit({ id: true, createdAt: true });
export type InsertWorkout = z.infer<typeof insertWorkoutSchema>;
export type Workout = typeof workouts.$inferSelect;

export const RESULT_TYPES = ["weight", "time", "rounds_reps", "reps", "distance", "calories", "general"] as const;
export type ResultType = (typeof RESULT_TYPES)[number];

export const workoutResults = pgTable("workout_results", {
  id: serial("id").primaryKey(),
  workoutId: integer("workout_id").notNull().references(() => workouts.id, { onDelete: "cascade" }),
  organizationId: integer("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  exerciseName: text("exercise_name").notNull(),
  resultType: text("result_type").notNull().default("weight"),
  weight: real("weight"),
  reps: integer("reps"),
  sets: integer("sets"),
  timeSeconds: integer("time_seconds"),
  rounds: integer("rounds"),
  distance: real("distance"),
  calories: real("calories"),
  notes: text("notes"),
  rx: boolean("rx").default(false),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertWorkoutResultSchema = createInsertSchema(workoutResults).omit({ id: true, createdAt: true });
export type InsertWorkoutResult = z.infer<typeof insertWorkoutResultSchema>;
export type WorkoutResult = typeof workoutResults.$inferSelect;

// Tournament Bracket Games - structured bracket/round robin games
export const bracketGames = pgTable("bracket_games", {
  id: serial("id").primaryKey(),
  tournamentId: integer("tournament_id").notNull().references(() => tournaments.id, { onDelete: "cascade" }),
  round: integer("round").notNull(),
  position: integer("position").notNull(),
  homeTeamId: integer("home_team_id").references(() => teams.id, { onDelete: "set null" }),
  awayTeamId: integer("away_team_id").references(() => teams.id, { onDelete: "set null" }),
  homeScore: integer("home_score"),
  awayScore: integer("away_score"),
  winnerId: integer("winner_id").references(() => teams.id, { onDelete: "set null" }),
  status: text("status").default("scheduled").$type<"scheduled" | "in_progress" | "completed">(),
  scheduledTime: timestamp("scheduled_time"),
  location: text("location"),
  courtField: text("court_field"),
  nextGameId: integer("next_game_id"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertBracketGameSchema = createInsertSchema(bracketGames).omit({ id: true, createdAt: true });
export type InsertBracketGame = z.infer<typeof insertBracketGameSchema>;
export type BracketGame = typeof bracketGames.$inferSelect;

// Player Stats - flexible per-game stats for players
export const playerStats = pgTable("player_stats", {
  id: serial("id").primaryKey(),
  playerId: varchar("player_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tournamentId: integer("tournament_id").notNull().references(() => tournaments.id, { onDelete: "cascade" }),
  bracketGameId: integer("bracket_game_id").references(() => bracketGames.id, { onDelete: "set null" }),
  teamId: integer("team_id").references(() => teams.id, { onDelete: "set null" }),
  points: integer("points"),
  rebounds: integer("rebounds"),
  assists: integer("assists"),
  steals: integer("steals"),
  blocks: integer("blocks"),
  turnovers: integer("turnovers"),
  fouls: integer("fouls"),
  minutesPlayed: integer("minutes_played"),
  goals: integer("goals"),
  saves: integer("saves"),
  shots: integer("shots"),
  yellowCards: integer("yellow_cards"),
  redCards: integer("red_cards"),
  hits: integer("hits"),
  runs: integer("runs"),
  rbis: integer("rbis"),
  strikeouts: integer("strikeouts"),
  timeResult: text("time_result"),
  customStats: jsonb("custom_stats"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertPlayerStatSchema = createInsertSchema(playerStats).omit({ id: true, createdAt: true });
export type InsertPlayerStat = z.infer<typeof insertPlayerStatSchema>;
export type PlayerStat = typeof playerStats.$inferSelect;
