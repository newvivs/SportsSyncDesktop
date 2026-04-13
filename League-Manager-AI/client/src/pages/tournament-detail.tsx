import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRoute } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Trophy, Calendar, MapPin, Users, Plus, ArrowLeft, Clock, Trash2, GitBranch, BarChart3, Edit, ExternalLink } from "lucide-react";
import { format } from "date-fns";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Tournament, Team, TournamentTeam, Event, BracketGame, PlayerStat, User } from "@shared/schema";

type TournamentDetail = Tournament & {
  teams?: (TournamentTeam & { team?: Team })[];
  games?: Event[];
};

export default function TournamentDetailPage() {
  const [, params] = useRoute("/tournaments/:id");
  const tournamentId = params?.id ? parseInt(params.id) : null;
  const { toast } = useToast();

  const [addTeamOpen, setAddTeamOpen] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [addGameOpen, setAddGameOpen] = useState(false);
  const [gameTeamId, setGameTeamId] = useState("");
  const [gameOpponent, setGameOpponent] = useState("");
  const [gameTitle, setGameTitle] = useState("");
  const [gameDate, setGameDate] = useState("");
  const [gameStartTime, setGameStartTime] = useState("09:00");
  const [gameEndTime, setGameEndTime] = useState("11:00");
  const [gameLocation, setGameLocation] = useState("");

  const { data: tournament, isLoading } = useQuery<TournamentDetail>({
    queryKey: ["/api/tournaments", tournamentId],
    enabled: !!tournamentId,
  });

  const { data: allTeams } = useQuery<Team[]>({
    queryKey: ["/api/teams"],
  });

  const { data: bracketGames } = useQuery<BracketGame[]>({
    queryKey: ["/api/tournaments", tournamentId, "bracket"],
    queryFn: async () => {
      const res = await fetch(`/api/tournaments/${tournamentId}/bracket`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    enabled: !!tournamentId,
  });

  const { data: playerStats } = useQuery<(PlayerStat & { player?: User })[]>({
    queryKey: ["/api/tournaments", tournamentId, "stats"],
    queryFn: async () => {
      const res = await fetch(`/api/tournaments/${tournamentId}/stats`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    enabled: !!tournamentId,
  });

  const registeredTeamIds = new Set(tournament?.teams?.map(t => t.teamId) || []);
  const availableTeams = (allTeams || []).filter(t => !registeredTeamIds.has(t.id));

  const addTeamMutation = useMutation({
    mutationFn: async (teamId: number) => {
      const res = await apiRequest("POST", `/api/tournaments/${tournamentId}/teams`, { teamId });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tournaments", tournamentId] });
      toast({ title: "Team added to tournament" });
      setAddTeamOpen(false);
      setSelectedTeamId("");
    },
    onError: () => {
      toast({ title: "Failed to add team", variant: "destructive" });
    },
  });

  const removeTeamMutation = useMutation({
    mutationFn: async (teamId: number) => {
      const res = await apiRequest("DELETE", `/api/tournaments/${tournamentId}/teams/${teamId}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tournaments", tournamentId] });
      toast({ title: "Team removed from tournament" });
    },
  });

  const addGameMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiRequest("POST", `/api/tournaments/${tournamentId}/games`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tournaments", tournamentId] });
      toast({ title: "Game scheduled" });
      setAddGameOpen(false);
      resetGameForm();
    },
  });

  const generateBracketMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/tournaments/${tournamentId}/bracket/generate`, {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tournaments", tournamentId, "bracket"] });
      toast({ title: "Bracket generated" });
    },
    onError: (err: any) => {
      toast({ title: "Failed to generate bracket", description: err.message, variant: "destructive" });
    },
  });

  const resetGameForm = () => {
    setGameTeamId(""); setGameOpponent(""); setGameTitle(""); setGameDate("");
    setGameStartTime("09:00"); setGameEndTime("11:00"); setGameLocation("");
  };

  const handleAddGame = () => {
    if (!gameTeamId || !gameDate || !gameStartTime || !gameEndTime) {
      toast({ title: "Please fill in required fields", variant: "destructive" });
      return;
    }
    addGameMutation.mutate({
      teamId: parseInt(gameTeamId),
      opponent: gameOpponent || null,
      title: gameTitle || null,
      startTime: `${gameDate}T${gameStartTime}:00`,
      endTime: `${gameDate}T${gameEndTime}:00`,
      location: gameLocation || null,
    });
  };

  if (isLoading || !tournament) {
    return (
      <div className="flex flex-col gap-3 sm:gap-6 p-3 sm:p-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const isUpcoming = new Date(tournament.endDate) > new Date();
  const games = tournament.games || [];

  const formatLabel: Record<string, string> = {
    single_elimination: "Single Elimination",
    double_elimination: "Double Elimination",
    round_robin: "Round Robin",
    pool_play: "Pool Play",
    custom: "Custom",
  };

  const getTeamName = (teamId: number | null) => {
    if (!teamId) return "TBD";
    const entry = tournament.teams?.find(t => t.teamId === teamId);
    return entry?.team?.name || allTeams?.find(t => t.id === teamId)?.name || "Unknown";
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-6 p-3 sm:p-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/tournaments" data-testid="button-back">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold" data-testid="text-tournament-name">{tournament.name}</h1>
            <Badge variant={isUpcoming ? "default" : "secondary"}>
              {tournament.status === "in_progress" ? "In Progress" : isUpcoming ? "Upcoming" : "Completed"}
            </Badge>
            {tournament.sport && <Badge variant="outline">{tournament.sport}</Badge>}
            {tournament.format && <Badge variant="secondary">{formatLabel[tournament.format] || tournament.format}</Badge>}
          </div>
          <div className="flex flex-wrap gap-4 mt-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <Calendar className="h-4 w-4" />
              {format(new Date(tournament.startDate), "MMM d")} - {format(new Date(tournament.endDate), "MMM d, yyyy")}
            </span>
            {tournament.location && (
              <span className="flex items-center gap-1">
                <MapPin className="h-4 w-4" />
                {tournament.location}
              </span>
            )}
            {tournament.entryFee && (
              <span className="flex items-center gap-1">Entry: {tournament.entryFee}</span>
            )}
          </div>
        </div>
      </div>

      {(tournament.notes || tournament.description) && (
        <Card>
          <CardContent className="pt-4">
            <p className="text-sm text-muted-foreground">{tournament.description || tournament.notes}</p>
          </CardContent>
        </Card>
      )}

      {tournament.externalUrl && (
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="flex items-center justify-between gap-4 py-4">
            <div>
              <p className="font-medium text-sm">This tournament is managed by an external organizer</p>
              <p className="text-xs text-muted-foreground mt-0.5">Brackets, schedules, and registration are on the organizer's site</p>
            </div>
            <a href={tournament.externalUrl} target="_blank" rel="noopener noreferrer">
              <Button size="sm" className="shrink-0">
                <ExternalLink className="mr-2 h-4 w-4" />
                View on Organizer Site
              </Button>
            </a>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue={tournament.externalUrl ? "overview" : "teams"} className="w-full">
        <TabsList className="w-full sm:w-auto overflow-x-auto">
          {tournament.externalUrl ? (
            <>
              <TabsTrigger value="overview" className="gap-1.5">
                <Trophy className="h-4 w-4" />
                Overview
              </TabsTrigger>
              <TabsTrigger value="teams" className="gap-1.5">
                <Users className="h-4 w-4" />
                My Teams
              </TabsTrigger>
            </>
          ) : (
            <>
              <TabsTrigger value="teams" className="gap-1.5">
                <Users className="h-4 w-4" />
                Teams
              </TabsTrigger>
              <TabsTrigger value="bracket" className="gap-1.5">
                <GitBranch className="h-4 w-4" />
                Bracket
              </TabsTrigger>
              <TabsTrigger value="schedule" className="gap-1.5">
                <Calendar className="h-4 w-4" />
                Schedule
              </TabsTrigger>
              <TabsTrigger value="stats" className="gap-1.5">
                <BarChart3 className="h-4 w-4" />
                Stats
              </TabsTrigger>
            </>
          )}
        </TabsList>

        {tournament.externalUrl && (
          <TabsContent value="overview" className="mt-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Calendar className="h-4 w-4" />
                    Tournament Info
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {tournament.sport && (
                    <div className="flex justify-between"><span className="text-muted-foreground">Sport</span><span className="font-medium">{tournament.sport}</span></div>
                  )}
                  {tournament.format && (
                    <div className="flex justify-between"><span className="text-muted-foreground">Format</span><span className="font-medium capitalize">{tournament.format.replace(/_/g, " ")}</span></div>
                  )}
                  {tournament.entryFee && (
                    <div className="flex justify-between"><span className="text-muted-foreground">Entry Fee</span><span className="font-medium">{tournament.entryFee}</span></div>
                  )}
                  {tournament.ageGroups && (
                    <div className="flex justify-between"><span className="text-muted-foreground">Age Groups</span><span className="font-medium">{tournament.ageGroups}</span></div>
                  )}
                  {tournament.maxTeams && (
                    <div className="flex justify-between"><span className="text-muted-foreground">Max Teams</span><span className="font-medium">{tournament.maxTeams}</span></div>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <GitBranch className="h-4 w-4" />
                    Brackets & Schedule
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col items-center justify-center py-6 text-center">
                  <ExternalLink className="h-10 w-10 text-muted-foreground/40 mb-3" />
                  <p className="text-sm text-muted-foreground mb-3">
                    Brackets and schedules are managed by the tournament organizer
                  </p>
                  <a href={tournament.externalUrl} target="_blank" rel="noopener noreferrer">
                    <Button size="sm" variant="outline">
                      <ExternalLink className="mr-2 h-3.5 w-3.5" />
                      View Brackets & Schedule
                    </Button>
                  </a>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        )}

        <TabsContent value="teams" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Users className="h-5 w-5" />
                {tournament.externalUrl ? "My Teams" : "Teams"} ({tournament.teams?.length || 0})
              </CardTitle>
              <Dialog open={addTeamOpen} onOpenChange={setAddTeamOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" data-testid="button-add-team">
                    <Plus className="mr-1 h-4 w-4" /> Add Team
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>Add Team to Tournament</DialogTitle></DialogHeader>
                  <div className="flex flex-col gap-4 mt-2">
                    <div>
                      <Label>Select Team</Label>
                      <Select value={selectedTeamId} onValueChange={setSelectedTeamId}>
                        <SelectTrigger><SelectValue placeholder="Choose a team" /></SelectTrigger>
                        <SelectContent>
                          {availableTeams.map((team) => (
                            <SelectItem key={team.id} value={String(team.id)}>{team.name} ({team.sport})</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button onClick={() => selectedTeamId && addTeamMutation.mutate(parseInt(selectedTeamId))} disabled={!selectedTeamId || addTeamMutation.isPending}>
                      {addTeamMutation.isPending ? "Adding..." : "Add Team"}
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </CardHeader>
            <CardContent>
              {(tournament.teams?.length || 0) > 0 ? (
                <div className="space-y-2">
                  {tournament.teams!.map((entry) => (
                    <div key={entry.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 text-primary font-semibold text-sm shrink-0">
                          {entry.seed || "-"}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium truncate">{entry.team?.name || "Unknown"}</p>
                          <p className="text-xs text-muted-foreground">{entry.team?.sport}</p>
                        </div>
                      </div>
                      <Button variant="ghost" size="icon" onClick={() => removeTeamMutation.mutate(entry.teamId)}>
                        <Trash2 className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Users className="h-10 w-10 text-muted-foreground/50" />
                  <p className="mt-2 text-sm text-muted-foreground">No teams registered yet</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="bracket" className="mt-4">
          <BracketTab
            tournamentId={tournamentId!}
            bracketGames={bracketGames || []}
            teams={tournament.teams || []}
            format={tournament.format || "single_elimination"}
            teamCount={tournament.teams?.length || 0}
            onGenerate={() => generateBracketMutation.mutate()}
            isGenerating={generateBracketMutation.isPending}
          />
        </TabsContent>

        <TabsContent value="schedule" className="mt-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Trophy className="h-5 w-5" />
                Schedule ({games.length} games)
              </CardTitle>
              <Dialog open={addGameOpen} onOpenChange={setAddGameOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" disabled={(tournament.teams?.length || 0) === 0}>
                    <Plus className="mr-1 h-4 w-4" /> Add Game
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>Schedule Tournament Game</DialogTitle></DialogHeader>
                  <div className="flex flex-col gap-4 mt-2">
                    <div>
                      <Label>Home Team *</Label>
                      <Select value={gameTeamId} onValueChange={setGameTeamId}>
                        <SelectTrigger><SelectValue placeholder="Select home team" /></SelectTrigger>
                        <SelectContent>
                          {(tournament.teams || []).map((entry) => (
                            <SelectItem key={entry.teamId} value={String(entry.teamId)}>{entry.team?.name || `Team ${entry.teamId}`}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Opponent</Label>
                      <Select value={gameOpponent} onValueChange={setGameOpponent}>
                        <SelectTrigger><SelectValue placeholder="Select opponent (optional)" /></SelectTrigger>
                        <SelectContent>
                          {(tournament.teams || []).filter(e => String(e.teamId) !== gameTeamId).map((entry) => (
                            <SelectItem key={entry.teamId} value={entry.team?.name || `Team ${entry.teamId}`}>{entry.team?.name || `Team ${entry.teamId}`}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Game Title</Label>
                      <Input value={gameTitle} onChange={(e) => setGameTitle(e.target.value)} placeholder={`${tournament.name} - Game`} />
                    </div>
                    <div>
                      <Label>Date *</Label>
                      <Input type="date" value={gameDate} onChange={(e) => setGameDate(e.target.value)} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><Label>Start Time *</Label><Input type="time" value={gameStartTime} onChange={(e) => setGameStartTime(e.target.value)} /></div>
                      <div><Label>End Time *</Label><Input type="time" value={gameEndTime} onChange={(e) => setGameEndTime(e.target.value)} /></div>
                    </div>
                    <div>
                      <Label>Location</Label>
                      <Input value={gameLocation} onChange={(e) => setGameLocation(e.target.value)} placeholder={tournament.location || "Game location"} />
                    </div>
                    <Button onClick={handleAddGame} disabled={addGameMutation.isPending}>
                      {addGameMutation.isPending ? "Scheduling..." : "Schedule Game"}
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </CardHeader>
            <CardContent>
              {games.length > 0 ? (
                <div className="space-y-2">
                  {games.map((game) => (
                    <GameCard key={game.id} game={game} getTeamName={(id) => getTeamName(id)} />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Trophy className="h-10 w-10 text-muted-foreground/50" />
                  <p className="mt-2 text-sm text-muted-foreground">No games scheduled yet</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="stats" className="mt-4">
          <StatsTab
            tournamentId={tournamentId!}
            stats={playerStats || []}
            teams={tournament.teams || []}
            bracketGames={bracketGames || []}
            sport={tournament.sport || "General"}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function BracketTab({ tournamentId, bracketGames, teams, format, teamCount, onGenerate, isGenerating }: {
  tournamentId: number;
  bracketGames: BracketGame[];
  teams: (TournamentTeam & { team?: Team })[];
  format: string;
  teamCount: number;
  onGenerate: () => void;
  isGenerating: boolean;
}) {
  const { toast } = useToast();
  const [scoreGameId, setScoreGameId] = useState<number | null>(null);
  const [homeScore, setHomeScore] = useState("");
  const [awayScore, setAwayScore] = useState("");

  const updateScoreMutation = useMutation({
    mutationFn: async ({ id, homeScore, awayScore }: { id: number; homeScore: number; awayScore: number }) => {
      const res = await apiRequest("PATCH", `/api/bracket-games/${id}/score`, { homeScore, awayScore });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tournaments", tournamentId, "bracket"] });
      toast({ title: "Score updated" });
      setScoreGameId(null);
      setHomeScore("");
      setAwayScore("");
    },
  });

  const getTeamName = (teamId: number | null) => {
    if (!teamId) return "TBD";
    const entry = teams.find(t => t.teamId === teamId);
    return entry?.team?.name || "Unknown";
  };

  const formatLabels: Record<string, string> = {
    single_elimination: "Single Elimination",
    double_elimination: "Double Elimination",
    round_robin: "Round Robin",
    pool_play: "Pool Play",
  };

  if (bracketGames.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-12 text-center">
          <GitBranch className="h-12 w-12 text-muted-foreground/40" />
          <h3 className="mt-4 font-semibold text-lg">Generate Bracket</h3>
          <p className="mt-2 text-muted-foreground max-w-sm">
            {teamCount < 2
              ? "Add at least 2 teams to generate a bracket."
              : `Generate a ${formatLabels[format] || format} bracket for ${teamCount} teams.`}
          </p>
          <Button className="mt-4" onClick={onGenerate} disabled={isGenerating || teamCount < 2}>
            {isGenerating ? "Generating..." : "Generate Bracket"}
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (format === "round_robin" || format === "pool_play") {
    const teamIds = [...new Set(teams.map(t => t.teamId))];
    const records: Record<number, { wins: number; losses: number; ties: number; pf: number; pa: number }> = {};
    teamIds.forEach(id => { records[id] = { wins: 0, losses: 0, ties: 0, pf: 0, pa: 0 }; });

    bracketGames.forEach(game => {
      if (game.status === "completed" && game.homeScore !== null && game.awayScore !== null && game.homeTeamId && game.awayTeamId) {
        records[game.homeTeamId].pf += game.homeScore;
        records[game.homeTeamId].pa += game.awayScore;
        records[game.awayTeamId].pf += game.awayScore;
        records[game.awayTeamId].pa += game.homeScore;
        if (game.homeScore > game.awayScore) { records[game.homeTeamId].wins++; records[game.awayTeamId].losses++; }
        else if (game.awayScore > game.homeScore) { records[game.awayTeamId].wins++; records[game.homeTeamId].losses++; }
        else { records[game.homeTeamId].ties++; records[game.awayTeamId].ties++; }
      }
    });

    const sorted = teamIds.sort((a, b) => records[b].wins - records[a].wins || (records[b].pf - records[b].pa) - (records[a].pf - records[a].pa));

    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h3 className="font-semibold text-lg">Round Robin</h3>
          <Button variant="outline" size="sm" onClick={onGenerate} disabled={isGenerating}>Regenerate</Button>
        </div>
        <Card>
          <CardHeader><CardTitle className="text-base">Standings</CardTitle></CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b"><th className="py-2 pr-4 text-left">#</th><th className="py-2 pr-4 text-left">Team</th><th className="py-2 pr-4 text-center">W</th><th className="py-2 pr-4 text-center">L</th><th className="py-2 pr-4 text-center">T</th><th className="py-2 pr-4 text-center">PF</th><th className="py-2 text-center">PA</th></tr></thead>
                <tbody>
                  {sorted.map((id, idx) => (
                    <tr key={id} className="border-b last:border-0">
                      <td className="py-2 pr-4">{idx + 1}</td>
                      <td className="py-2 pr-4 font-medium">{getTeamName(id)}</td>
                      <td className="py-2 pr-4 text-center">{records[id].wins}</td>
                      <td className="py-2 pr-4 text-center">{records[id].losses}</td>
                      <td className="py-2 pr-4 text-center">{records[id].ties}</td>
                      <td className="py-2 pr-4 text-center">{records[id].pf}</td>
                      <td className="py-2 text-center">{records[id].pa}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Games</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-2">
              {bracketGames.map(game => (
                <div key={game.id} className="flex items-center gap-3 border rounded-lg p-3">
                  <div className="flex-1 flex items-center gap-2 min-w-0">
                    <span className={`text-sm font-medium ${game.winnerId === game.homeTeamId ? "text-green-600 dark:text-green-400" : ""}`}>{getTeamName(game.homeTeamId)}</span>
                    {game.status === "completed" ? <span className="font-bold">{game.homeScore} - {game.awayScore}</span> : <span className="text-xs text-muted-foreground">vs</span>}
                    <span className={`text-sm font-medium ${game.winnerId === game.awayTeamId ? "text-green-600 dark:text-green-400" : ""}`}>{getTeamName(game.awayTeamId)}</span>
                  </div>
                  {game.status !== "completed" && (
                    <Button variant="outline" size="sm" onClick={() => { setScoreGameId(game.id); setHomeScore(""); setAwayScore(""); }}>
                      <Edit className="h-3 w-3 mr-1" /> Score
                    </Button>
                  )}
                  {game.status === "completed" && <Badge variant="secondary">Final</Badge>}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        <ScoreDialog
          open={scoreGameId !== null}
          onClose={() => setScoreGameId(null)}
          homeTeam={getTeamName(bracketGames.find(g => g.id === scoreGameId)?.homeTeamId || null)}
          awayTeam={getTeamName(bracketGames.find(g => g.id === scoreGameId)?.awayTeamId || null)}
          homeScore={homeScore}
          awayScore={awayScore}
          onHomeScoreChange={setHomeScore}
          onAwayScoreChange={setAwayScore}
          onSubmit={() => scoreGameId && updateScoreMutation.mutate({ id: scoreGameId, homeScore: parseInt(homeScore), awayScore: parseInt(awayScore) })}
          isPending={updateScoreMutation.isPending}
        />
      </div>
    );
  }

  // Single / Double Elimination bracket
  const maxRound = Math.max(...bracketGames.map(g => g.round));
  const rounds: BracketGame[][] = [];
  for (let r = 1; r <= maxRound; r++) {
    rounds.push(bracketGames.filter(g => g.round === r).sort((a, b) => a.position - b.position));
  }

  const roundLabels = (total: number) => {
    const l: string[] = [];
    for (let r = 1; r <= total; r++) {
      if (r === total) l.push("Finals");
      else if (r === total - 1) l.push("Semifinals");
      else if (r === total - 2) l.push("Quarterfinals");
      else l.push(`Round ${r}`);
    }
    return l;
  };
  const labels = roundLabels(maxRound);

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold text-lg">Bracket</h3>
        <Button variant="outline" size="sm" onClick={onGenerate} disabled={isGenerating}>Regenerate</Button>
      </div>
      <Card>
        <CardContent className="pt-6">
          <div className="overflow-x-auto pb-4">
            <div className="flex gap-4 min-w-max">
              {rounds.map((roundGames, rIdx) => (
                <div key={rIdx} className="flex flex-col min-w-[220px]">
                  <h4 className="text-sm font-semibold text-center mb-3 text-muted-foreground">{labels[rIdx]}</h4>
                  <div className="flex flex-col justify-around flex-1 gap-3" style={{ paddingTop: `${rIdx * 30}px` }}>
                    {roundGames.map((game) => (
                      <div key={game.id} className={`border rounded-lg overflow-hidden ${game.status === "completed" ? "" : "border-dashed"}`}>
                        <div className={`flex items-center justify-between px-3 py-2 text-sm ${game.winnerId === game.homeTeamId ? "bg-green-50 dark:bg-green-950/20" : ""}`}>
                          <span className={`truncate ${game.winnerId === game.homeTeamId ? "font-bold" : ""}`}>{getTeamName(game.homeTeamId)}</span>
                          <span className="font-mono font-bold ml-2">{game.homeScore !== null ? game.homeScore : "-"}</span>
                        </div>
                        <div className="border-t" />
                        <div className={`flex items-center justify-between px-3 py-2 text-sm ${game.winnerId === game.awayTeamId ? "bg-green-50 dark:bg-green-950/20" : ""}`}>
                          <span className={`truncate ${game.winnerId === game.awayTeamId ? "font-bold" : ""}`}>{getTeamName(game.awayTeamId)}</span>
                          <span className="font-mono font-bold ml-2">{game.awayScore !== null ? game.awayScore : "-"}</span>
                        </div>
                        {game.status !== "completed" && game.homeTeamId && game.awayTeamId && (
                          <div className="border-t px-3 py-1.5">
                            <Button variant="ghost" size="sm" className="w-full h-7 text-xs" onClick={() => { setScoreGameId(game.id); setHomeScore(""); setAwayScore(""); }}>
                              Enter Score
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
      <ScoreDialog
        open={scoreGameId !== null}
        onClose={() => setScoreGameId(null)}
        homeTeam={getTeamName(bracketGames.find(g => g.id === scoreGameId)?.homeTeamId || null)}
        awayTeam={getTeamName(bracketGames.find(g => g.id === scoreGameId)?.awayTeamId || null)}
        homeScore={homeScore}
        awayScore={awayScore}
        onHomeScoreChange={setHomeScore}
        onAwayScoreChange={setAwayScore}
        onSubmit={() => scoreGameId && updateScoreMutation.mutate({ id: scoreGameId, homeScore: parseInt(homeScore), awayScore: parseInt(awayScore) })}
        isPending={updateScoreMutation.isPending}
      />
    </div>
  );
}

function ScoreDialog({ open, onClose, homeTeam, awayTeam, homeScore, awayScore, onHomeScoreChange, onAwayScoreChange, onSubmit, isPending }: {
  open: boolean; onClose: () => void;
  homeTeam: string; awayTeam: string;
  homeScore: string; awayScore: string;
  onHomeScoreChange: (v: string) => void; onAwayScoreChange: (v: string) => void;
  onSubmit: () => void; isPending: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Enter Score</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-6 py-4">
          <div className="text-center">
            <p className="font-medium mb-2 truncate">{homeTeam}</p>
            <Input type="number" min="0" value={homeScore} onChange={(e) => onHomeScoreChange(e.target.value)} className="text-center text-2xl h-14" placeholder="0" />
          </div>
          <div className="text-center">
            <p className="font-medium mb-2 truncate">{awayTeam}</p>
            <Input type="number" min="0" value={awayScore} onChange={(e) => onAwayScoreChange(e.target.value)} className="text-center text-2xl h-14" placeholder="0" />
          </div>
        </div>
        <Button onClick={onSubmit} disabled={isPending || !homeScore || !awayScore} className="w-full">
          {isPending ? "Saving..." : "Save Score"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function StatsTab({ tournamentId, stats, teams, bracketGames, sport }: {
  tournamentId: number;
  stats: (PlayerStat & { player?: User })[];
  teams: (TournamentTeam & { team?: Team })[];
  bracketGames: BracketGame[];
  sport: string;
}) {
  const { toast } = useToast();
  const [addStatOpen, setAddStatOpen] = useState(false);
  const [statPlayerId, setStatPlayerId] = useState("");
  const [statTeamId, setStatTeamId] = useState("");
  const [statGameId, setStatGameId] = useState("");
  const [statPoints, setStatPoints] = useState("");
  const [statRebounds, setStatRebounds] = useState("");
  const [statAssists, setStatAssists] = useState("");
  const [statGoals, setStatGoals] = useState("");
  const [statSaves, setStatSaves] = useState("");

  const { data: teamMembers } = useQuery<{ user?: { id: string; firstName: string; lastName: string } }[]>({
    queryKey: ["/api/teams", statTeamId, "members"],
    queryFn: async () => {
      const res = await fetch(`/api/teams/${statTeamId}/members`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    enabled: !!statTeamId,
  });

  const addStatMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiRequest("POST", `/api/tournaments/${tournamentId}/stats`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tournaments", tournamentId, "stats"] });
      toast({ title: "Stat recorded" });
      setAddStatOpen(false);
      setStatPlayerId(""); setStatTeamId(""); setStatGameId("");
      setStatPoints(""); setStatRebounds(""); setStatAssists(""); setStatGoals(""); setStatSaves("");
    },
  });

  const getTeamName = (teamId: number | null) => {
    if (!teamId) return "";
    return teams.find(t => t.teamId === teamId)?.team?.name || "";
  };

  const sportLower = sport.toLowerCase();
  const isBasketball = sportLower.includes("basketball");
  const isSoccer = sportLower.includes("soccer") || sportLower.includes("football");

  const aggregated: Record<string, { name: string; team: string; games: number; points: number; rebounds: number; assists: number; goals: number; saves: number }> = {};
  stats.forEach(s => {
    if (!aggregated[s.playerId]) {
      aggregated[s.playerId] = {
        name: s.player ? `${s.player.firstName} ${s.player.lastName}` : "Unknown",
        team: getTeamName(s.teamId),
        games: 0, points: 0, rebounds: 0, assists: 0, goals: 0, saves: 0,
      };
    }
    const a = aggregated[s.playerId];
    a.games++;
    if (s.points) a.points += s.points;
    if (s.rebounds) a.rebounds += s.rebounds;
    if (s.assists) a.assists += s.assists;
    if (s.goals) a.goals += s.goals;
    if (s.saves) a.saves += s.saves;
  });

  const players = Object.entries(aggregated).sort((a, b) => (isBasketball ? b[1].points - a[1].points : isSoccer ? b[1].goals - a[1].goals : b[1].points - a[1].points));

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold text-lg">Player Stats</h3>
        <Dialog open={addStatOpen} onOpenChange={setAddStatOpen}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="mr-1 h-4 w-4" /> Add Stat</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Record Player Stats</DialogTitle></DialogHeader>
            <div className="flex flex-col gap-3 mt-2">
              <div>
                <Label>Team *</Label>
                <Select value={statTeamId} onValueChange={(v) => { setStatTeamId(v); setStatPlayerId(""); }}>
                  <SelectTrigger><SelectValue placeholder="Select team" /></SelectTrigger>
                  <SelectContent>
                    {teams.map(t => (
                      <SelectItem key={t.teamId} value={String(t.teamId)}>{t.team?.name || `Team ${t.teamId}`}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {statTeamId && (
                <div>
                  <Label>Player *</Label>
                  <Select value={statPlayerId} onValueChange={setStatPlayerId}>
                    <SelectTrigger><SelectValue placeholder="Select player" /></SelectTrigger>
                    <SelectContent>
                      {(teamMembers || []).filter((m: any) => m.role === "player").map((m: any) => (
                        <SelectItem key={m.user?.id || m.userId} value={m.user?.id || m.userId}>
                          {m.user ? `${m.user.firstName} ${m.user.lastName}` : "Player"}
                          {m.jerseyNumber ? ` #${m.jerseyNumber}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {bracketGames.length > 0 && (
                <div>
                  <Label>Game (optional)</Label>
                  <Select value={statGameId} onValueChange={setStatGameId}>
                    <SelectTrigger><SelectValue placeholder="Select game" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No specific game</SelectItem>
                      {bracketGames.map(g => (
                        <SelectItem key={g.id} value={String(g.id)}>
                          {getTeamName(g.homeTeamId)} vs {getTeamName(g.awayTeamId)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                {(isBasketball || (!isSoccer)) && (
                  <>
                    <div><Label>Points</Label><Input type="number" min="0" value={statPoints} onChange={(e) => setStatPoints(e.target.value)} placeholder="0" /></div>
                    <div><Label>Rebounds</Label><Input type="number" min="0" value={statRebounds} onChange={(e) => setStatRebounds(e.target.value)} placeholder="0" /></div>
                  </>
                )}
                <div><Label>{isSoccer ? "Goals" : "Assists"}</Label><Input type="number" min="0" value={isSoccer ? statGoals : statAssists} onChange={(e) => isSoccer ? setStatGoals(e.target.value) : setStatAssists(e.target.value)} placeholder="0" /></div>
                {isSoccer && (
                  <>
                    <div><Label>Assists</Label><Input type="number" min="0" value={statAssists} onChange={(e) => setStatAssists(e.target.value)} placeholder="0" /></div>
                    <div><Label>Saves</Label><Input type="number" min="0" value={statSaves} onChange={(e) => setStatSaves(e.target.value)} placeholder="0" /></div>
                  </>
                )}
              </div>
              <Button
                onClick={() => {
                  if (!statPlayerId || !statTeamId) { toast({ title: "Select team and player", variant: "destructive" }); return; }
                  addStatMutation.mutate({
                    playerId: statPlayerId,
                    teamId: parseInt(statTeamId),
                    bracketGameId: statGameId && statGameId !== "none" ? parseInt(statGameId) : null,
                    points: statPoints ? parseInt(statPoints) : null,
                    rebounds: statRebounds ? parseInt(statRebounds) : null,
                    assists: statAssists ? parseInt(statAssists) : null,
                    goals: statGoals ? parseInt(statGoals) : null,
                    saves: statSaves ? parseInt(statSaves) : null,
                  });
                }}
                disabled={addStatMutation.isPending || !statPlayerId}
              >
                {addStatMutation.isPending ? "Saving..." : "Save Stats"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="pt-6">
          {players.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Player</th>
                    <th className="py-2 pr-3">Team</th>
                    <th className="py-2 pr-3 text-center">GP</th>
                    {isBasketball && <><th className="py-2 pr-3 text-center">PTS</th><th className="py-2 pr-3 text-center">REB</th><th className="py-2 text-center">AST</th></>}
                    {isSoccer && <><th className="py-2 pr-3 text-center">Goals</th><th className="py-2 pr-3 text-center">AST</th><th className="py-2 text-center">Saves</th></>}
                    {!isBasketball && !isSoccer && <><th className="py-2 pr-3 text-center">PTS</th><th className="py-2 pr-3 text-center">Goals</th><th className="py-2 text-center">AST</th></>}
                  </tr>
                </thead>
                <tbody>
                  {players.map(([id, p], idx) => (
                    <tr key={id} className="border-b last:border-0 hover:bg-muted/50">
                      <td className="py-2 pr-3">{idx + 1}</td>
                      <td className="py-2 pr-3 font-medium">
                        <Link href={`/players/${id}`} className="text-primary hover:underline">{p.name}</Link>
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">{p.team}</td>
                      <td className="py-2 pr-3 text-center">{p.games}</td>
                      {isBasketball && <><td className="py-2 pr-3 text-center font-mono">{p.points}</td><td className="py-2 pr-3 text-center font-mono">{p.rebounds}</td><td className="py-2 text-center font-mono">{p.assists}</td></>}
                      {isSoccer && <><td className="py-2 pr-3 text-center font-mono">{p.goals}</td><td className="py-2 pr-3 text-center font-mono">{p.assists}</td><td className="py-2 text-center font-mono">{p.saves}</td></>}
                      {!isBasketball && !isSoccer && <><td className="py-2 pr-3 text-center font-mono">{p.points}</td><td className="py-2 pr-3 text-center font-mono">{p.goals}</td><td className="py-2 text-center font-mono">{p.assists}</td></>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <BarChart3 className="h-10 w-10 text-muted-foreground/50" />
              <p className="mt-2 text-sm text-muted-foreground">No stats recorded yet. Add game stats using the button above.</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function GameCard({ game, getTeamName }: { game: Event; getTeamName: (id: number) => string }) {
  const hasScore = game.homeScore !== null && game.awayScore !== null;
  const isPast = new Date(game.startTime) <= new Date();

  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-sm">{getTeamName(game.teamId!)}</span>
            {game.opponent && (
              <>
                <span className="text-xs text-muted-foreground">vs</span>
                <span className="font-medium text-sm">{game.opponent}</span>
              </>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1">{game.title}</p>
        </div>
        {hasScore && <div className="text-lg font-bold shrink-0">{game.homeScore} - {game.awayScore}</div>}
        {!hasScore && isPast && <Badge variant="outline" className="shrink-0">No Score</Badge>}
      </div>
      <div className="flex flex-wrap gap-3 mt-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{format(new Date(game.startTime), "MMM d, yyyy")}</span>
        <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{format(new Date(game.startTime), "h:mm a")}</span>
        {game.location && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{game.location}</span>}
      </div>
    </div>
  );
}
