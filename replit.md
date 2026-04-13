# SportSync - Sports Team Management Platform

## Overview

SportSync is a comprehensive sports management web application that helps organizations manage teams, players, parents, coaches, and admins. The platform provides event scheduling, team messaging, RSVP tracking, tournament management, fee management, waivers, and an AI-powered assistant. It follows a monorepo structure with a React frontend and Express backend sharing TypeScript types and database schemas.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Tech Stack
- **Frontend**: React 18 with TypeScript, Wouter for routing, TanStack Query for server state/data fetching, Shadcn/ui (new-york style) with Radix primitives, Tailwind CSS with CSS variables for theming (light/dark mode), **Progressive Web App (PWA)** for iPhone/mobile install
- **Backend**: Express.js with TypeScript, running on Node.js
- **Database**: PostgreSQL with Drizzle ORM
- **Authentication**: Session-based auth using `express-session` with `connect-pg-simple` for session storage in PostgreSQL. Passwords hashed with bcrypt.
- **AI**: OpenAI integration via Replit AI Integrations (uses `AI_INTEGRATIONS_OPENAI_API_KEY` and `AI_INTEGRATIONS_OPENAI_BASE_URL` environment variables — no manual API key needed on Replit)
- **Build**: Vite for frontend bundling, esbuild for server bundling, tsx for development
- **Native Mobile**: Capacitor for iOS/Android WebView wrapper (requires Xcode on Mac for iOS builds)

### Directory Structure
```
├── client/                 # React frontend (Vite root)
│   ├── src/
│   │   ├── components/     # Reusable UI components
│   │   │   └── ui/         # Shadcn/ui component library
│   │   ├── pages/          # Route pages (dashboard, teams, calendar, etc.)
│   │   ├── hooks/          # Custom hooks (use-auth, use-permissions, use-toast, use-mobile)
│   │   ├── lib/            # Utilities (queryClient, utils)
│   │   └── App.tsx         # Main app with routing and layout
│   └── replit_integrations/ # Client-side AI integration utilities (audio/voice)
├── server/                 # Express backend
│   ├── index.ts            # Server entry point, session setup, middleware
│   ├── routes.ts           # All API endpoints
│   ├── ai-tools.ts         # AI assistant tool definitions and permission-checked handlers
│   ├── storage.ts          # Data access layer (all DB queries)
│   ├── db.ts               # Drizzle database connection
│   ├── seed.ts             # Demo data seeding (dev only)
│   ├── migrate.ts          # Manual migration helpers for additional tables
│   ├── static.ts           # Production static file serving
│   ├── vite.ts             # Dev mode Vite middleware
│   └── replit_integrations/ # Server-side AI integrations (chat, audio, image, batch)
├── shared/                 # Shared between client and server
│   ├── schema.ts           # Drizzle schema definitions + Zod validation + TypeScript types
│   └── models/chat.ts      # Chat conversation/message models
├── migrations/             # Drizzle migration files
└── script/build.ts         # Production build script
```

### Key Design Patterns

**Data Access Layer**: All database operations go through `server/storage.ts`, which exports a `storage` object with methods for each entity (users, organizations, teams, events, etc.). Routes call storage methods rather than querying the database directly.

**Shared Schema**: `shared/schema.ts` defines all Drizzle table schemas, Zod insert schemas (via `drizzle-zod`), and TypeScript types. Both client and server import from this file, ensuring type safety across the stack.

**Authentication & Authorization**: Session-based auth with userId stored in session. The `use-auth` hook on the client handles login/register/logout. A permissions system (`use-permissions` hook, `/api/user/permissions` endpoint) provides role-based access control at both organization and team levels. Users can have roles like admin, coach, player, parent at org and team levels. There's also a `isSuperAdmin` flag for global admin access.

**Role System**: 
- Organization roles: admin, head_coach, member (OrgRole type)
- Team roles: coach, assistant_coach, player, parent, team_manager (TeamRole type)
- Super admin: global access flag on user

**Member Management Cards**: Both organization detail and team detail pages use collapsible member cards (`OrgMemberManageCard` / `TeamMemberManageCard`) with expandable sections for: assigned fees, waiver tracking/signing, login credential management (view/edit username/password, send login email), role changes via dropdown, and member removal. Team member cards use endpoints at `/api/teams/:teamId/members/:memberId/(credentials|send-login-info|role)`.

**Subscription Plans**: Users must select a plan after registration before accessing the dashboard. Three tiers: Starter (free, 1 org, 2 teams), Pro ($29/month, unlimited), Enterprise (contact sales, unlimited). The `subscriptionTier` field on the users table tracks the selected plan. The `/select-plan` page shows the plan picker; `AppLayout` redirects users without a plan to this page. Pro subscriptions use Stripe Checkout in subscription mode. Plan limits are enforced server-side on `POST /api/organizations` and `POST /api/teams`; the API returns `{ error: "plan_limit", ... }` when limits are exceeded. The frontend catches this and shows an upgrade dialog (`UpgradePlanDialog` component) guiding users to upgrade. Limits defined in `PLAN_LIMITS` in `shared/schema.ts`. Routes: `POST /api/subscription/select-plan`, `GET /api/subscription/success`, `GET /api/subscription/usage`.

**Account Settings**: The `/account` page (`client/src/pages/account.tsx`) provides three sections: Profile Information (first name, last name, email, phone, username), Change Password (requires current password), and Subscription Plan management (view current plan, upgrade). The sidebar footer shows an "Upgrade to Pro" banner for Starter plan users, and the user's avatar/name links to the account page. A gear icon also provides quick access. The `PATCH /api/user/me` endpoint supports updating profile fields (firstName, lastName, email, phone, dateOfBirth) in addition to username and password.

