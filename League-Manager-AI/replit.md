# SportSync - Sports Team Management Platform

## Overview
SportSync is a comprehensive sports management application that helps organizations manage teams, players, parents, coaches, and admins. The platform includes event scheduling, team messaging, RSVP functionality, calendar views, and an AI assistant for sports management guidance.

## Project Architecture

### Stack
- **Frontend**: React 18 with TypeScript, Wouter (routing), TanStack Query (data fetching), Shadcn/ui components, Tailwind CSS
- **Backend**: Express.js with TypeScript
- **Database**: PostgreSQL with Drizzle ORM
- **AI**: OpenAI GPT-5.1 via Replit AI Integrations (no API key required)

### Directory Structure
```
├── client/                 # React frontend
│   ├── src/
│   │   ├── components/     # Reusable UI components
│   │   │   ├── ui/         # Shadcn components
│   │   │   ├── app-sidebar.tsx  # Main navigation sidebar
│   │   │   ├── theme-provider.tsx  # Dark/light mode
│   │   │   └── theme-toggle.tsx
│   │   ├── pages/          # Route pages
│   │   │   ├── dashboard.tsx
│   │   │   ├── organizations.tsx
│   │   │   ├── teams.tsx
│   │   │   ├── team-detail.tsx
│   │   │   ├── calendar.tsx
│   │   │   ├── messages.tsx
│   │   │   ├── ai-assistant.tsx
│   │   │   └── tournaments.tsx
│   │   ├── hooks/          # Custom React hooks
│   │   ├── lib/            # Utilities (queryClient)
│   │   └── App.tsx         # Main app with routes
├── server/                 # Express backend
│   ├── db.ts               # Database connection
│   ├── storage.ts          # Data access layer
│   ├── routes.ts           # API endpoints
│   ├── seed.ts             # Sample data seeding
│   └── index.ts            # Server entry point
├── shared/                 # Shared code
│   └── schema.ts           # Drizzle schema + types
└── drizzle.config.ts       # Drizzle configuration
```

## Data Models

### Core Entities
- **Users**: Base user accounts with authentication details
- **Organizations**: Sports clubs/leagues that contain teams, with type classification and fees
- **Organization Members**: Links users to organizations with roles (admin, head_coach, member)
- **Teams**: Individual teams with sport, age group, season info
- **Team Members**: Links users to teams with roles (player, parent, coach, assistant_coach, team_manager)
- **Events**: Practices, games, tournaments, meetings with scheduling
- **RSVPs**: User responses to events with notes
- **Messages**: Team chat/communication
- **AI Conversations**: Chat history with AI assistant
- **Waivers**: Organization-level waiver documents with title, content, and optional file upload (PDF/image)
- **Waiver Fields**: Annotation fields placed on waiver documents (signature/initial type, percentage-based coordinates, page number, dimensions)
- **Waiver Signatures**: Tracks team member waiver signing (teamMemberId, waiverId, signedName, signedAt)

### Waiver Annotation System
- Admins can upload PDF/image documents as waivers
- WaiverAnnotator component allows admins to click-to-place and drag signature/initial fields on documents
- WaiverDocumentViewer renders documents (PDF via react-pdf, images) with annotated field overlays
- WaiverSignDialog shows documents with field annotations during member signing
- Both the individual member signing flow and new-member onboarding flow display documents with annotations
- Fields use percentage-based coordinates for responsive rendering across screen sizes
- PUT /api/waivers/:id/fields replaces all fields atomically

### Role-Based Access Control (RBAC)

#### Super Admin (Global)
- **super_admin**: Stored as `isSuperAdmin` boolean on the user record, not as an org/team role
- Full read/write access to ALL organizations and ALL teams
- Reserved role: cannot be assigned via any org or team role selection UI
- Only settable directly on the user record (database-level)

#### Organization Roles
- **admin**: Full read/write access across the entire organization and all its teams
- **head_coach**: Full read/write access across the entire organization and all its teams
- **member**: Read-only access to organization and teams

#### Team Roles
- **team_manager**: Read/write access to the team
- **coach**: Read/write access to the team
- **assistant_coach**: Read/write access to the team
- **player**: Read-only access, team athlete with jersey number and position
- **parent**: Read-only access, guardian of players

#### Permission Hierarchy
- Super admin overrides all other permissions (full access everywhere)
- Organization-level write access (admin, head_coach) grants write access to all teams
- Team-level write roles (team_manager, coach, assistant_coach) grant write access to that specific team
- All roles can message within their scope

## Authentication

### Session-Based Auth
- Uses express-session with PostgreSQL session store (connect-pg-simple)
- Passwords hashed with bcrypt (10 salt rounds)
- httpOnly cookies with 30-day session lifetime
- Secure cookie flag enabled in production

### Auth Endpoints
- `POST /api/auth/register` - Create account (validates age >= 18, unique username/email)
- `POST /api/auth/login` - Sign in with username/password
- `POST /api/auth/logout` - Destroy session
- `GET /api/auth/me` - Get current user with orgRoles and teamRoles arrays

