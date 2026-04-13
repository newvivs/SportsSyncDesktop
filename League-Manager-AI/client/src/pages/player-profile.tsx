import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRoute } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ArrowLeft, User as UserIcon, Trophy, BarChart3, Users } from "lucide-react";
import { Link } from "wouter";
import type { User, PlayerStat, Tournament, TeamMember, Team } from "@shared/schema";

type PlayerProfile = {
  player: Pick<User, "id" | "firstName" | "lastName" | "avatarUrl" | "email">;
  stats: (PlayerStat & { tournament?: Tournament })[];
  teams: (TeamMember & { team?: Team })[];
};

export default function PlayerProfilePage() {
  const [, params] = useRoute("/players/:id");
  const playerId = params?.id;

  const { data: profile, isLoading, isError } = useQuery<PlayerProfile>({
    queryKey: ["/api/players", playerId, "profile"],
    queryFn: async () => {
      const res = await fetch(`/api/players/${playerId}/profile`, { credentials: "include" });
      if (!res.ok) throw new Error("Not found");
      return res.json();
    },
    enabled: !!playerId,
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6 p-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (isError || !profile) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 p-12">
        <UserIcon className="h-16 w-16 text-muted-foreground" />
        <h1 className="text-2xl font-bold">Player Not Found</h1>
        <p className="text-muted-foreground">This player profile doesn't exist or you don't have access.</p>
        <Link href="/tournaments">
          <a className="text-primary hover:underline flex items-center gap-1">
            <ArrowLeft className="h-4 w-4" /> Back to Tournaments
          </a>
        </Link>
      </div>
    );
  }

  const { player, stats, teams } = profile;
  const initials = `${player.firstName?.[0] || ""}${player.lastName?.[0] || ""}`;

  const tournamentStats: Record<number, { tournament?: Tournament; stats: PlayerStat[]; totalPoints: number; totalGoals: number; totalAssists: number; games: number }> = {};
  stats.forEach(s => {
    if (!tournamentStats[s.tournamentId]) {
      tournamentStats[s.tournamentId] = { tournament: s.tournament, stats: [], totalPoints: 0, totalGoals: 0, totalAssists: 0, games: 0 };
    }
    const entry = tournamentStats[s.tournamentId];
    entry.stats.push(s);
    entry.games++;
    if (s.points) entry.totalPoints += s.points;
    if (s.goals) entry.totalGoals += s.goals;
    if (s.assists) entry.totalAssists += s.assists;
  });

  const totalGames = stats.length;
  const totalPoints = stats.reduce((sum, s) => sum + (s.points || 0), 0);
  const totalGoals = stats.reduce((sum, s) => sum + (s.goals || 0), 0);
  const totalAssists = stats.reduce((sum, s) => sum + (s.assists || 0), 0);
  const totalRebounds = stats.reduce((sum, s) => sum + (s.rebounds || 0), 0);

  return (
    <div className="flex flex-col gap-6 p-3 sm:p-6">
      <div className="flex items-center gap-3">
        <Link href="/tournaments" className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-2xl font-bold">Player Profile</h1>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
            <Avatar className="h-24 w-24 text-2xl">
              <AvatarImage src={player.avatarUrl || undefined} />
              <AvatarFallback className="bg-primary/10 text-primary text-2xl">{initials}</AvatarFallback>
            </Avatar>
            <div className="flex-1 text-center sm:text-left">
              <h2 className="text-2xl font-bold">{player.firstName} {player.lastName}</h2>
              <div className="flex flex-wrap gap-2 mt-2 justify-center sm:justify-start">
                {teams.map(tm => (
                  <Badge key={tm.id} variant="outline" className="gap-1">
                    <Users className="h-3 w-3" />
                    {tm.team?.name || "Team"}
                    {tm.position ? ` - ${tm.position}` : ""}
                    {tm.jerseyNumber ? ` #${tm.jerseyNumber}` : ""}
                  </Badge>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
                <StatBox label="Games" value={totalGames} />
                <StatBox label="Points" value={totalPoints} />
                <StatBox label="Goals" value={totalGoals} />
                <StatBox label="Assists" value={totalAssists} />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Trophy className="h-5 w-5" />
            Tournament History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {Object.keys(tournamentStats).length > 0 ? (
            <div className="space-y-4">
              {Object.entries(tournamentStats).map(([tId, data]) => (
                <div key={tId} className="border rounded-lg p-4">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="font-semibold">{data.tournament?.name || "Tournament"}</h4>
                    <Badge variant="secondary">{data.games} game{data.games !== 1 ? "s" : ""}</Badge>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                    <MiniStat label="PTS" value={data.totalPoints} />
                    <MiniStat label="Goals" value={data.totalGoals} />
                    <MiniStat label="AST" value={data.totalAssists} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              No tournament stats recorded yet
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-center p-3 rounded-lg bg-muted/50">
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-center">
      <div className="text-lg font-bold">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
