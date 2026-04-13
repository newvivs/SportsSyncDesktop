import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Calendar,
  Plus,
  Clock,
  MapPin,
  Users,
  ChevronLeft,
  ChevronRight,
  Repeat,
  CalendarPlus,
} from "lucide-react";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isSameMonth, addMonths, subMonths } from "date-fns";
import type { Event, Team } from "@shared/schema";

const createEventSchema = z.object({
  title: z.string().min(2, "Title must be at least 2 characters"),
  teamId: z.string().min(1, "Please select a team"),
  eventType: z.enum(["practice", "game", "tournament", "meeting", "other"]),
  location: z.string().optional(),
  description: z.string().optional(),
  startTime: z.string().min(1, "Start time is required"),
  endTime: z.string().min(1, "End time is required"),
  opponent: z.string().optional(),
  recurrenceFrequency: z.enum(["none", "daily", "weekly", "biweekly", "monthly"]),
  recurrenceEndDate: z.string().optional(),
}).refine(data => {
  if (data.recurrenceFrequency !== "none" && !data.recurrenceEndDate) {
    return false;
  }
  return true;
}, { message: "End date is required for recurring events", path: ["recurrenceEndDate"] });

type CreateEventForm = z.infer<typeof createEventSchema>;

interface UserPermissions {
  userId: string;
  isSuperAdmin: boolean;
  organizations: Record<string, { role: string; canWrite: boolean }>;
  teams: Record<string, { role: string; canWrite: boolean }>;
}

