import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useHasAnyAdminRole } from "@/hooks/use-permissions";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { Users, Plus, Calendar, MessageSquare, Settings, Trophy } from "lucide-react";
import { Link } from "wouter";
import type { Team, Organization } from "@shared/schema";
import { UpgradePlanDialog } from "@/components/upgrade-plan-dialog";

const createTeamSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  sport: z.string().min(1, "Please select a sport"),
  organizationId: z.string().min(1, "Please select an organization"),
  ageGroup: z.string().optional(),
  season: z.string().optional(),
});

type CreateTeamForm = z.infer<typeof createTeamSchema>;

const sports = [
  "Soccer",
  "Basketball",
  "Baseball",
  "Football",
  "Hockey",
  "Volleyball",
  "Tennis",
  "Swimming",
  "Track & Field",
  "Lacrosse",
  "Softball",
  "Other",
];

const ageGroups = [
  "U6",
  "U8",
  "U10",
  "U12",
  "U14",
  "U16",
  "U18",
  "High School",
  "College",
  "Adult",
];

export default function Teams() {
  const { hasAdminRole } = useHasAnyAdminRole();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [upgradeDialog, setUpgradeDialog] = useState<{ open: boolean; tier: string; currentCount: number; limit: number }>({ open: false, tier: "starter", currentCount: 0, limit: 2 });
  const { toast } = useToast();

  const { data: teams, isLoading } = useQuery<Team[]>({
    queryKey: ["/api/teams"],
  });

  const { data: organizations } = useQuery<Organization[]>({
    queryKey: ["/api/organizations"],
  });

  const form = useForm<CreateTeamForm>({
    resolver: zodResolver(createTeamSchema),
    defaultValues: {
      name: "",
      sport: "",
      organizationId: "",
      ageGroup: "",
      season: "",
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: CreateTeamForm) => {
      const res = await fetch("/api/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...data,
          organizationId: parseInt(data.organizationId),
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        const err: any = new Error(body.message || "Failed to create team");
        err.data = body;
        throw err;
      }
      return body;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/teams"] });
      setIsCreateOpen(false);
      form.reset();
      toast({
        title: "Team created",
        description: "Your new team has been created successfully.",
      });
    },
    onError: (error: any) => {
      if (error.data?.error === "plan_limit") {
        setIsCreateOpen(false);
        setUpgradeDialog({
          open: true,
          tier: error.data.tier,
          currentCount: error.data.currentCount,
          limit: error.data.limit,
        });
      } else {
        toast({
          title: "Error",
          description: "Failed to create team. Please try again.",
          variant: "destructive",
        });
      }
    },
  });

  const onSubmit = (data: CreateTeamForm) => {
    createMutation.mutate(data);
  };

  const getSportIcon = (sport: string) => {
    return Trophy;
  };

  const getOrganizationName = (orgId: number) => {
    return organizations?.find((o) => o.id === orgId)?.name || "Unknown";
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-6 p-3 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold" data-testid="text-page-title">Teams</h1>
          <p className="text-muted-foreground">
            Manage your sports teams, players, and coaching staff.
          </p>
        </div>
        {hasAdminRole && (
        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button data-testid="button-create-team">
              <Plus className="mr-2 h-4 w-4" />
              New Team
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Team</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="organizationId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Organization</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger data-testid="select-organization">
                            <SelectValue placeholder="Select an organization" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {organizations?.map((org) => (
                            <SelectItem key={org.id} value={org.id.toString()}>
                              {org.name}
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
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Team Name</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="e.g., Thunder Hawks"
                          data-testid="input-team-name"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="sport"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Sport</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger data-testid="select-sport">
                            <SelectValue placeholder="Select a sport" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {sports.map((sport) => (
                            <SelectItem key={sport} value={sport}>
                              {sport}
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
                  name="ageGroup"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Age Group (Optional)</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger data-testid="select-age-group">
                            <SelectValue placeholder="Select age group" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {ageGroups.map((age) => (
                            <SelectItem key={age} value={age}>
                              {age}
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
                  name="season"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Season (Optional)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="e.g., Spring 2024"
                          data-testid="input-season"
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
                    data-testid="button-submit-team"
                  >
                    {createMutation.isPending ? "Creating..." : "Create Team"}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
        )}
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Card key={i}>
              <CardHeader>
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : teams && teams.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {teams.map((team) => {
            const SportIcon = getSportIcon(team.sport);
            return (
              <Card key={team.id} className="hover-elevate" data-testid={`team-card-${team.id}`}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
                        <SportIcon className="h-6 w-6 text-primary" />
                      </div>
                      <div>
                        <CardTitle className="text-lg">{team.name}</CardTitle>
                        <CardDescription>
                          {getOrganizationName(team.organizationId)}
                        </CardDescription>
                      </div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap items-center gap-2 mb-4">
                    <Badge variant="secondary">{team.sport}</Badge>
                    {team.ageGroup && (
                      <Badge variant="outline">{team.ageGroup}</Badge>
                    )}
                    {team.season && (
                      <Badge variant="outline">{team.season}</Badge>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1" asChild>
                      <Link href={`/teams/${team.id}`} data-testid={`link-view-team-${team.id}`}>
                        <Users className="mr-1 h-4 w-4" />
                        Roster
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/teams/${team.id}/schedule`}>
                        <Calendar className="h-4 w-4" />
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/messages?team=${team.id}`}>
                        <MessageSquare className="h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Users className="h-16 w-16 text-muted-foreground/50" />
            <h3 className="mt-4 text-lg font-semibold">No Teams Yet</h3>
            <p className="mt-1 text-center text-muted-foreground max-w-sm">
              {organizations && organizations.length > 0
                ? "Create your first team to start managing players and events."
                : "Create an organization first, then add teams to it."}
            </p>
            {hasAdminRole && (
              organizations && organizations.length > 0 ? (
                <Button className="mt-6" onClick={() => setIsCreateOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Create Your First Team
                </Button>
              ) : (
                <Button className="mt-6" asChild>
                  <Link href="/organizations">
                    <Plus className="mr-2 h-4 w-4" />
                    Create an Organization First
                  </Link>
                </Button>
              )
            )}
          </CardContent>
        </Card>
      )}
      <UpgradePlanDialog
        open={upgradeDialog.open}
        onOpenChange={(open) => setUpgradeDialog(prev => ({ ...prev, open }))}
        currentTier={upgradeDialog.tier}
        resourceType="team"
        currentCount={upgradeDialog.currentCount}
        limit={upgradeDialog.limit}
      />
    </div>
  );
}
