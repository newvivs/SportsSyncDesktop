import { useLocation, Link } from "wouter";
import {
  Building2,
  Users,
  Calendar,
  MessageSquare,
  Bot,
  LayoutDashboard,
  Trophy,
  TrendingUp,
  LogOut,
  Settings,
  Crown,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
} from "@/components/ui/sidebar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";

const mainNavItems = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Organizations", url: "/organizations", icon: Building2 },
  { title: "Teams", url: "/teams", icon: Users },
  { title: "Calendar", url: "/calendar", icon: Calendar },
  { title: "Tournaments", url: "/tournaments", icon: Trophy },
  { title: "My Results", url: "/my-results", icon: TrendingUp },
];

const communicationItems = [
  { title: "Messages", url: "/messages", icon: MessageSquare },
  { title: "AI Assistant", url: "/assistant", icon: Bot },
];

export function AppSidebar() {
  const [location] = useLocation();
  const { user, primaryRole, logout } = useAuth();

  const initials = user
    ? `${user.firstName?.[0] || ""}${user.lastName?.[0] || ""}`.toUpperCase()
    : "?";

  const displayName = user
    ? `${user.firstName} ${user.lastName}`.trim()
    : "User";

  return (
    <Sidebar>
      <SidebarHeader className="p-4">
        <Link href="/dashboard" className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary">
            <Trophy className="h-6 w-6 text-primary-foreground" />
          </div>
          <div className="flex flex-col">
            <span className="text-lg font-bold text-sidebar-foreground">
              SportSync
            </span>
            <span className="text-xs text-sidebar-foreground/60">
              Team Management
            </span>
          </div>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Main</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {mainNavItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    asChild
                    isActive={location === item.url || location.startsWith(item.url + "/")}
                  >
                    <Link href={item.url} data-testid={`nav-${item.title.toLowerCase()}`}>
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Communication</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {communicationItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    asChild
                    isActive={location === item.url}
                  >
                    <Link href={item.url} data-testid={`nav-${item.title.toLowerCase().replace(" ", "-")}`}>
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-4 space-y-2">
        {user?.subscriptionTier === "starter" && !user?.isSuperAdmin && (
          <Link href="/account">
            <div className="flex items-center gap-2 rounded-md bg-gradient-to-r from-amber-500/10 to-orange-500/10 border border-amber-500/30 p-2.5 cursor-pointer hover:from-amber-500/20 hover:to-orange-500/20 transition-colors">
              <Crown className="h-4 w-4 text-amber-500 shrink-0" />
              <div className="flex flex-col flex-1 min-w-0">
                <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">Upgrade to Pro</span>
                <span className="text-[10px] text-muted-foreground">Unlock unlimited teams</span>
              </div>
            </div>
          </Link>
        )}
        <div className="flex items-center gap-3 rounded-md bg-sidebar-accent/50 p-3">
          <Link href="/account">
            <Avatar className="h-9 w-9 cursor-pointer hover:ring-2 hover:ring-primary/50 transition-all">
              <AvatarFallback className="bg-primary text-primary-foreground text-sm">
                {initials}
              </AvatarFallback>
            </Avatar>
          </Link>
          <div className="flex flex-col flex-1 min-w-0">
            <Link href="/account" className="text-sm font-medium text-sidebar-foreground truncate hover:text-primary transition-colors" data-testid="text-user-name">
              {displayName}
            </Link>
            <span className="text-xs text-sidebar-foreground/60" data-testid="text-user-role">
              {primaryRole}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <Link href="/account">
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <Settings className="h-4 w-4" />
              </Button>
            </Link>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => logout.mutate()}
              disabled={logout.isPending}
              data-testid="button-logout"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
