import { db } from "./db";
import bcrypt from "bcrypt";
import { 
  users, 
  organizations, 
  teams, 
  teamMembers, 
  organizationMembers,
  events,
  type TeamRole,
  type OrgRole,
  type EventType,
} from "@shared/schema";
import { eq } from "drizzle-orm";

async function getOrCreateUser(userData: { username: string; password: string; email: string; firstName: string; lastName: string; phone?: string; isSuperAdmin?: boolean; dateOfBirth?: Date }) {
  const [existing] = await db.select().from(users).where(eq(users.username, userData.username));
  if (existing) return existing;
  const hashedPassword = await bcrypt.hash(userData.password, 10);
  const [created] = await db.insert(users).values({ ...userData, password: hashedPassword }).returning();
  return created;
}

export async function seedDatabase() {
  if (process.env.NODE_ENV === "production") {
    console.log("Skipping seed in production");
    return;
  }
  try {
    const existingUsers = await db.select().from(users);
    const hasDemoUser = existingUsers.some(u => u.username === "johndoe");
    if (hasDemoUser) {
      console.log("Database already seeded, skipping...");
      return;
    }

    console.log("Seeding database...");

    const demoUser = await getOrCreateUser({
      username: "johndoe",
      password: "demo123",
      email: "john.doe@example.com",
      firstName: "John",
      lastName: "Doe",
      phone: "555-123-4567",
      isSuperAdmin: true,
      dateOfBirth: new Date("1985-03-15"),
    });

    const coach1 = await getOrCreateUser({
      username: "sarahcoach",
      password: "demo123",
      email: "sarah.wilson@example.com",
      firstName: "Sarah",
      lastName: "Wilson",
      phone: "555-234-5678",
      dateOfBirth: new Date("1990-07-22"),
    });

    const parent1 = await getOrCreateUser({
      username: "mikeparent",
      password: "demo123",
      email: "mike.johnson@example.com",
      firstName: "Mike",
      lastName: "Johnson",
      phone: "555-345-6789",
      dateOfBirth: new Date("1982-11-05"),
    });

    const player1 = await getOrCreateUser({
      username: "emmaplayer",
      password: "demo123",
      email: "emma.smith@example.com",
      firstName: "Emma",
      lastName: "Smith",
      dateOfBirth: new Date("2006-01-20"),
    });

    const player2 = await getOrCreateUser({
      username: "liamplayer",
      password: "demo123",
      email: "liam.brown@example.com",
      firstName: "Liam",
      lastName: "Brown",
      dateOfBirth: new Date("2007-05-12"),
    });

    const player3 = await getOrCreateUser({
      username: "oliviaplayer",
      password: "demo123",
      email: "olivia.davis@example.com",
      firstName: "Olivia",
      lastName: "Davis",
      dateOfBirth: new Date("2008-09-30"),
    });

    const [org1] = await db.insert(organizations).values({
      name: "City Youth Sports League",
      description: "A community organization dedicated to youth sports development and healthy competition.",
    }).returning();

    const [org2] = await db.insert(organizations).values({
      name: "Riverside Athletic Club",
      description: "Premier athletic club offering diverse sports programs for all ages.",
    }).returning();

    const [team1] = await db.insert(teams).values({
      organizationId: org1.id,
      name: "Thunder Hawks",
      sport: "Soccer",
      ageGroup: "U12",
      season: "Spring 2024",
    }).returning();

    const [team2] = await db.insert(teams).values({
      organizationId: org1.id,
      name: "Lightning Bolts",
      sport: "Basketball",
      ageGroup: "U14",
      season: "Winter 2024",
    }).returning();

    const [team3] = await db.insert(teams).values({
      organizationId: org2.id,
      name: "River Sharks",
      sport: "Swimming",
      ageGroup: "U10",
      season: "Summer 2024",
    }).returning();

    await db.insert(organizationMembers).values([
      { organizationId: org1.id, userId: demoUser.id, role: "admin" as OrgRole },
      { organizationId: org1.id, userId: coach1.id, role: "head_coach" as OrgRole },
      { organizationId: org1.id, userId: parent1.id, role: "member" as OrgRole },
      { organizationId: org2.id, userId: demoUser.id, role: "member" as OrgRole },
    ]);

    await db.insert(teamMembers).values([
      { teamId: team1.id, userId: coach1.id, role: "coach" as TeamRole },
      { teamId: team1.id, userId: demoUser.id, role: "team_manager" as TeamRole },
      { teamId: team1.id, userId: parent1.id, role: "parent" as TeamRole },
      { teamId: team1.id, userId: player1.id, role: "player" as TeamRole, jerseyNumber: "10", position: "Forward" },
      { teamId: team1.id, userId: player2.id, role: "player" as TeamRole, jerseyNumber: "7", position: "Midfielder" },
      { teamId: team2.id, userId: coach1.id, role: "coach" as TeamRole },
      { teamId: team2.id, userId: player3.id, role: "player" as TeamRole, jerseyNumber: "23", position: "Guard" },
      { teamId: team3.id, userId: demoUser.id, role: "team_manager" as TeamRole },
    ]);

    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    await db.insert(events).values([
      {
        teamId: team1.id,
        title: "Weekly Practice",
        description: "Regular team practice session. Please arrive 15 minutes early for warmup.",
        eventType: "practice" as EventType,
        location: "City Sports Complex - Field 3",
        startTime: new Date(tomorrow.setHours(16, 0, 0, 0)),
        endTime: new Date(tomorrow.setHours(17, 30, 0, 0)),
        createdBy: demoUser.id,
      },
      {
        teamId: team1.id,
        title: "Game vs. Eagles FC",
        description: "League match against Eagles FC. Home game.",
        eventType: "game" as EventType,
        location: "City Sports Complex - Main Field",
        startTime: new Date(nextWeek.setHours(10, 0, 0, 0)),
        endTime: new Date(nextWeek.setHours(11, 30, 0, 0)),
        opponent: "Eagles FC",
        createdBy: demoUser.id,
      },
      {
        teamId: team1.id,
        title: "Spring Cup Tournament",
        description: "Annual spring tournament with 16 participating teams.",
        eventType: "tournament" as EventType,
        location: "Regional Sports Center",
        startTime: new Date(nextMonth.setHours(8, 0, 0, 0)),
        endTime: new Date(nextMonth.setHours(18, 0, 0, 0)),
        createdBy: demoUser.id,
      },
      {
        teamId: team2.id,
        title: "Basketball Practice",
        description: "Skills development and scrimmage.",
        eventType: "practice" as EventType,
        location: "Community Center Gym",
        startTime: new Date(tomorrow.setHours(18, 0, 0, 0)),
        endTime: new Date(tomorrow.setHours(19, 30, 0, 0)),
        createdBy: demoUser.id,
      },
      {
        teamId: team2.id,
        title: "Game vs. Mountain Lions",
        description: "Away game against Mountain Lions.",
        eventType: "game" as EventType,
        location: "Mountain View High School",
        startTime: new Date(nextWeek.setHours(14, 0, 0, 0)),
        endTime: new Date(nextWeek.setHours(15, 30, 0, 0)),
        opponent: "Mountain Lions",
        createdBy: demoUser.id,
      },
    ]);

    console.log("Database seeded successfully!");
  } catch (error) {
    console.error("Error seeding database:", error);
  }
}
