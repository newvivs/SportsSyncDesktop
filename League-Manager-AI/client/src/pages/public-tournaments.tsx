import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Trophy, Calendar, MapPin, Users, Search, DollarSign, ChevronRight, Filter } from "lucide-react";
import { format } from "date-fns";
import { Link } from "wouter";
import type { Tournament, TournamentTeam, Team } from "@shared/schema";

type PublicTournament = Tournament & {
  teams?: (TournamentTeam & { team?: Team })[];
  teamCount?: number;
};

export default function PublicTournaments() {
  const [searchQuery, setSearchQuery] = useState("");
  const [sportFilter, setSportFilter] = useState<string>("");

  const { data: tournaments, isLoading } = useQuery<PublicTournament[]>({
    queryKey: ["/api/public/tournaments"],
    queryFn: async () => {
      const res = await fetch("/api/public/tournaments");
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const allSports = [...new Set((tournaments || []).map(t => t.sport).filter(Boolean))] as string[];

  const filtered = (tournaments || []).filter(t => {
    const matchesSearch = !searchQuery ||
      t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (t.location || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
      (t.sport || "").toLowerCase().includes(searchQuery.toLowerCase());
    const matchesSport = !sportFilter || t.sport === sportFilter;
    return matchesSearch && matchesSport;
  });

  const upcoming = filtered.filter(t => new Date(t.endDate) >= new Date());
  const past = filtered.filter(t => new Date(t.endDate) < new Date());

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b bg-gradient-to-r from-primary/5 to-primary/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
          <div className="flex items-center gap-3 mb-2">
            <Trophy className="h-8 w-8 text-primary" />
            <h1 className="text-3xl sm:text-4xl font-bold">Tournament Portal</h1>
          </div>
          <p className="text-muted-foreground text-lg max-w-2xl">
            Browse upcoming tournaments, view brackets, scores, and player stats.
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search tournaments by name, location, or sport..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 h-11"
            />
          </div>
          {allSports.length > 0 && (
            <div className="flex flex-wrap gap-2 items-center">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <button
                onClick={() => setSportFilter("")}
                className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${!sportFilter ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border hover:bg-muted"}`}
              >
                All
              </button>
              {allSports.map((sport) => (
                <button
                  key={sport}
                  onClick={() => setSportFilter(sportFilter === sport ? "" : sport)}
                  className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${sportFilter === sport ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border hover:bg-muted"}`}
                >
                  {sport}
                </button>
              ))}
            </div>
          )}
        </div>

        {isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Card key={i}>
                <CardHeader>
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-4 w-1/2 mt-2" />
                </CardHeader>
                <CardContent>
                  <Skeleton className="h-4 w-full mb-2" />
                  <Skeleton className="h-4 w-2/3" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="space-y-8">
            {upcoming.length > 0 && (
              <section>
                <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-green-500" />
                  Upcoming Tournaments ({upcoming.length})
                </h2>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {upcoming.map((t) => (
                    <PublicTournamentCard key={t.id} tournament={t} />
                  ))}
                </div>
              </section>
            )}

            {past.length > 0 && (
              <section>
                <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-gray-400" />
                  Past Tournaments ({past.length})
                </h2>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {past.map((t) => (
                    <PublicTournamentCard key={t.id} tournament={t} isPast />
                  ))}
                </div>
              </section>
            )}

            {upcoming.length === 0 && past.length === 0 && (
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                  <Trophy className="h-12 w-12 text-muted-foreground/40" />
                  <h3 className="mt-4 font-semibold text-lg">No Tournaments Found</h3>
                  <p className="mt-2 text-muted-foreground max-w-sm">
                    {searchQuery || sportFilter ? "Try adjusting your search or filters." : "No public tournaments are available yet."}
                  </p>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function PublicTournamentCard({ tournament, isPast }: { tournament: PublicTournament; isPast?: boolean }) {
  const teamCount = tournament.teamCount || tournament.teams?.length || 0;
  const statusBadge = tournament.status === "in_progress" ? "In Progress" : isPast ? "Completed" : "Upcoming";
  const statusColor = tournament.status === "in_progress" ? "bg-amber-500" : isPast ? "bg-gray-400" : "bg-green-500";

  const formatLabel: Record<string, string> = {
    single_elimination: "Single Elimination",
    double_elimination: "Double Elimination",
    round_robin: "Round Robin",
    pool_play: "Pool Play",
    custom: "Custom",
  };

  return (
    <Link href={`/tournament-portal/${tournament.id}`}>
      <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full flex flex-col">
        {tournament.imageUrl && (
          <div className="h-40 overflow-hidden rounded-t-lg">
            <img src={tournament.imageUrl} alt={tournament.name} className="w-full h-full object-cover" />
          </div>
        )}
        <CardHeader className="pb-2">
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="text-base line-clamp-2">{tournament.name}</CardTitle>
            <div className="flex flex-col gap-1 items-end shrink-0">
              <Badge className={`${statusColor} text-white border-0`}>
                {statusBadge}
              </Badge>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-1">
            {tournament.sport && <Badge variant="outline">{tournament.sport}</Badge>}
            {tournament.format && (
              <Badge variant="secondary" className="text-xs">
                {formatLabel[tournament.format] || tournament.format}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="flex-1 flex flex-col">
          {tournament.description && (
            <p className="text-sm text-muted-foreground line-clamp-2 mb-3">{tournament.description}</p>
          )}
          <div className="flex flex-col gap-1.5 text-sm text-muted-foreground mt-auto">
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>
                {format(new Date(tournament.startDate), "MMM d")} - {format(new Date(tournament.endDate), "MMM d, yyyy")}
              </span>
            </div>
            {tournament.location && (
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{tournament.location}</span>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span>
                {teamCount} team{teamCount !== 1 ? "s" : ""}
                {tournament.maxTeams ? ` / ${tournament.maxTeams} max` : ""}
              </span>
            </div>
            {tournament.entryFee && (
              <div className="flex items-center gap-1.5">
                <DollarSign className="h-3.5 w-3.5 shrink-0" />
                <span>{tournament.entryFee}</span>
              </div>
            )}
            {tournament.ageGroups && (
              <div className="flex flex-wrap gap-1 mt-1">
                {tournament.ageGroups.split(",").map((ag) => (
                  <Badge key={ag.trim()} variant="secondary" className="text-xs">{ag.trim()}</Badge>
                ))}
              </div>
            )}
          </div>
          <div className="mt-3 flex items-center justify-end text-sm text-primary font-medium">
            View Details <ChevronRight className="h-4 w-4 ml-1" />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