export default function CalendarPage() {
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const { toast } = useToast();

  const { data: events, isLoading } = useQuery<Event[]>({
    queryKey: ["/api/events"],
  });

  const { data: teams } = useQuery<Team[]>({
    queryKey: ["/api/teams"],
  });

  const { data: permissions } = useQuery<UserPermissions>({
    queryKey: ["/api/user/permissions"],
  });

  const writableTeams = teams?.filter(team => {
    if (permissions?.isSuperAdmin) return true;
    return permissions?.teams?.[team.id]?.canWrite || false;
  }) || [];

  const canCreateEvents = writableTeams.length > 0;

  const form = useForm<CreateEventForm>({
    resolver: zodResolver(createEventSchema),
    defaultValues: {
      title: "",
      teamId: "",
      eventType: "practice",
      location: "",
      description: "",
      startTime: "",
      endTime: "",
      opponent: "",
      recurrenceFrequency: "none",
      recurrenceEndDate: "",
    },
  });

  const watchRecurrence = form.watch("recurrenceFrequency");

  const createMutation = useMutation({
    mutationFn: async (data: CreateEventForm) => {
      const eventData: any = {
        ...data,
        teamId: parseInt(data.teamId),
        startTime: new Date(data.startTime).toISOString(),
        endTime: new Date(data.endTime).toISOString(),
      };
      if (data.recurrenceFrequency !== "none" && data.recurrenceEndDate) {
        eventData.recurrenceFrequency = data.recurrenceFrequency;
        eventData.recurrenceEndDate = data.recurrenceEndDate;
      }
      return apiRequest("POST", "/api/events", eventData);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events/upcoming"] });
      setIsCreateOpen(false);
      form.reset();
      toast({
        title: "Event created",
        description: watchRecurrence !== "none" 
          ? "Your recurring events have been scheduled and team members will be notified."
          : "Your event has been scheduled and team members will be notified.",
      });
    },
    onError: () => {
      toast({
        title: "Error",
        description: "Failed to create event. Please try again.",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: CreateEventForm) => {
    createMutation.mutate(data);
  };

  const getEventsForDate = (date: Date) => {
    return events?.filter((event) =>
      isSameDay(new Date(event.startTime), date)
    ) || [];
  };

  const selectedDateEvents = getEventsForDate(selectedDate);

  const getEventTypeColor = (type: string) => {
    switch (type) {
      case "game":
        return "bg-blue-500";
      case "practice":
        return "bg-green-500";
      case "tournament":
        return "bg-orange-500";
      case "meeting":
        return "bg-purple-500";
      default:
        return "bg-muted";
    }
  };

  const getEventTypeBadge = (type: string) => {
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

  const getTeamName = (teamId: number) => {
    return teams?.find((t) => t.id === teamId)?.name || "Unknown Team";
  };

  const daysInMonth = eachDayOfInterval({
    start: startOfMonth(currentMonth),
    end: endOfMonth(currentMonth),
  });

  const firstDayOfMonth = startOfMonth(currentMonth).getDay();
  const emptyDays = Array(firstDayOfMonth).fill(null);

  return (
    <div className="flex flex-col gap-3 sm:gap-6 p-3 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold" data-testid="text-page-title">Calendar</h1>
          <p className="text-muted-foreground">
            View and manage all team events, practices, and tournaments.
          </p>
        </div>
        {canCreateEvents && (
          <Dialog open={isCreateOpen} onOpenChange={(open) => {
            setIsCreateOpen(open);
            if (!open) form.reset();
          }}>
            <DialogTrigger asChild>
              <Button data-testid="button-create-event">
                <Plus className="mr-2 h-4 w-4" />
                New Event
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Schedule Event</DialogTitle>
              </DialogHeader>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                  <FormField
                    control={form.control}
                    name="teamId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Team</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger data-testid="select-event-team">
                              <SelectValue placeholder="Select a team" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {writableTeams.map((team) => (
                              <SelectItem key={team.id} value={team.id.toString()}>
                                {team.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="title"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Event Title</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="e.g., Practice Session"
                            data-testid="input-event-title"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="eventType"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Event Type</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger data-testid="select-event-type">
                              <SelectValue placeholder="Select type" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="practice">Practice</SelectItem>
                            <SelectItem value="game">Game</SelectItem>
                            <SelectItem value="tournament">Tournament</SelectItem>
                            <SelectItem value="meeting">Meeting</SelectItem>
                            <SelectItem value="other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="startTime"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Start Time</FormLabel>
                          <FormControl>
                            <Input
                              type="datetime-local"
                              data-testid="input-start-time"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="endTime"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>End Time</FormLabel>
                          <FormControl>
                            <Input
                              type="datetime-local"
                              data-testid="input-end-time"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <FormField
                    control={form.control}
                    name="location"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Location</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="e.g., Main Stadium"
                            data-testid="input-location"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {form.watch("eventType") === "game" && (
                    <FormField
                      control={form.control}
                      name="opponent"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Opponent</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="e.g., Rival Team"
                              data-testid="input-opponent"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}

                  <div className="border rounded-md p-4 space-y-4">
                    <div className="flex items-center gap-2">
                      <Repeat className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium">Recurring Event</span>
                    </div>
                    <FormField
                      control={form.control}
                      name="recurrenceFrequency"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Repeat</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger data-testid="select-recurrence">
                                <SelectValue placeholder="No recurrence" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="none">Does not repeat</SelectItem>
                              <SelectItem value="daily">Daily</SelectItem>
                              <SelectItem value="weekly">Weekly</SelectItem>
                              <SelectItem value="biweekly">Every 2 weeks</SelectItem>
                              <SelectItem value="monthly">Monthly</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    {watchRecurrence !== "none" && (
                      <FormField
                        control={form.control}
                        name="recurrenceEndDate"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Repeat Until</FormLabel>
                            <FormControl>
                              <Input
                                type="date"
                                data-testid="input-recurrence-end"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}
                  </div>

                  <FormField
                    control={form.control}
                    name="description"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Notes (Optional)</FormLabel>
                        <FormControl>
                          <Textarea
                            placeholder="Additional details..."
                            className="resize-none"
                            data-testid="input-event-notes"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="flex justify-end gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsCreateOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={createMutation.isPending}
                      data-testid="button-submit-event"
                    >
                      {createMutation.isPending ? "Creating..." : "Create Event"}
                    </Button>
                  </div>
                </form>
              </Form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="grid gap-3 sm:gap-6 grid-cols-1 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <CardTitle>{format(currentMonth, "MMMM yyyy")}</CardTitle>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="icon"
                onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
                data-testid="button-prev-month"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
                data-testid="button-next-month"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-px bg-border rounded-lg overflow-hidden">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <div
                  key={day}
                  className="bg-muted p-1 sm:p-2 text-center text-xs sm:text-sm font-medium"
                >
                  <span className="hidden sm:inline">{day}</span>
                  <span className="sm:hidden">{day.charAt(0)}</span>
                </div>
              ))}
              {emptyDays.map((_, index) => (
                <div key={`empty-${index}`} className="bg-card p-1 sm:p-2 min-h-[48px] sm:min-h-[80px]" />
              ))}
              {daysInMonth.map((day) => {
                const dayEvents = getEventsForDate(day);
                const isSelected = isSameDay(day, selectedDate);
                const isToday = isSameDay(day, new Date());
                return (
                  <button
                    key={day.toISOString()}
                    onClick={() => setSelectedDate(day)}
                    className={`bg-card p-1 sm:p-2 min-h-[48px] sm:min-h-[80px] text-left hover-elevate transition-colors ${
                      isSelected
                        ? "ring-2 ring-primary ring-inset"
                        : ""
                    } ${!isSameMonth(day, currentMonth) ? "opacity-50" : ""}`}
                    data-testid={`calendar-day-${format(day, "yyyy-MM-dd")}`}
                  >
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-sm ${
                        isToday
                          ? "bg-primary text-primary-foreground"
                          : ""
                      }`}
                    >
                      {format(day, "d")}
                    </span>
                    <div className="mt-1 space-y-1">
                      {dayEvents.slice(0, 2).map((event) => (
                        <div
                          key={event.id}
                          className={`h-1.5 w-full rounded-full ${getEventTypeColor(
                            event.eventType
                          )}`}
                        />
                      ))}
                      {dayEvents.length > 2 && (
                        <span className="text-xs text-muted-foreground">
                          +{dayEvents.length - 2} more
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              {format(selectedDate, "EEEE, MMMM d")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                {[1, 2].map((i) => (
                  <Skeleton key={i} className="h-24 w-full" />
                ))}
              </div>
            ) : selectedDateEvents.length > 0 ? (
              <div className="space-y-3">
                {selectedDateEvents.map((event) => (
                  <div
                    key={event.id}
                    className="rounded-lg border p-4 hover-elevate"
                    data-testid={`event-detail-${event.id}`}
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <h4 className="font-medium">{event.title}</h4>
                      <div className="flex items-center gap-1.5">
                        {event.recurrenceGroupId && (
                          <Repeat className="h-3.5 w-3.5 text-muted-foreground" />
                        )}
                        <Badge
                          variant="secondary"
                          className={getEventTypeBadge(event.eventType)}
                        >
                          {event.eventType}
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {event.teamId ? getTeamName(event.teamId) : "Organization Event"}
                    </p>
                    <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4" />
                        <span>
                          {format(new Date(event.startTime), "h:mm a")} -{" "}
                          {format(new Date(event.endTime), "h:mm a")}
                        </span>
                      </div>
                      {event.location && (
                        <div className="flex items-center gap-2">
                          <MapPin className="h-4 w-4" />
                          <span>{event.location}</span>
                        </div>
                      )}
                      {event.opponent && (
                        <div className="flex items-center gap-2">
                          <Users className="h-4 w-4" />
                          <span>vs {event.opponent}</span>
                        </div>
                      )}
                    </div>
                    <a
                      href={`/api/events/${event.id}/ical`}
                      download
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:text-primary/80 transition-colors"
                      data-testid={`add-to-calendar-${event.id}`}
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Add to Calendar
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <Calendar className="h-12 w-12 text-muted-foreground/50" />
                <p className="mt-2 text-muted-foreground">
                  No events scheduled for this day
                </p>
                {canCreateEvents && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => setIsCreateOpen(true)}
                    data-testid="button-add-event-empty"
                  >
                    <Plus className="mr-1 h-4 w-4" />
                    Add Event
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
