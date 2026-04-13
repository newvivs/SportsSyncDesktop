import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import {
  Building2,
  Users,
  Calendar,
  Trophy,
  Clock,
  MapPin,
  ArrowRight,
  TrendingUp,
  Check,
  X,
} from "lucide-react";
import { format } from "date-fns";
import type { Organization, Team, Event } from "@shared/schema";
import { useHasAnyAdminRole } from "@/hooks/use-permissions";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface EventWithRsvp extends Event {
  userRsvp?: { id: number; status: string } | null;
}

export default function Dashboard() {
  const { hasAdminRole } = useHasAnyAdminRole();
  const { data: organizations, isLoading: orgsLoading } = useQuery<Organization[]>({
    queryKey: ["/api/organizations"],
  });

  const { data: teams, isLoading: teamsLoading } = useQuery<Team[]>({
    queryKey: ["/api/teams"],
  });

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: upcomingEvents, isLoading: eventsLoading } = useQuery<EventWithRsvp[]>({
    queryKey: ["/api/events/upcoming"],
  });

  const stats = [
    {
      label: "Organizations",
      value: organizations?.length || 0,
      icon: Building2,
      color: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
      href: "/organizations",
    },
    {
      label: "Teams",
      value: teams?.length || 0,
      icon: Users,
      color: "bg-green-500/10 text-green-600 dark:text-green-400",
      href: "/teams",
    },
    {
      label: "Upcoming Events",
      value: upcomingEvents?.length || 0,
      icon: Calendar,
      color: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
      href: "/calendar",
    },
    {
      label: "Tournaments",
      value: upcomingEvents?.filter((e) => e.eventType === "tournament").length || 0,
      icon: Trophy,
      color: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
      href: "/tournaments",
    },
  ];

  const rsvpMutation = useMutation({
    mutationFn: async ({ eventId, status }: { eventId: number; status: string }) => {
      return apiRequest("POST", `/api/events/${eventId}/rsvp`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/events/upcoming"] });
      toast({ title: "RSVP updated" });
    },
    onError: (error: any) => {
      const msg = error?.message || "Failed to update RSVP";
      toast({ title: "Cannot sign up", description: msg, variant: "destructive" });
    },
  });

  const getEventTypeColor = (type: string) => {
    switch (type) {
      case "game":
        return "bg-blue-500/10 text-blue-600 dark:text-blue-400";
      case "practice":
        return "bg-green-500/10 text-green-600 dark:text-green-400";
      case "tournament":
        return "bg-orange-500/10 text-orange-600 dark:text-orange-400";
      case "meeting":
        return "bg-purple-500/10 text-purple-600 dark:text-purple-400";
      default:
        return "bg-muted text-muted-foreground";
    }
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-6 p-3 sm:p-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold" data-testid="text-page-title">Dashboard</h1>
        <p className="text-muted-foreground">
          Welcome back! Here's an overview of your sports management activities.
        </p>
      </div>

      <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Link key={stat.label} href={stat.href}>
            <Card className="cursor-pointer hover:border-primary transition-colors">
              <CardContent className="flex items-center gap-2 sm:gap-4 p-3 sm:p-6">
                <div className={`flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-lg shrink-0 ${stat.color}`}>
                  <stat.icon className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>
                <div className="flex-1 min-w-0">
                  {orgsLoading || teamsLoading || eventsLoading ? (
                    <Skeleton className="h-8 w-16" />
                  ) : (
                    <p className="text-xl sm:text-2xl font-bold" data-testid={`stat-${stat.label.toLowerCase().replace(" ", "-")}`}>
                      {stat.value}
                    </p>
                  )}
                  <p className="text-xs sm:text-sm text-muted-foreground truncate">{stat.label}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground hidden sm:block" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-3 sm:gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Upcoming Events
            </CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/calendar" data-testid="link-view-calendar">
                View All <ArrowRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {eventsLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-20 w-full" />
                ))}
              </div>
            ) : upcomingEvents && upcomingEvents.length > 0 ? (
              <div className="space-y-3">
                {upcomingEvents.slice(0, 5).map((event) => {
                  const isGoing = event.userRsvp?.status === "going";
                  return (
                  <div
                    key={event.id}
                    className="flex items-start gap-4 rounded-lg border p-4 hover-elevate"
                    data-testid={`event-card-${event.id}`}
                  >
                    <div className="flex flex-col items-center justify-center rounded-lg bg-muted p-2 text-center min-w-[60px]">
                      <span className="text-xs font-medium text-muted-foreground">
                        {format(new Date(event.startTime), "MMM")}
                      </span>
                      <span className="text-xl font-bold">
                        {format(new Date(event.startTime), "dd")}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-medium truncate">{event.title}</h4>
                        <Badge variant="secondary" className={getEventTypeColor(event.eventType)}>
                          {event.eventType}
                        </Badge>
                        {isGoing && <Badge variant="secondary" className="bg-green-500/10 text-green-600">Signed Up</Badge>}
                      </div>
                      <div className="mt-1 flex items-center gap-4 text-sm text-muted-foreground flex-wrap">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {format(new Date(event.startTime), "h:mm a")}
                        </span>
                        {event.location && (
                          <span className="flex items-center gap-1 truncate">
                            <MapPin className="h-3 w-3 shrink-0" />
                            {event.location}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        {isGoing ? (
                          <Button variant="outline" size="sm" onClick={() => rsvpMutation.mutate({ eventId: event.id, status: "not_going" })} disabled={rsvpMutation.isPending}>
                            <X className="h-3 w-3 mr-1" /> Cancel
                          </Button>
                        ) : (
                          <Button size="sm" onClick={() => rsvpMutation.mutate({ eventId: event.id, status: "going" })} disabled={rsvpMutation.isPending}>
                            <Check className="h-3 w-3 mr-1" /> Sign Up
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Calendar className="h-12 w-12 text-muted-foreground/50" />
                <p className="mt-2 text-muted-foreground">No upcoming events</p>
                <Button variant="outline" size="sm" className="mt-4" asChild>
                  <Link href="/calendar">Schedule an Event</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Your Teams
            </CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/teams" data-testid="link-view-teams">
                View All <ArrowRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {teamsLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : teams && teams.length > 0 ? (
              <div className="space-y-3">
                {teams.slice(0, 5).map((team) => (
                  <Link key={team.id} href={`/teams/${team.id}`}>
                    <div
                      className="flex items-center gap-4 rounded-lg border p-4 hover-elevate cursor-pointer"
                      data-testid={`team-card-${team.id}`}
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                        <Users className="h-5 w-5 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-medium truncate">{team.name}</h4>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <span>{team.sport}</span>
                          {team.ageGroup && (
                            <>
                              <span className="text-muted-foreground/40">|</span>
                              <span>{team.ageGroup}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted-foreground" />
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Users className="h-12 w-12 text-muted-foreground/50" />
                <p className="mt-2 text-muted-foreground">No teams yet</p>
                {hasAdminRole && (
                  <Button variant="outline" size="sm" className="mt-4" asChild>
                    <Link href="/teams">Create a Team</Link>
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            Quick Actions
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {hasAdminRole && (
              <Button variant="outline" className="h-auto flex-col gap-2 p-4" asChild>
                <Link href="/organizations" data-testid="button-create-org">
                  <Building2 className="h-6 w-6" />
                  <span>Create Organization</span>
                </Link>
              </Button>
            )}
            {hasAdminRole && (
              <Button variant="outline" className="h-auto flex-col gap-2 p-4" asChild>
                <Link href="/teams" data-testid="button-add-team">
                  <Users className="h-6 w-6" />
                  <span>Add New Team</span>
                </Link>
              </Button>
            )}
            {hasAdminRole && (
              <Button variant="outline" className="h-auto flex-col gap-2 p-4" asChild>
                <Link href="/calendar" data-testid="button-schedule-event">
                  <Calendar className="h-6 w-6" />
                  <span>Schedule Event</span>
                </Link>
              </Button>
            )}
            <Button variant="outline" className="h-auto flex-col gap-2 p-4" asChild>
              <Link href="/assistant" data-testid="button-ai-assistant">
                <Trophy className="h-6 w-6" />
                <span>AI Assistant</span>
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
