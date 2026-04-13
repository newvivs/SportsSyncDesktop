import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Trophy, TrendingUp, Dumbbell, Clock, ArrowLeft, ChevronRight, Calculator } from "lucide-react";
import { Link } from "wouter";
import type { Organization } from "@shared/schema";

const PERCENTAGE_CHART = [
  { pct: 100, reps: "1RM", description: "Max Effort" },
  { pct: 95, reps: "2", description: "Near Max" },
  { pct: 90, reps: "3", description: "Heavy" },
  { pct: 85, reps: "5", description: "Strength" },
  { pct: 80, reps: "6-8", description: "Strength/Hypertrophy" },
  { pct: 75, reps: "8-10", description: "Hypertrophy" },
  { pct: 70, reps: "10-12", description: "Endurance/Hypertrophy" },
  { pct: 65, reps: "12-15", description: "Muscular Endurance" },
  { pct: 60, reps: "15-20", description: "Warm-up / Endurance" },
  { pct: 55, reps: "20+", description: "Light / Recovery" },
  { pct: 50, reps: "20+", description: "Warm-up" },
];

function estimate1RM(weight: number, reps: number): number {
  if (reps <= 0 || weight <= 0) return weight;
  if (reps === 1) return weight;
  return Math.round(weight * (1 + reps / 30));
}

