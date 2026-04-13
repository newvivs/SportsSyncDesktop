import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRoute } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Trophy, Calendar, MapPin, Users, ArrowLeft, DollarSign, BarChart3, GitBranch } from "lucide-react";
import { format } from "date-fns";
import { Link } from "wouter";
import type { Tournament, Team, TournamentTeam, BracketGame, PlayerStat, User } from "@shared/schema";

type TournamentDetail = Tournament & {
  teams?: (TournamentTeam & { team?: Team })[];
  bracketGames?: BracketGame[];
  stats?: (PlayerStat & { player?: User })[];
};

const FORMAT_LABELS: Record<string, string> = {
  single_elimination: "Single Elimination",
  double_elimination: "Double Elimination",
  round_robin: "Round Robin",
  pool_play: "Pool Play",
  custom: "Custom",
};

export default function PublicTournamentDetail() {
  const [, params] = useRoute("/tournament-portal/:id");
  const tournamentId = params?.id ? parseInt(params.id) : null;

  const { data: tournament, isLoading } = useQuery<TournamentDetail>({
    queryKey: ["/api/public/tournaments", tournamentId],
    queryFn: async () => {
      const res = await fetch(`/api/public/tournaments/${tournamentId}`);
      if (!res.ok) throw new Error("Not found");
      return res.json();
    },
    enabled: !!tournamentId,
  });

  if (isLoading || !tournament) {
    return (
      <div className="min-h-screen bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <Skeleton className="h-8 w-64 mb-4" />
          <Skeleton className="h-48 w-full mb-4" />
          <Skeleton className="h-96 w-full" />
        </div>
      </div>
    );
  }

  const statusLabel = tournament.status === "in_progress" ? "In Progress" : new Date(tournament.endDate) < new Date() ? "Completed" : "Upcoming";

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b bg-gradient-to-r from-primary/5 to-primary/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <Link href="/tournament-portal" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4">
            <ArrowLeft className="h-4 w-4" />
            Back to Tournaments
          </Link>
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 flex-wrap mb-2">
                <h1 className="text-2xl sm:text-3xl font-bold">{tournament.name}</h1>
                <Badge className={statusLabel === "In Progress" ? "bg-amber-500 text-white border-0" : statusLabel === "Completed" ? "bg-gray-500 text-white border-0" : "bg-green-500 text-white border-0"}>
                  {statusLabel}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2 mb-3">
                {tournament.sport && <Badge variant="outline">{tournament.sport}</Badge>}
                {tournament.format && <Badge variant="secondary">{FORMAT_LABELS[tournament.format] || tournament.format}</Badge>}
              </div>
              <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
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
                <span className="flex items-center gap-1">
                  <Users className="h-4 w-4" />
                  {tournament.teams?.length || 0} teams
                </span>
                {tournament.entryFee && (
                  <span className="flex items-center gap-1">
                    <DollarSign className="h-4 w-4" />
                    {tournament.entryFee}
                  </span>
                )}
              </div>
            </div>
          </div>
          {tournament.description && (
            <p className="mt-4 text-muted-foreground max-w-3xl">{tournament.description}</p>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <Tabs defaultValue="bracket" className="w-full">
          <TabsList className="w-full sm:w-auto overflow-x-auto">
            <TabsTrigger value="bracket" className="gap-1.5">
              <GitBranch className="h-4 w-4" />
              Bracket / Schedule
            </TabsTrigger>
            <TabsTrigger value="teams" className="gap-1.5">
              <Users className="h-4 w-4" />
              Teams
            </TabsTrigger>
            <TabsTrigger value="stats" className="gap-1.5">
              <BarChart3 className="h-4 w-4" />
              Player Stats
            </TabsTrigger>
          </TabsList>

          <TabsContent value="bracket" className="mt-4">
            <BracketView bracketGames={tournament.bracketGames || []} teams={tournament.teams || []} format={tournament.format || "single_elimination"} />
          </TabsContent>

          <TabsContent value="teams" className="mt-4">
            <TeamsView teams={tournament.teams || []} maxTeams={tournament.maxTeams || undefined} />
          </TabsContent>

          <TabsContent value="stats" className="mt-4">
            <StatsView stats={tournament.stats || []} sport={tournament.sport || "General"} teams={tournament.teams || []} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function BracketView({ bracketGames, teams, format }: { bracketGames: BracketGame[]; teams: (TournamentTeam & { team?: Team })[]; format: string }) {
  if (bracketGames.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center py-16 text-center">
          <GitBranch className="h-12 w-12 text-muted-foreground/40" />
          <h3 className="mt-4 font-semibold text-lg">No Bracket Generated Yet</h3>
          <p className="mt-2 text-muted-foreground max-w-sm">
            The bracket has not been set up for this tournament yet.
          </p>
        </CardContent>
      </Card>
    );
  }

  const getTeamName = (teamId: number | null) => {
    if (!teamId) return "TBD";
    const entry = teams.find(t => t.teamId === teamId);
    return entry?.team?.name || "Unknown";
  };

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
        if (game.homeScore > game.awayScore) {
          records[game.homeTeamId].wins++;
          records[game.awayTeamId].losses++;
        } else if (game.awayScore > game.homeScore) {
          records[game.awayTeamId].wins++;
          records[game.homeTeamId].losses++;
        } else {
          records[game.homeTeamId].ties++;
          records[game.awayTeamId].ties++;
        }
      }
    });

    const sorted = teamIds.sort((a, b) => {
      const rA = records[a]; const rB = records[b];
      if (rB.wins !== rA.wins) return rB.wins - rA.wins;
      return (rB.pf - rB.pa) - (rA.pf - rA.pa);
    });

    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Standings</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="py-2 pr-4">#</th>
                    <th className="py-2 pr-4">Team</th>
                    <th className="py-2 pr-4 text-center">W</th>
                    <th className="py-2 pr-4 text-center">L</th>
                    <th className="py-2 pr-4 text-center">T</th>
                    <th className="py-2 pr-4 text-center">PF</th>
                    <th className="py-2 text-center">PA</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((teamId, idx) => (
                    <tr key={teamId} className="border-b last:border-0">
                      <td className="py-2 pr-4 font-medium">{idx + 1}</td>
                      <td className="py-2 pr-4 font-medium">{getTeamName(teamId)}</td>
                      <td className="py-2 pr-4 text-center">{records[teamId].wins}</td>
                      <td className="py-2 pr-4 text-center">{records[teamId].losses}</td>
                      <td className="py-2 pr-4 text-center">{records[teamId].ties}</td>
                      <td className="py-2 pr-4 text-center">{records[teamId].pf}</td>
                      <td className="py-2 text-center">{records[teamId].pa}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Games</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {bracketGames.map(game => (
                <div key={game.id} className="flex items-center justify-between border rounded-lg p-3">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="flex-1 text-right">
                      <span className={`text-sm font-medium ${game.winnerId === game.homeTeamId ? "text-green-600 dark:text-green-400" : ""}`}>
                        {getTeamName(game.homeTeamId)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {game.status === "completed" ? (
                        <span className="font-bold text-lg min-w-[60px] text-center">
                          {game.homeScore} - {game.awayScore}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground px-2">vs</span>
                      )}
                    </div>
                    <div className="flex-1">
                      <span className={`text-sm font-medium ${game.winnerId === game.awayTeamId ? "text-green-600 dark:text-green-400" : ""}`}>
                        {getTeamName(game.awayTeamId)}
                      </span>
                    </div>
                  </div>
                  <Badge variant={game.status === "completed" ? "secondary" : "outline"} className="ml-2 shrink-0">
                    {game.status === "completed" ? "Final" : game.status === "in_progress" ? "Live" : "Scheduled"}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Single/Double Elimination Bracket
  const maxRound = Math.max(...bracketGames.map(g => g.round));
  const rounds: BracketGame[][] = [];
  for (let r = 1; r <= maxRound; r++) {
    rounds.push(bracketGames.filter(g => g.round === r).sort((a, b) => a.position - b.position));
  }

  const roundLabels = (totalRounds: number) => {
    const labels: string[] = [];
    for (let r = 1; r <= totalRounds; r++) {
      if (r === totalRounds) labels.push("Finals");
      else if (r === totalRounds - 1) labels.push("Semifinals");
      else if (r === totalRounds - 2) labels.push("Quarterfinals");
      else labels.push(`Round ${r}`);
    }
    return labels;
  };

  const labels = roundLabels(maxRound);

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-4 min-w-max">
            {rounds.map((roundGames, rIdx) => (
              <div key={rIdx} className="flex flex-col min-w-[220px]">
                <h4 className="text-sm font-semibold text-center mb-3 text-muted-foreground">{labels[rIdx]}</h4>
                <div className="flex flex-col justify-around flex-1 gap-3" style={{ paddingTop: `${rIdx * 30}px` }}>
                  {roundGames.map((game) => (
                    <div key={game.id} className={`border rounded-lg overflow-hidden ${game.status === "completed" ? "border-border" : "border-dashed border-muted-foreground/30"}`}>
                      <div className={`flex items-center justify-between px-3 py-2 text-sm ${game.winnerId === game.homeTeamId ? "bg-green-50 dark:bg-green-950/20" : "bg-background"}`}>
                        <span className={`truncate ${game.winnerId === game.homeTeamId ? "font-bold" : ""}`}>
                          {getTeamName(game.homeTeamId)}
                        </span>
                        <span className="font-mono font-bold ml-2">
                          {game.homeScore !== null ? game.homeScore : "-"}
                        </span>
                      </div>
                      <div className="border-t" />
                      <div className={`flex items-center justify-between px-3 py-2 text-sm ${game.winnerId === game.awayTeamId ? "bg-green-50 dark:bg-green-950/20" : "bg-background"}`}>
                        <span className={`truncate ${game.winnerId === game.awayTeamId ? "font-bold" : ""}`}>
                          {getTeamName(game.awayTeamId)}
                        </span>
                        <span className="font-mono font-bold ml-2">
                          {game.awayScore !== null ? game.awayScore : "-"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function TeamsView({ teams, maxTeams }: { teams: (TournamentTeam & { team?: Team })[]; maxTeams?: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          <Users className="h-5 w-5" />
          Registered Teams ({teams.length}{maxTeams ? ` / ${maxTeams}` : ""})
        </CardTitle>
      </CardHeader>
      <CardContent>
        {teams.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teams.map((entry) => (
              <div key={entry.id} className="flex items-center gap-3 rounded-lg border p-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary font-bold text-sm shrink-0">
                  {entry.seed || "#"}
                </div>
                <div className="min-w-0">
                  <p className="font-medium truncate">{entry.team?.name || "Unknown"}</p>
                  <p className="text-xs text-muted-foreground">{entry.team?.sport} {entry.team?.ageGroup ? `• ${entry.team.ageGroup}` : ""}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-muted-foreground">
            No teams registered yet
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function StatsView({ stats, sport, teams }: { stats: (PlayerStat & { player?: User })[]; sport: string; teams: (TournamentTeam & { team?: Team })[] }) {
  const [sortBy, setSortBy] = useState<string>("points");

  if (stats.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center py-16 text-center">
          <BarChart3 className="h-12 w-12 text-muted-foreground/40" />
          <h3 className="mt-4 font-semibold text-lg">No Stats Recorded Yet</h3>
          <p className="mt-2 text-muted-foreground">Player statistics will appear here once games are played.</p>
        </CardContent>
      </Card>
    );
  }

  const sportLower = sport.toLowerCase();
  const isBasketball = sportLower.includes("basketball");
  const isSoccer = sportLower.includes("soccer") || sportLower.includes("football");
  const isBaseball = sportLower.includes("baseball") || sportLower.includes("softball");

  const getTeamName = (teamId: number | null) => {
    if (!teamId) return "";
    const entry = teams.find(t => t.teamId === teamId);
    return entry?.team?.name || "";
  };

  type StatEntry = { playerId: string; playerName: string; teamName: string; [key: string]: number | string | null };

  const aggregated: Record<string, StatEntry> = {};
  stats.forEach(s => {
    const key = s.playerId;
    if (!aggregated[key]) {
      aggregated[key] = {
        playerId: s.playerId,
        playerName: s.player ? `${s.player.firstName} ${s.player.lastName}` : "Unknown",
        teamName: getTeamName(s.teamId),
        points: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0,
        goals: 0, saves: 0, shots: 0,
        hits: 0, runs: 0, rbis: 0,
        gamesPlayed: 0,
      };
    }
    const a = aggregated[key];
    a.gamesPlayed = ((a.gamesPlayed as number) || 0) + 1;
    if (s.points) a.points = ((a.points as number) || 0) + s.points;
    if (s.rebounds) a.rebounds = ((a.rebounds as number) || 0) + s.rebounds;
    if (s.assists) a.assists = ((a.assists as number) || 0) + s.assists;
    if (s.steals) a.steals = ((a.steals as number) || 0) + s.steals;
    if (s.blocks) a.blocks = ((a.blocks as number) || 0) + s.blocks;
    if (s.goals) a.goals = ((a.goals as number) || 0) + s.goals;
    if (s.saves) a.saves = ((a.saves as number) || 0) + s.saves;
    if (s.shots) a.shots = ((a.shots as number) || 0) + s.shots;
    if (s.hits) a.hits = ((a.hits as number) || 0) + s.hits;
    if (s.runs) a.runs = ((a.runs as number) || 0) + s.runs;
    if (s.rbis) a.rbis = ((a.rbis as number) || 0) + s.rbis;
  });

  const players = Object.values(aggregated).sort((a, b) => {
    const valA = (a[sortBy] as number) || 0;
    const valB = (b[sortBy] as number) || 0;
    return valB - valA;
  });

  let columns: { key: string; label: string }[] = [];
  if (isBasketball) {
    columns = [
      { key: "points", label: "PTS" },
      { key: "rebounds", label: "REB" },
      { key: "assists", label: "AST" },
      { key: "steals", label: "STL" },
      { key: "blocks", label: "BLK" },
    ];
  } else if (isSoccer) {
    columns = [
      { key: "goals", label: "Goals" },
      { key: "assists", label: "Assists" },
      { key: "shots", label: "Shots" },
      { key: "saves", label: "Saves" },
    ];
  } else if (isBaseball) {
    columns = [
      { key: "hits", label: "H" },
      { key: "runs", label: "R" },
      { key: "rbis", label: "RBI" },
    ];
  } else {
    columns = [
      { key: "points", label: "Points" },
      { key: "goals", label: "Goals" },
      { key: "assists", label: "Assists" },
    ];
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          <BarChart3 className="h-5 w-5" />
          Leaderboard
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Player</th>
                <th className="py-2 pr-3">Team</th>
                <th className="py-2 pr-3 text-center">GP</th>
                {columns.map(col => (
                  <th
                    key={col.key}
                    className={`py-2 pr-3 text-center cursor-pointer hover:text-primary ${sortBy === col.key ? "text-primary font-bold" : ""}`}
                    onClick={() => setSortBy(col.key)}
                  >
                    {col.label}
                    {sortBy === col.key && " ▼"}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {players.map((p, idx) => (
                <tr key={p.playerId} className="border-b last:border-0 hover:bg-muted/50">
                  <td className="py-2 pr-3 font-medium">{idx + 1}</td>
                  <td className="py-2 pr-3 font-medium">{p.playerName}</td>
                  <td className="py-2 pr-3 text-muted-foreground">{p.teamName}</td>
                  <td className="py-2 pr-3 text-center">{p.gamesPlayed as number}</td>
                  {columns.map(col => (
                    <td key={col.key} className="py-2 pr-3 text-center font-mono">
                      {(p[col.key] as number) || 0}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