### Frontend Auth Flow
- Public landing page at `/` (no auth required)
- `/login` and `/register` pages for authentication
- All other routes protected by auth check in App.tsx
- useAuth hook (client/src/hooks/use-auth.ts) provides user, login, register, logout
- Unauthenticated users redirected to /login

### Age Restriction
- Users under 18 cannot register (validated on both frontend and backend)
- Frontend shows warning and disables submit when DOB indicates under 18
- Parents must register and manage player profiles

## API Endpoints

### Organizations
- `GET /api/organizations` - List user's organizations (scoped to membership)
- `GET /api/organizations/:id` - Get single organization
- `POST /api/organizations` - Create organization
- `PATCH /api/organizations/:id` - Update organization
- `DELETE /api/organizations/:id` - Delete organization
- `GET /api/organizations/:id/members` - Get organization members with roles
- `POST /api/organizations/:id/members` - Add organization member
- `DELETE /api/organizations/:orgId/members/:memberId` - Remove organization member

### User Permissions
- `GET /api/user/permissions` - Get current user's permissions (org/team roles and write access)

### Teams
- `GET /api/teams` - List all teams
- `GET /api/teams/:id` - Get single team
- `POST /api/teams` - Create team
- `PATCH /api/teams/:id` - Update team
- `DELETE /api/teams/:id` - Delete team
- `GET /api/teams/:id/members` - Get team members
- `POST /api/teams/:id/members` - Add team member
- `DELETE /api/teams/:teamId/members/:memberId` - Remove member
- `GET /api/teams/:id/events` - Get team events with RSVPs

### Events
- `GET /api/events` - List all events
- `GET /api/events/upcoming` - Get upcoming events
- `GET /api/events/:id` - Get single event
- `POST /api/events` - Create event
- `PATCH /api/events/:id` - Update event
- `DELETE /api/events/:id` - Delete event
- `GET /api/events/:id/rsvps` - Get event RSVPs
- `POST /api/events/:id/rsvp` - Update user RSVP

### Messages (Legacy Team Chat)
- `GET /api/messages?teamId=X` - Get team messages
- `POST /api/messages` - Send message

### Direct Messages (1:1 Chat)
- `GET /api/dm/conversations` - Get conversation partners with last message and unread counts
- `GET /api/dm/:teamId/:partnerId` - Get direct messages between current user and partner
- `POST /api/dm` - Send direct message { teamId, receiverId, content }

### Tournaments
- `GET /api/tournaments?sport=X` - Search tournaments (optionally filter by sport)
- `GET /api/tournaments/:id` - Get tournament with teams and games
- `POST /api/tournaments` - Create tournament
- `PATCH /api/tournaments/:id` - Update tournament
- `DELETE /api/tournaments/:id` - Delete tournament
- `GET /api/tournaments/:id/teams` - Get tournament teams
- `POST /api/tournaments/:id/teams` - Add team to tournament { teamId, seed? }
- `DELETE /api/tournaments/:id/teams/:teamId` - Remove team from tournament
- `GET /api/tournaments/:id/games` - Get tournament games
- `POST /api/tournaments/:id/games` - Schedule tournament game { teamId, opponent, title, startTime, endTime, location }
- `GET /api/sports` - Get list of all sports from teams

### Waivers
- `GET /api/organizations/:id/waivers` - Get organization waivers
- `POST /api/organizations/:id/waivers` - Create waiver { title, content }
- `DELETE /api/waivers/:id` - Delete waiver
- `POST /api/waivers/:id/sign` - Sign waiver { teamMemberId, signedName }
- `GET /api/waivers/:id/signatures` - Get waiver signatures

### AI Chat
- `POST /api/ai/chat` - Stream AI responses (SSE)

## Features

### Public Landing Page (/)
- Hero section with sports imagery, headline, and sign-up CTA
- Features showcase (Team Management, Smart Scheduling, Communication, AI Assistant, RBAC, Tournaments)
- Benefits section (time savings, cost reduction, AI advantage)
- AI assistant demonstration with mock conversation
- Pricing tiers (Starter Free, Pro $29/mo, Enterprise Custom)
- Final CTA section and footer
- SEO meta tags (title, description, Open Graph)
- Sign In / Get Started buttons navigate to /login and /register

### Dashboard (/dashboard)
- Overview statistics (organizations, teams, events, tournaments)
- Upcoming events list with quick navigation
- Team list with shortcuts

### Organization Management
- Create, view, and manage organizations
- Track teams under each organization

### Team Management
- Create teams with sport, age group, and season
- Manage roster with players, parents, coaches, admins
- View team-specific events and RSVP status

### Fee & Attendance Management
- Organizations define fee options with amount, frequency, attendance limit
- Fee options assigned to team members on the team detail Fees tab
- Attendance tracking: RSVPs to events count toward attendance limits per frequency period
- Late cancellation rule: cancellations within 15 minutes of event start still count against attendance
- Attendance usage displayed per member: used/remaining with visual indicators (red when low)
- API: GET /api/teams/:teamId/attendance returns usage for all members