function WeightProjectionTable({ weight, reps }: { weight: number; reps: number }) {
  const oneRepMax = estimate1RM(weight, reps);
  if (oneRepMax <= 0) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Calculator className="h-4 w-4 text-primary" />
          Weight Projections
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Based on {reps > 1 ? `estimated` : ""} 1RM of <span className="font-semibold text-foreground">{oneRepMax} lbs</span>
          {reps > 1 && <span> (from {weight} lbs x {reps} reps)</span>}
        </p>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="border rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50">
                <th className="text-left p-2 font-medium">%</th>
                <th className="text-right p-2 font-medium">Weight</th>
                <th className="text-center p-2 font-medium">Reps</th>
                <th className="text-left p-2 font-medium hidden sm:table-cell">Zone</th>
              </tr>
            </thead>
            <tbody>
              {PERCENTAGE_CHART.map(({ pct, reps: repRange, description }) => {
                const projectedWeight = Math.round((pct / 100) * oneRepMax / 2.5) * 2.5;
                return (
                  <tr key={pct} className={`border-t ${pct === 100 ? "bg-primary/5 font-semibold" : ""}`}>
                    <td className="p-2">{pct}%</td>
                    <td className="p-2 text-right font-mono">{projectedWeight} lbs</td>
                    <td className="p-2 text-center">{repRange}</td>
                    <td className="p-2 text-muted-foreground hidden sm:table-cell">{description}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function formatResult(r: any) {
  const parts: string[] = [];
  if (r.resultType === "weight" && r.weight) parts.push(`${r.weight} lbs`);
  if (r.reps) parts.push(`${r.reps} reps`);
  if (r.sets) parts.push(`${r.sets} sets`);
  if (r.resultType === "time" && r.timeSeconds) {
    const m = Math.floor(r.timeSeconds / 60);
    const s = r.timeSeconds % 60;
    parts.push(`${m}:${s.toString().padStart(2, "0")}`);
  }
  if (r.resultType === "rounds_reps") {
    if (r.rounds) parts.push(`${r.rounds} rounds`);
    if (r.reps) parts.push(`${r.reps} reps`);
  }
  if (r.resultType === "distance" && r.distance) parts.push(`${r.distance}m`);
  if (r.resultType === "calories" && r.calories) parts.push(`${r.calories} cal`);
  return parts.join(" / ") || "Logged";
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function resultTypeLabel(type: string) {
  const map: Record<string, string> = {
    weight: "Strength",
    time: "Time",
    rounds_reps: "AMRAP",
    reps: "Reps",
    distance: "Distance",
    calories: "Calories",
    general: "General",
  };
  return map[type] || type;
}

function resultTypeBadgeVariant(type: string): "default" | "secondary" | "outline" {
  if (type === "weight") return "default";
  if (type === "time") return "secondary";
  return "outline";
}

export default function MyResults() {
  const { user } = useAuth();
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");
  const [selectedExercise, setSelectedExercise] = useState<string | null>(null);

  const { data: organizations } = useQuery<Organization[]>({
    queryKey: ["/api/organizations"],
    queryFn: async () => {
      const res = await fetch("/api/organizations", { credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });

  const gymOrgs = organizations?.filter(o => o.orgType === "Gym/Workout") || [];
  const orgId = selectedOrgId || (gymOrgs.length > 0 ? gymOrgs[0].id.toString() : "");

  const { data: results, isLoading: resultsLoading } = useQuery<any[]>({
    queryKey: [`/api/organizations/${orgId}/my-results`],
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/my-results`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    enabled: !!orgId,
  });

  const { data: prs, isLoading: prsLoading } = useQuery<any[]>({
    queryKey: [`/api/organizations/${orgId}/my-prs`],
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/my-prs`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    enabled: !!orgId,
  });

  const { data: exerciseHistory, isLoading: historyLoading } = useQuery<any[]>({
    queryKey: [`/api/organizations/${orgId}/exercise-history/${encodeURIComponent(selectedExercise || "")}`],
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/exercise-history/${encodeURIComponent(selectedExercise!)}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    enabled: !!orgId && !!selectedExercise,
  });

  const uniqueExercises = results ? Array.from(new Set(results.map((r: any) => r.exerciseName))) : [];

  if (gymOrgs.length === 0) {
    return (
      <div className="p-3 sm:p-6">
        <h1 className="text-2xl font-bold mb-4">My Results</h1>
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Trophy className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <h3 className="text-lg font-medium mb-1">No Gym Organization</h3>
            <p className="text-sm text-muted-foreground">
              Join a Gym/Workout organization to start tracking your workout results.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 sm:mb-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Trophy className="h-6 w-6 text-primary" />
            My Results
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Track your workout performance and personal records</p>
        </div>
        {gymOrgs.length > 1 && (
          <Select value={orgId} onValueChange={setSelectedOrgId}>
            <SelectTrigger className="w-full sm:w-[200px]">
              <SelectValue placeholder="Select organization" />
            </SelectTrigger>
            <SelectContent>
              {gymOrgs.map(o => (
                <SelectItem key={o.id} value={o.id.toString()}>{o.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {selectedExercise ? (
        <div>
          <Button variant="ghost" className="mb-4 gap-1" onClick={() => setSelectedExercise(null)}>
            <ArrowLeft className="h-4 w-4" />
            Back to Overview
          </Button>
          {(() => {
            const weightResults = exerciseHistory?.filter((r: any) => r.resultType === "weight" && r.weight > 0) || [];
            const bestResult = weightResults.length > 0
              ? weightResults.reduce((best: any, r: any) => {
                  const bestEst = estimate1RM(best.weight, best.reps || 1);
                  const currEst = estimate1RM(r.weight, r.reps || 1);
                  return currEst > bestEst ? r : best;
                })
              : null;
            return bestResult ? (
              <div className="mb-4">
                <WeightProjectionTable weight={bestResult.weight} reps={bestResult.reps || 1} />
              </div>
            ) : null;
          })()}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary" />
                {selectedExercise} - History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {historyLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
                </div>
              ) : exerciseHistory && exerciseHistory.length > 0 ? (
                <div className="space-y-2">
                  {exerciseHistory.map((r: any, i: number) => {
                    const prev = exerciseHistory[i + 1];
                    let trend: "up" | "down" | "same" | null = null;
                    if (prev) {
                      if (r.resultType === "weight") {
                        const curr = r.weight ?? 0;
                        const p = prev.weight ?? 0;
                        trend = curr > p ? "up" : curr < p ? "down" : "same";
                      } else if (r.resultType === "time") {
                        const curr = r.timeSeconds ?? 0;
                        const p = prev.timeSeconds ?? 0;
                        trend = curr < p ? "up" : curr > p ? "down" : "same";
                      } else if (r.resultType === "rounds_reps") {
                        const curr = (r.rounds ?? 0) * 1000 + (r.reps ?? 0);
                        const p = (prev.rounds ?? 0) * 1000 + (prev.reps ?? 0);
                        trend = curr > p ? "up" : curr < p ? "down" : "same";
                      }
                    }
                    return (
                      <div key={r.id} className="flex items-center justify-between p-3 border rounded-lg">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-sm">{formatResult(r)}</span>
                            {r.rx && <Badge variant="secondary" className="text-xs">Rx</Badge>}
                            {trend === "up" && <Badge className="bg-green-500 text-white text-xs">PR</Badge>}
                            {trend === "down" && <Badge variant="outline" className="text-xs text-red-500 border-red-300">-</Badge>}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {r.workout ? r.workout.title : "Unknown workout"} - {r.createdAt ? formatDate(r.createdAt) : ""}
                          </p>
                          {r.notes && <p className="text-xs text-muted-foreground italic mt-0.5">{r.notes}</p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-4">No history for this exercise yet.</p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <Tabs defaultValue="prs">
          <TabsList className="mb-4 w-full sm:w-auto overflow-x-auto">
            <TabsTrigger value="prs" className="gap-1">
              <Trophy className="h-4 w-4" />
              Personal Records
            </TabsTrigger>
            <TabsTrigger value="history" className="gap-1">
              <Clock className="h-4 w-4" />
              Recent Results
            </TabsTrigger>
            <TabsTrigger value="exercises" className="gap-1">
              <Dumbbell className="h-4 w-4" />
              By Exercise
            </TabsTrigger>
          </TabsList>

          <TabsContent value="prs">
            {prsLoading ? (
              <div className="grid gap-3 md:grid-cols-2">
                {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-20 w-full" />)}
              </div>
            ) : prs && prs.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-2">
                {prs.map((pr: any) => (
                  <Card key={pr.id} className="cursor-pointer hover:bg-accent/50 transition-colors" onClick={() => setSelectedExercise(pr.exerciseName)}>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-medium text-sm">{pr.exerciseName}</h4>
                            {pr.rx && <Badge variant="secondary" className="text-xs">Rx</Badge>}
                          </div>
                          <p className="text-lg font-bold text-primary mt-1">{formatResult(pr)}</p>
                          <Badge variant={resultTypeBadgeVariant(pr.resultType)} className="text-xs mt-1">
                            {resultTypeLabel(pr.resultType)}
                          </Badge>
                        </div>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <Trophy className="h-12 w-12 text-muted-foreground/50 mb-4" />
                  <h3 className="text-lg font-medium mb-1">No Personal Records Yet</h3>
                  <p className="text-sm text-muted-foreground">
                    Log your first workout result to start tracking PRs.
                  </p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="history">
            {resultsLoading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-16 w-full" />)}
              </div>
            ) : results && results.length > 0 ? (
              <div className="space-y-2">
                {results.map((r: any) => (
                  <Card key={r.id} className="cursor-pointer hover:bg-accent/50 transition-colors" onClick={() => setSelectedExercise(r.exerciseName)}>
                    <CardContent className="p-4 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-medium text-sm">{r.exerciseName}</h4>
                          <Badge variant={resultTypeBadgeVariant(r.resultType)} className="text-xs">
                            {resultTypeLabel(r.resultType)}
                          </Badge>
                          {r.rx && <Badge variant="secondary" className="text-xs">Rx</Badge>}
                        </div>
                        <p className="text-sm text-primary font-semibold mt-0.5">{formatResult(r)}</p>
                        <p className="text-xs text-muted-foreground">
                          {r.workout?.title || "Workout"} - {r.createdAt ? formatDate(r.createdAt) : ""}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <Clock className="h-12 w-12 text-muted-foreground/50 mb-4" />
                  <h3 className="text-lg font-medium mb-1">No Results Yet</h3>
                  <p className="text-sm text-muted-foreground">
                    Go to your gym's Workouts tab and log your first result!
                  </p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="exercises">
            {uniqueExercises.length > 0 ? (
              <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                {uniqueExercises.map((name: string) => {
                  const count = results?.filter((r: any) => r.exerciseName === name).length || 0;
                  return (
                    <Card key={name} className="cursor-pointer hover:bg-accent/50 transition-colors" onClick={() => setSelectedExercise(name)}>
                      <CardContent className="p-4 flex items-center justify-between">
                        <div>
                          <h4 className="font-medium text-sm">{name}</h4>
                          <p className="text-xs text-muted-foreground">{count} {count === 1 ? "entry" : "entries"}</p>
                        </div>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <Dumbbell className="h-12 w-12 text-muted-foreground/50 mb-4" />
                  <h3 className="text-lg font-medium mb-1">No Exercises Tracked</h3>
                  <p className="text-sm text-muted-foreground">
                    Start logging results to see your exercise breakdown.
                  </p>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}