**Frontend Routing**: Uses Wouter (lightweight router). Authenticated routes render inside a sidebar layout (`AppSidebar`). Unauthenticated routes (home, login, register, invite-signup) render standalone. The `/select-plan` page is a special authenticated route without the sidebar, shown to users who haven't chosen a plan yet.

**API Communication**: TanStack Query with a custom `queryClient` that uses the query key as the fetch URL. `apiRequest` helper handles JSON requests with credentials. 401 handling is configurable (return null for auth checks, throw for regular requests).

**Theme System**: Custom `ThemeProvider` with localStorage persistence. Light/dark mode using Tailwind's `class` strategy with CSS custom properties for all colors.

**AI Tool Calling**: The AI assistant (`/api/ai/chat`) uses OpenAI function calling to perform actions on behalf of authenticated users. Tools defined in `server/ai-tools.ts` include: list_user_organizations, get_organization_details, list_organization_events, create_event (with weekly recurrence), create_team, update_organization, delete_event. All write operations enforce `canWriteOrg` permission checks via the storage layer. The endpoint uses SSE with events: `content` (text), `toolCall` (in-progress), `actionResult` (success), `toolError` (permission denied), `done`. Max 5 tool-calling rounds per request. Frontend sends conversation history for multi-turn context.

### Database Schema (Core Entities)
- **users** - User accounts with UUID primary keys, auth credentials, profile info, subscriptionTier (starter/pro/enterprise), stripeSubscriptionId
- **organizations** - Sports clubs/leagues with type classification and fee info
- **organization_members** - Join table linking users to organizations with roles
- **teams** - Teams belonging to organizations, with sport/age group/season
- **team_members** - Join table linking users to teams with roles (coach, player, parent)
- **events** - Practices, games, tournaments with scheduling, location, recurrence. Events can belong to either a team (teamId) or organization (organizationId) but not both — teamId is nullable for org-level events
- **rsvps** - Event attendance tracking
- **messages** - Team-scoped group messages
- **direct_messages** - One-to-one messaging within team context
- **tournaments** - Tournament management with teams and games
- **tournament_teams** - Join table for tournament registrations
- **ai_conversations / ai_messages** - AI assistant chat history
- **invitations** - Team invitation system with email-based signup
- **event_notifications** - Scheduled event reminders
- **fee_options** - Organization fee structures
- **team_member_fees** - Fee assignments to members
- **waivers** - Organization waivers/agreements
- **workouts** - Daily workout posts for Gym/Workout organizations (title, description, date, creator)
- **workout_results** - Member performance logs per workout (exercise name, result type, weight/reps/sets/time/rounds/distance/calories, notes, Rx flag). Supports result types: weight, time, rounds_reps, reps, distance, calories, general
- **conversations / messages** (chat models) - Generic chat for AI integrations

### File Upload
Uses `multer` for avatar/image uploads, stored in an `uploads/` directory on disk. 5MB limit, image files only.

### Event System
Events support recurrence (weekly, biweekly, monthly) and RSVP tracking. A reminder scheduler runs on the server for event notifications. Each event has an "Add to Calendar" link that downloads an .ics file (`GET /api/events/:id/ical`), compatible with Apple Calendar, Google Calendar, Outlook, and other calendar apps. The .ics includes event title, time, location, description, and opponent info.

### Tournament Search (Find Nearby)
The tournaments page has a "Find Nearby" tab powered by OpenAI Responses API with web search (gpt-4o-mini + `web_search_preview` tool). The backend endpoint `POST /api/tournaments/search-nearby` accepts `{ sport, location, ageGroup?, month?, year? }` and searches the real web for actual tournaments, returning structured results with name, dates, location, entry fee, format, age groups, and registration URL. Results include clickable "View Details & Register" links when a registration URL is found. Month/year filter dropdowns allow narrowing results to specific time periods. The user's team sports and age groups are auto-populated in the search form filters.

## External Dependencies

- **PostgreSQL** - Primary database, connected via `DATABASE_URL` environment variable. Also used for session storage via `connect-pg-simple`.
- **OpenAI API** (via Replit AI Integrations) - Powers the AI assistant, image generation, voice chat, and speech-to-text. Uses `AI_INTEGRATIONS_OPENAI_API_KEY` and `AI_INTEGRATIONS_OPENAI_BASE_URL` env vars. Model: gpt-5.1 for chat, gpt-image-1 for images.
- **SendGrid** - Optional email service for sending invitations and notifications. Configured via `SENDGRID_API_KEY` environment variable. Uses `@sendgrid/mail` package.
- **Drizzle ORM** - Database toolkit with `drizzle-kit` for schema management. Push schema with `npm run db:push`.
- **bcrypt** - Password hashing for user authentication.
- **express-session** - Session management with PostgreSQL backing store.
- **Stripe** - Payment processing for organization and team fees via Stripe Checkout. Uses `STRIPE_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY` environment variables (sourced from Replit Stripe integration). Checkout sessions use `price_data` (inline pricing, not pre-created Stripe prices). Payment status tracked in `orgMemberFees` and `teamMemberFees` tables (`paymentStatus`, `stripeCheckoutSessionId`, `stripePaymentIntentId`, `paidAt`). Webhook endpoint at `/api/stripe/webhook` (registered before `express.json()` middleware). Success redirect updates payment status and redirects to `/organizations?payment=success`.