### Waiver Management (Gym/Workout Organizations)
- Organization admins can create multiple waivers with title and content
- Waivers tab on organization detail page for creating and managing waivers
- When adding a new member to a gym/workout team, pending waivers are presented for signing
- Waiver signatures record the signed name and timestamp
- "Add Member" button (gym/workout orgs only) allows direct member creation with:
  - First name, last name, email, username, password, date of birth, address, role
  - Creates a full user account with login credentials (username/password required)
  - Backend validates username uniqueness, minimum lengths (username 3+, password 6+)
  - After adding, presents all org waivers for signing in a scrollable dialog
  - Each waiver displays full content with typed signature required per waiver
  - Progress indicator shows how many waivers have been signed

### Event Calendar
- Full calendar view with month navigation
- Create practices, games, tournaments, meetings
- Day-by-day event detail view
- RSVP functionality with going/maybe/not going options
- Late cancellation tracking: RSVPs changed to "not going" within 15 minutes of event start are flagged

### Direct Messaging
- 1:1 direct messaging between team members and coaches
- Team-scoped conversations (select team, then pick a member to chat with)
- Search team members by name
- Unread message badges and read receipts
- Recent conversations section with last message preview
- Role badges on member list (Coach, Player, Parent, etc.)
- Responsive design with mobile-friendly back navigation

### AI Assistant
- Powered by GPT-5.1 via Replit AI Integrations
- Streaming responses for real-time interaction
- Sports-specific guidance for:
  - Organization and team setup
  - Event and tournament scheduling
  - Calendar management
  - Score tracking

### Tournaments
- Dedicated tournaments system (separate from events)
- Search/filter tournaments by sport
- Create tournaments with name, sport, location, dates, notes
- Add/remove teams to tournaments
- Schedule tournament games between registered teams
- Tournament detail page with teams roster and game schedule
- Sport filter buttons for quick filtering
- Game cards showing matchups, scores, dates, locations

## Design Tokens
- **Primary Color**: Teal (168 76% 42%)
- **Background**: Light blue-gray for light mode, dark navy for dark mode
- **Sidebar**: Dark navy theme with teal accents
- **Cards**: Clean white/dark backgrounds with subtle borders

## Development

### Running the App
```bash
npm run dev  # Starts both frontend and backend
```

### Database Commands
```bash
npm run db:push  # Push schema changes to database
```

### Demo Users
The following demo accounts are available (all use password: `demo123`):
- **johndoe** - Super Admin (full access to everything)
- **sarahcoach** - Coach (head_coach role in City Youth Sports League)
- **mikeparent** - Parent (member role in City Youth Sports League)

## Recent Changes
- **Feb 2026**: Added full session-based authentication system
  - Login/register pages with form validation
  - Password hashing with bcrypt, express-session with PostgreSQL store
  - Under-18 age restriction on registration
  - All API routes now require authentication and scope data to user memberships
  - RBAC permission checks on all write operations
  - Sidebar shows real user info with role and logout button
  - Landing page CTAs updated to point to /login and /register
- **Feb 2024**: Initial implementation with full CRUD for organizations, teams, events
- Added AI assistant with streaming responses
- Implemented RSVP functionality with notes
- Created comprehensive calendar view
- Added team messaging system
- Sports-themed teal/navy color scheme

### Tournament Portal (G365-Style Features)
- **Public Tournament Portal** (`/tournament-portal`): Browse upcoming tournaments without login. Shows tournament cards with sport, dates, location, entry fee, age groups, format, and registration status.
- **Public Tournament Detail** (`/tournament-portal/:id`): View tournament brackets, standings, and player leaderboards publicly (for tournaments marked `isPublic`).
- **Bracket & Scorekeeping**: Visual bracket display for single/double elimination, round robin schedule view. Score entry for admins/coaches auto-advances winners in bracket. `bracket_games` table tracks rounds, matchups, scores.
- **Player Stats & Profiles**: Sport-aware stat tracking (basketball: pts/reb/ast, soccer: goals/ast/saves, baseball: hits/runs/rbis). Stats entered per bracket game. Player profile page at `/players/:id` shows career stats by tournament.
- **Tournament Creation**: Enhanced form with format selection (single_elimination, double_elimination, round_robin, pool_play, custom), entry fee, age groups, max teams.
- **Schema additions**: `bracket_games` table (round, matchup, scores, winner advancement via nextGameId), `player_stats` table (sport-flexible stats per game per tournament), new tournament fields (format, status, isPublic, entryFee, ageGroups, maxTeams, registrationDeadline, imageUrl, divisions).
- **Security**: All stats API responses sanitize user data (only id, firstName, lastName, avatarUrl exposed). No password hashes or emails leaked in public or stats endpoints.

## User Preferences
- Dark mode support with theme toggle
- Responsive sidebar navigation
- Loading skeletons for better UX
- Toast notifications for actions
