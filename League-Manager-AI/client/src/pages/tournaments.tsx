import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Trophy, Calendar, MapPin, Users, Search, Plus, ChevronRight, Globe, Loader2, DollarSign, Compass, CheckCircle2, Sparkles, AlertCircle, ExternalLink } from "lucide-react";
import { format } from "date-fns";
import { Link, useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Tournament, Team, TournamentTeam } from "@shared/schema";

type TournamentWithTeams = Tournament & { teams?: (TournamentTeam & { team?: Team })[] };

interface NearbyTournament {
  name: string;
  sport: string;
  location: string;
  startDate: string;
  endDate: string;
  description: string;
  estimatedTeams: number;
  entryFee: string;
  ageGroups: string[];
  format: string;
  registrationUrl?: string | null;
}

function safeDateFormat(dateStr: string, fmt: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return format(d, fmt);
  } catch {
    return dateStr;
  }
}

export default function Tournaments() {
  const [sportFilter, setSportFilter] = useState<string>("");
  const [createOpen, setCreateOpen] = useState(false);
  const [formName, setFormName] = useState("");
  const [formSport, setFormSport] = useState("");
  const [formLocation, setFormLocation] = useState("");
  const [formStartDate, setFormStartDate] = useState("");
  const [formEndDate, setFormEndDate] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formEntryFee, setFormEntryFee] = useState("");
  const [formAgeGroups, setFormAgeGroups] = useState("");
  const [formFormat, setFormFormat] = useState("single_elimination");
  const [formMaxTeams, setFormMaxTeams] = useState("");
  const { toast } = useToast();

  const [searchSport, setSearchSport] = useState<string>("");
  const [searchLocation, setSearchLocation] = useState("");
  const [searchAgeGroup, setSearchAgeGroup] = useState("");
  const [searchMonth, setSearchMonth] = useState<string>("");
  const [searchYear, setSearchYear] = useState<string>("");
  const [nearbyResults, setNearbyResults] = useState<NearbyTournament[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);

  const apiUrl = sportFilter
    ? `/api/tournaments?sport=${encodeURIComponent(sportFilter)}`
    : "/api/tournaments";

  const { data: tournaments, isLoading } = useQuery<TournamentWithTeams[]>({
    queryKey: ["/api/tournaments", sportFilter || "all"],
    queryFn: async () => {
      const res = await fetch(apiUrl, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch tournaments");
      return res.json();
    },
  });

  const { data: sports } = useQuery<string[]>({
    queryKey: ["/api/sports"],
  });

  const { data: teams } = useQuery<Team[]>({
    queryKey: ["/api/teams"],
  });

  const uniqueTeamSports = [...new Set(teams?.map(t => t.sport) || [])];
  const uniqueAgeGroups = [...new Set(teams?.map(t => t.ageGroup).filter(Boolean) || [])];

  const searchMutation = useMutation({
    mutationFn: async (params: { sport: string; location: string; ageGroup?: string; month?: string; year?: string }) => {
      const res = await apiRequest("POST", "/api/tournaments/search-nearby", params);
      return res.json();
    },
    onSuccess: (data) => {
      setNearbyResults(data);
      setHasSearched(true);
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    },
    onError: () => {
      setNearbyResults([]);
      setHasSearched(true);
      toast({ title: "Search failed", description: "Could not find nearby tournaments. Please try again.", variant: "destructive" });
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiRequest("POST", "/api/tournaments", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tournaments"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sports"] });
      toast({ title: "Tournament created" });
      setCreateOpen(false);
      resetForm();
    },
    onError: () => {
      toast({ title: "Failed to create tournament", variant: "destructive" });
    },
  });

  const resetForm = () => {
    setFormName(""); setFormSport(""); setFormLocation("");
    setFormStartDate(""); setFormEndDate(""); setFormNotes("");
    setFormDescription(""); setFormEntryFee(""); setFormAgeGroups("");
    setFormFormat("single_elimination"); setFormMaxTeams("");
  };

  const handleCreate = () => {
    if (!formName || !formStartDate || !formEndDate) {
      toast({ title: "Please fill in required fields", variant: "destructive" });
      return;
    }
    createMutation.mutate({
      name: formName,
      sport: formSport || null,
      location: formLocation || null,
      startDate: formStartDate,
      endDate: formEndDate,
      notes: formNotes || null,
      description: formDescription || null,
      entryFee: formEntryFee || null,
      ageGroups: formAgeGroups || null,
      format: formFormat,
      maxTeams: formMaxTeams ? parseInt(formMaxTeams) : null,
    });
  };

  const handleSearch = () => {
    if (!searchSport || !searchLocation) {
      toast({ title: "Please select a sport and enter your location", variant: "destructive" });
      return;
    }
    searchMutation.mutate({
      sport: searchSport,
      location: searchLocation,
      ageGroup: searchAgeGroup && searchAgeGroup !== "all" ? searchAgeGroup : undefined,
      month: searchMonth && searchMonth !== "any" ? searchMonth : undefined,
      year: searchYear && searchYear !== "any" ? searchYear : undefined,
    });
  };

  const isUpcoming = (date: string | Date) => new Date(date) > new Date();

  const upcomingTournaments = tournaments?.filter(t => isUpcoming(t.endDate)) || [];
  const pastTournaments = tournaments?.filter(t => !isUpcoming(t.endDate)) || [];

  return (
    <div className="flex flex-col gap-3 sm:gap-6 p-3 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold" data-testid="text-page-title">Tournaments</h1>
          <p className="text-muted-foreground">
            Discover nearby tournaments or manage your own.
          </p>
        </div>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button data-testid="button-create-tournament">
              <Plus className="mr-2 h-4 w-4" />
              Create Tournament
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Tournament</DialogTitle>
            </DialogHeader>
            <div className="flex flex-col gap-4 mt-2">
              <div>
                <Label htmlFor="tournament-name">Name *</Label>
                <Input
                  id="tournament-name"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Tournament name"
                  data-testid="input-tournament-name"
                />
              </div>
              <div>
                <Label htmlFor="tournament-sport">Sport</Label>
                <Select value={formSport} onValueChange={setFormSport}>
                  <SelectTrigger data-testid="select-tournament-sport">
                    <SelectValue placeholder="Select sport" />
                  </SelectTrigger>
                  <SelectContent>
                    {(sports || []).map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="tournament-location">Location</Label>
                <Input
                  id="tournament-location"
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder="Venue or city"
                  data-testid="input-tournament-location"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="tournament-start">Start Date *</Label>
                  <Input
                    id="tournament-start"
                    type="date"
                    value={formStartDate}
                    onChange={(e) => setFormStartDate(e.target.value)}
                    data-testid="input-tournament-start"
                  />
                </div>
                <div>
                  <Label htmlFor="tournament-end">End Date *</Label>
                  <Input
                    id="tournament-end"
                    type="date"
                    value={formEndDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    data-testid="input-tournament-end"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="tournament-description">Description</Label>
                <Textarea
                  id="tournament-description"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Tournament description..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Format</Label>
                  <Select value={formFormat} onValueChange={setFormFormat}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="single_elimination">Single Elimination</SelectItem>
                      <SelectItem value="double_elimination">Double Elimination</SelectItem>
                      <SelectItem value="round_robin">Round Robin</SelectItem>
                      <SelectItem value="pool_play">Pool Play</SelectItem>
                      <SelectItem value="custom">Custom</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Max Teams</Label>
                  <Input type="number" min="2" value={formMaxTeams} onChange={(e) => setFormMaxTeams(e.target.value)} placeholder="e.g. 16" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Entry Fee</Label>
                  <Input value={formEntryFee} onChange={(e) => setFormEntryFee(e.target.value)} placeholder="e.g. $350" />
                </div>
                <div>
                  <Label>Age Groups</Label>
                  <Input value={formAgeGroups} onChange={(e) => setFormAgeGroups(e.target.value)} placeholder="e.g. 10U, 12U, 14U" />
                </div>
              </div>
              <div>
                <Label htmlFor="tournament-notes">Notes</Label>
                <Textarea
                  id="tournament-notes"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Additional details..."
                  data-testid="input-tournament-notes"
                />
              </div>
              <Button
                onClick={handleCreate}
                disabled={createMutation.isPending}
                data-testid="button-submit-tournament"
              >
                {createMutation.isPending ? "Creating..." : "Create Tournament"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Tabs defaultValue="find-nearby" className="w-full">
        <TabsList className="w-full sm:w-auto overflow-x-auto">
          <TabsTrigger value="find-nearby">
            <Compass className="mr-2 h-4 w-4" />
            Find Nearby
          </TabsTrigger>
          <TabsTrigger value="my-tournaments">
            <Trophy className="mr-2 h-4 w-4" />
            My Tournaments
          </TabsTrigger>
        </TabsList>

        <TabsContent value="find-nearby" className="mt-4 space-y-6">
          <Card className="border-2 border-primary/20 bg-gradient-to-br from-primary/5 to-background">
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <div className="rounded-full bg-primary/10 p-2">
                  <Sparkles className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-lg">AI Tournament Finder</CardTitle>
                  <CardDescription className="text-sm">
                    Search by city, state, or zip code to discover upcoming tournaments near you
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="search-sport" className="text-sm font-medium mb-1.5 block">Sport *</Label>
                    <Select value={searchSport} onValueChange={setSearchSport}>
                      <SelectTrigger id="search-sport" data-testid="select-search-sport" className="h-11">
                        <SelectValue placeholder="Choose a sport..." />
                      </SelectTrigger>
                      <SelectContent>
                        {uniqueTeamSports.length > 0 && (
                          <>
                            <SelectItem value="_header_teams" disabled className="text-xs text-muted-foreground font-semibold">Your Team Sports</SelectItem>
                            {uniqueTeamSports.map((sport) => (
                              <SelectItem key={sport} value={sport}>{sport}</SelectItem>
                            ))}
                          </>
                        )}
                        {(sports || []).filter(s => !uniqueTeamSports.includes(s)).length > 0 && (
                          <>
                            {uniqueTeamSports.length > 0 && (
                              <SelectItem value="_header_other" disabled className="text-xs text-muted-foreground font-semibold mt-1">Other Sports</SelectItem>
                            )}
                            {(sports || []).filter(s => !uniqueTeamSports.includes(s)).map((sport) => (
                              <SelectItem key={sport} value={sport}>{sport}</SelectItem>
                            ))}
                          </>
                        )}
                        {uniqueTeamSports.length === 0 && (!sports || sports.length === 0) && (
                          <>
                            <SelectItem value="Soccer">Soccer</SelectItem>
                            <SelectItem value="Basketball">Basketball</SelectItem>
                            <SelectItem value="Baseball">Baseball</SelectItem>
                            <SelectItem value="Football">Football</SelectItem>
                            <SelectItem value="Hockey">Hockey</SelectItem>
                            <SelectItem value="Volleyball">Volleyball</SelectItem>
                            <SelectItem value="Tennis">Tennis</SelectItem>
                            <SelectItem value="Swimming">Swimming</SelectItem>
                            <SelectItem value="Lacrosse">Lacrosse</SelectItem>
                            <SelectItem value="Softball">Softball</SelectItem>
                          </>
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="search-location" className="text-sm font-medium mb-1.5 block">City, State, or Zip Code *</Label>
                    <Input
                      id="search-location"
                      value={searchLocation}
                      onChange={(e) => setSearchLocation(e.target.value)}
                      placeholder="e.g. Denver, CO or Texas or 80202"
                      data-testid="input-search-location"
                      onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                      className="h-11"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {["Denver, CO", "Texas", "California", "New York", "Florida", "Chicago, IL"].map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => setSearchLocation(loc)}
                          className="text-xs px-2 py-1 rounded-full border border-border bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {loc}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {uniqueAgeGroups.length > 0 && (
                    <div>
                      <Label htmlFor="search-age" className="text-sm font-medium mb-1.5 block">Age Group (optional)</Label>
                      <Select value={searchAgeGroup} onValueChange={setSearchAgeGroup}>
                        <SelectTrigger id="search-age" data-testid="select-search-age" className="h-11">
                          <SelectValue placeholder="Any age group" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Any Age</SelectItem>
                          {uniqueAgeGroups.map((ag) => (
                            <SelectItem key={ag!} value={ag!}>{ag}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <div>
                    <Label htmlFor="search-month" className="text-sm font-medium mb-1.5 block">Month (optional)</Label>
                    <Select value={searchMonth} onValueChange={setSearchMonth}>
                      <SelectTrigger id="search-month" className="h-11">
                        <SelectValue placeholder="Any month" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Any Month</SelectItem>
                        {["January","February","March","April","May","June","July","August","September","October","November","December"].map((m) => (
                          <SelectItem key={m} value={m}>{m}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="search-year" className="text-sm font-medium mb-1.5 block">Year (optional)</Label>
                    <Select value={searchYear} onValueChange={setSearchYear}>
                      <SelectTrigger id="search-year" className="h-11">
                        <SelectValue placeholder="Any year" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Any Year</SelectItem>
                        {[new Date().getFullYear(), new Date().getFullYear() + 1].map((y) => (
                          <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <Button
                  onClick={handleSearch}
                  disabled={searchMutation.isPending || !searchSport || !searchLocation}
                  size="lg"
                  className="w-full sm:w-auto"
                  data-testid="button-search-nearby"
                >
                  {searchMutation.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Searching...
                    </>
                  ) : (
                    <>
                      <Search className="mr-2 h-4 w-4" />
                      Find Tournaments
                    </>
                  )}
                </Button>
                {!searchSport && !searchLocation && (
                  <p className="text-xs text-muted-foreground">
                    Select a sport and enter your city to get started
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {searchMutation.isPending && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-4 rounded-lg bg-primary/5 border border-primary/20">
                <Loader2 className="h-5 w-5 animate-spin text-primary shrink-0" />
                <div>
                  <p className="font-medium text-sm">Searching the web for {searchSport} tournaments near {searchLocation}...</p>
                  <p className="text-xs text-muted-foreground mt-0.5">This usually takes 10-15 seconds</p>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <Card key={i} className="animate-pulse">
                    <CardHeader className="pb-2">
                      <Skeleton className="h-5 w-3/4" />
                      <Skeleton className="h-4 w-1/2 mt-1" />
                    </CardHeader>
                    <CardContent>
                      <Skeleton className="h-4 w-full mb-2" />
                      <Skeleton className="h-4 w-2/3 mb-2" />
                      <Skeleton className="h-4 w-1/2" />
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}

          <div ref={resultsRef}>
            {!searchMutation.isPending && hasSearched && nearbyResults.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center gap-3 p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <p className="font-semibold text-sm text-emerald-800 dark:text-emerald-200">
                      Found {nearbyResults.length} {searchSport} tournament{nearbyResults.length !== 1 ? "s" : ""} near {searchLocation}
                    </p>
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5">
                      AI-generated suggestions based on your criteria
                    </p>
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {nearbyResults.map((t, idx) => (
                    <NearbyTournamentCard key={idx} tournament={t} teams={teams || []} />
                  ))}
                </div>
              </div>
            )}

            {!searchMutation.isPending && searchMutation.isError && (
              <Card className="border-destructive/50 bg-destructive/5">
                <CardContent className="flex items-start gap-3 py-6">
                  <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-sm">Search failed</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Something went wrong. Please try again.
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            {!searchMutation.isPending && !searchMutation.isError && hasSearched && nearbyResults.length === 0 && (
              <Card className="border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20">
                <CardContent className="flex items-start gap-3 py-6">
                  <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-sm">No tournaments found</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      We couldn't find {searchSport} tournaments near {searchLocation}. Try a different location or sport.
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {!hasSearched && !searchMutation.isPending && (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                <div className="rounded-full bg-muted p-4 mb-4">
                  <Compass className="h-10 w-10 text-muted-foreground/50" />
                </div>
                <h3 className="font-semibold text-lg">Find Your Next Tournament</h3>
                <p className="mt-2 text-muted-foreground max-w-sm">
                  Choose your sport, enter a city name, state, or zip code above, then click "Find Tournaments" to see what's happening near you.
                </p>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="my-tournaments" className="mt-4">
          <Card className="mb-6">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Search className="h-5 w-5" />
                Filter by Sport
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={sportFilter === "" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setSportFilter("")}
                  data-testid="button-filter-all"
                >
                  All Sports
                </Button>
                {(sports || []).map((sport) => (
                  <Button
                    key={sport}
                    variant={sportFilter === sport ? "default" : "outline"}
                    size="sm"
                    onClick={() => setSportFilter(sport)}
                    data-testid={`button-filter-${sport.toLowerCase().replace(/\s+/g, "-")}`}
                  >
                    {sport}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-32 w-full" />
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              <div>
                <h2 className="text-xl font-semibold mb-3" data-testid="text-upcoming-header">
                  Upcoming Tournaments ({upcomingTournaments.length})
                </h2>
                {upcomingTournaments.length > 0 ? (
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {upcomingTournaments.map((tournament) => (
                      <TournamentCard key={tournament.id} tournament={tournament} />
                    ))}
                  </div>
                ) : (
                  <Card>
                    <CardContent className="flex flex-col items-center justify-center py-8 text-center">
                      <Trophy className="h-12 w-12 text-muted-foreground/50" />
                      <p className="mt-2 text-muted-foreground">
                        {sportFilter ? `No upcoming ${sportFilter} tournaments` : "No upcoming tournaments"}
                      </p>
                    </CardContent>
                  </Card>
                )}
              </div>

              {pastTournaments.length > 0 && (
                <div>
                  <h2 className="text-xl font-semibold mb-3" data-testid="text-past-header">
                    Past Tournaments ({pastTournaments.length})
                  </h2>
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {pastTournaments.map((tournament) => (
                      <TournamentCard key={tournament.id} tournament={tournament} isPast />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function NearbyTournamentCard({ tournament, teams }: { tournament: NearbyTournament; teams: Team[] }) {
  const [trackOpen, setTrackOpen] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState<string>("");
  const { toast } = useToast();
  const [, navigate] = useLocation();

  const importMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiRequest("POST", "/api/tournaments/import", data);
      return res.json();
    },
    onSuccess: (created: Tournament) => {
      queryClient.invalidateQueries({ queryKey: ["/api/tournaments"] });
      toast({ title: "Tournament added", description: "You can now track this tournament in your dashboard." });
      setTrackOpen(false);
      navigate(`/tournaments/${created.id}`);
    },
    onError: () => {
      toast({ title: "Failed to import tournament", variant: "destructive" });
    },
  });

  const handleTrack = () => {
    const formatMap: Record<string, string> = {
      "Single Elimination": "single_elimination",
      "Double Elimination": "double_elimination",
      "Round Robin": "round_robin",
      "Pool Play": "pool_play",
    };
    importMutation.mutate({
      name: tournament.name,
      sport: tournament.sport,
      location: tournament.location,
      startDate: tournament.startDate,
      endDate: tournament.endDate,
      description: tournament.description,
      entryFee: tournament.entryFee,
      ageGroups: tournament.ageGroups?.join(", ") || "",
      format: formatMap[tournament.format] || "custom",
      teamId: selectedTeamId && selectedTeamId !== "none" ? selectedTeamId : undefined,
      externalUrl: tournament.registrationUrl || undefined,
    });
  };

  return (
    <Card className="hover-elevate h-full flex flex-col" data-testid="nearby-tournament-card">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-base line-clamp-2">{tournament.name}</CardTitle>
          <Badge variant="default" className="shrink-0 bg-emerald-600 hover:bg-emerald-700">
            {tournament.format}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-1">
          <Badge variant="outline" className="w-fit">{tournament.sport}</Badge>
          {tournament.ageGroups?.slice(0, 3).map((ag) => (
            <Badge key={ag} variant="secondary" className="text-xs">{ag}</Badge>
          ))}
          {tournament.ageGroups?.length > 3 && (
            <Badge variant="secondary" className="text-xs">+{tournament.ageGroups.length - 3}</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col">
        <p className="text-sm text-muted-foreground line-clamp-2 mb-3">{tournament.description}</p>
        <div className="flex flex-col gap-1.5 text-sm text-muted-foreground mt-auto">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span>
              {safeDateFormat(tournament.startDate, "MMM d")} - {safeDateFormat(tournament.endDate, "MMM d, yyyy")}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{tournament.location}</span>
          </div>
          {tournament.estimatedTeams > 0 && (
            <div className="flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span>~{tournament.estimatedTeams} teams expected</span>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <DollarSign className="h-3.5 w-3.5 shrink-0" />
            <span>{tournament.entryFee}</span>
          </div>
        </div>
        <div className="mt-3 pt-3 border-t flex flex-col gap-2">
          {tournament.registrationUrl && (
            <a
              href={tournament.registrationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              View Details & Register
            </a>
          )}
          {!trackOpen ? (
            <Button size="sm" variant="outline" className="w-full" onClick={() => setTrackOpen(true)}>
              <Trophy className="mr-2 h-3.5 w-3.5" />
              Track This Tournament
            </Button>
          ) : (
            <div className="space-y-2">
              <Label className="text-xs">Assign a team (optional)</Label>
              <Select value={selectedTeamId} onValueChange={setSelectedTeamId}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select team..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No team</SelectItem>
                  {teams.map(t => (
                    <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex gap-2">
                <Button size="sm" className="flex-1" onClick={handleTrack} disabled={importMutation.isPending}>
                  {importMutation.isPending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : null}
                  Add & Track
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setTrackOpen(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function TournamentCard({ tournament, isPast }: { tournament: TournamentWithTeams; isPast?: boolean }) {
  const teamCount = tournament.teams?.length || 0;
  const formatLabels: Record<string, string> = {
    single_elimination: "Single Elim",
    double_elimination: "Double Elim",
    round_robin: "Round Robin",
    pool_play: "Pool Play",
    custom: "Custom",
  };

  return (
    <Link href={`/tournaments/${tournament.id}`}>
      <Card className="hover-elevate cursor-pointer h-full" data-testid={`tournament-card-${tournament.id}`}>
        <CardHeader className="pb-2">
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="text-base line-clamp-1">{tournament.name}</CardTitle>
            <Badge variant={isPast ? "secondary" : "default"} className="shrink-0">
              {tournament.status === "in_progress" ? "In Progress" : isPast ? "Completed" : "Upcoming"}
            </Badge>
          </div>
          <div className="flex flex-wrap gap-1">
            {tournament.sport && <Badge variant="outline" className="w-fit">{tournament.sport}</Badge>}
            {tournament.format && <Badge variant="secondary" className="w-fit text-xs">{formatLabels[tournament.format] || tournament.format}</Badge>}
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2 text-sm text-muted-foreground">
            <div className="flex items-center gap-1">
              <Calendar className="h-4 w-4 shrink-0" />
              <span>
                {format(new Date(tournament.startDate), "MMM d")} - {format(new Date(tournament.endDate), "MMM d, yyyy")}
              </span>
            </div>
            {tournament.location && (
              <div className="flex items-center gap-1">
                <MapPin className="h-4 w-4 shrink-0" />
                <span className="truncate">{tournament.location}</span>
              </div>
            )}
            <div className="flex items-center gap-1">
              <Users className="h-4 w-4 shrink-0" />
              <span>{teamCount} {teamCount === 1 ? "team" : "teams"} registered</span>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-end text-sm text-primary">
            View Details <ChevronRight className="h-4 w-4 ml-1" />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
