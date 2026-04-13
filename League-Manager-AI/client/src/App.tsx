import { Switch, Route, useLocation, Redirect } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/use-auth";
import { Skeleton } from "@/components/ui/skeleton";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import Login from "@/pages/login";
import Register from "@/pages/register";
import Dashboard from "@/pages/dashboard";
import Organizations from "@/pages/organizations";
import Teams from "@/pages/teams";
import TeamDetail from "@/pages/team-detail";
import CalendarPage from "@/pages/calendar";
import Messages from "@/pages/messages";
import AiAssistant from "@/pages/ai-assistant";
import Tournaments from "@/pages/tournaments";
import TournamentDetail from "@/pages/tournament-detail";
import OrganizationDetail from "@/pages/organization-detail";
import InviteSignup from "@/pages/invite-signup";
import MyResults from "@/pages/my-results";
import SelectPlan from "@/pages/select-plan";
import Account from "@/pages/account";
import PlayerProfile from "@/pages/player-profile";
import PublicTournaments from "@/pages/public-tournaments";
import PublicTournamentDetail from "@/pages/public-tournament-detail";
import { InstallPrompt } from "@/components/install-prompt";

function AppRoutes() {
  return (
    <Switch>
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/organizations" component={Organizations} />
      <Route path="/organizations/:id" component={OrganizationDetail} />
      <Route path="/teams" component={Teams} />
      <Route path="/teams/:id" component={TeamDetail} />
      <Route path="/calendar" component={CalendarPage} />
      <Route path="/messages" component={Messages} />
      <Route path="/assistant" component={AiAssistant} />
      <Route path="/tournaments" component={Tournaments} />
      <Route path="/tournaments/:id" component={TournamentDetail} />
      <Route path="/players/:id" component={PlayerProfile} />
      <Route path="/my-results" component={MyResults} />
      <Route path="/account" component={Account} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AppLayout() {
  const { user, isLoading, isAuthenticated } = useAuth();

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Skeleton className="h-12 w-12 rounded-md" />
          <Skeleton className="h-4 w-32" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Redirect to="/login" />;
  }

  if (!user.subscriptionTier) {
    return <Redirect to="/select-plan" />;
  }

  const sidebarStyle = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "3rem",
  };

  return (
    <SidebarProvider style={sidebarStyle as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <AppSidebar />
        <div className="flex flex-col flex-1 overflow-hidden">
          <header className="flex items-center justify-between gap-4 border-b px-4 py-2 bg-background">
            <SidebarTrigger data-testid="button-sidebar-toggle" />
            <ThemeToggle />
          </header>
          <main className="flex-1 overflow-auto bg-background">
            <AppRoutes />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

function SelectPlanGuard() {
  const { user, isLoading, isAuthenticated } = useAuth();

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Skeleton className="h-12 w-12 rounded-md" />
          <Skeleton className="h-4 w-32" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Redirect to="/login" />;
  }

  if (user.subscriptionTier) {
    return <Redirect to="/dashboard" />;
  }

  return <SelectPlan />;
}

function App() {
  const [location] = useLocation();
  const pathname = location.split("?")[0].split("#")[0];
  const isPublicPage = pathname === "/" || pathname === "";
  const isAuthPage = pathname === "/login" || pathname === "/register";
  const isInvitePage = pathname.startsWith("/invite/");
  const isSelectPlanPage = pathname === "/select-plan";
  const isTournamentPortal = pathname === "/tournament-portal" || pathname.startsWith("/tournament-portal/");

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          {isPublicPage ? (
            <Home />
          ) : isAuthPage ? (
            <Switch>
              <Route path="/login" component={Login} />
              <Route path="/register" component={Register} />
            </Switch>
          ) : isInvitePage ? (
            <Switch>
              <Route path="/invite/:token" component={InviteSignup} />
            </Switch>
          ) : isTournamentPortal ? (
            <Switch>
              <Route path="/tournament-portal/:id" component={PublicTournamentDetail} />
              <Route path="/tournament-portal" component={PublicTournaments} />
            </Switch>
          ) : isSelectPlanPage ? (
            <SelectPlanGuard />
          ) : (
            <AppLayout />
          )}
          <Toaster />
          <InstallPrompt />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
