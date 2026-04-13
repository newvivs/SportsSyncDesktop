import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { CROSSFIT_EXERCISES, EXERCISE_CATEGORIES } from "@/lib/crossfit-workouts";
import { Loader2, Trophy, Trash2, PenLine, Check } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

const RESULT_TYPES = [
  { value: "weight", label: "Weight (lbs/kg)" },
  { value: "time", label: "Time" },
  { value: "rounds_reps", label: "Rounds + Reps (AMRAP)" },
  { value: "reps", label: "Reps Only" },
  { value: "distance", label: "Distance" },
  { value: "calories", label: "Calories" },
  { value: "general", label: "General / Notes Only" },
];

interface LogResultDialogProps {
  open: boolean;
  onClose: () => void;
  workoutId: number;
  workoutTitle: string;
  orgId: number;
  allowedExercises?: string[];
}

export function LogResultDialog({ open, onClose, workoutId, workoutTitle, orgId, allowedExercises }: LogResultDialogProps) {
  const { toast } = useToast();
  const [exerciseName, setExerciseName] = useState("");
  const [exerciseSearch, setExerciseSearch] = useState("");
  const [resultType, setResultType] = useState("weight");
  const [weight, setWeight] = useState("");
  const [reps, setReps] = useState("");
  const [sets, setSets] = useState("");
  const [minutes, setMinutes] = useState("");
  const [seconds, setSeconds] = useState("");
  const [rounds, setRounds] = useState("");
  const [distance, setDistance] = useState("");
  const [calories, setCalories] = useState("");
  const [notes, setNotes] = useState("");
  const [rx, setRx] = useState(false);
  const [filterCategory, setFilterCategory] = useState("All");
  const [editingId, setEditingId] = useState<number | null>(null);

  const { data: existingResults, isLoading: resultsLoading } = useQuery<any[]>({
    queryKey: [`/api/workouts/${workoutId}/results`],
    queryFn: async () => {
      const res = await fetch(`/api/workouts/${workoutId}/results`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch results");
      return res.json();
    },
    enabled: open,
  });

  const logMutation = useMutation({
    mutationFn: async (data: any) => {
      if (editingId) {
        return apiRequest("PUT", `/api/workout-results/${editingId}`, data);
      }
      return apiRequest("POST", `/api/workouts/${workoutId}/results`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/workouts/${workoutId}/results`] });
      toast({ title: editingId ? "Result updated" : "Result logged!" });
      resetForm();
    },
    onError: () => toast({ title: "Failed to log result", variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/workout-results/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/workouts/${workoutId}/results`] });
      toast({ title: "Result deleted" });
    },
    onError: () => toast({ title: "Failed to delete result", variant: "destructive" }),
  });

  const resetForm = () => {
    setExerciseName("");
    setExerciseSearch("");
    setResultType("weight");
    setWeight("");
    setReps("");
    setSets("");
    setMinutes("");
    setSeconds("");
    setRounds("");
    setDistance("");
    setCalories("");
    setNotes("");
    setRx(false);
    setEditingId(null);
  };

  const handleSubmit = () => {
    if (!exerciseName.trim()) {
      toast({ title: "Please enter an exercise name", variant: "destructive" });
      return;
    }
    const timeSeconds = (parseInt(minutes || "0") * 60) + parseInt(seconds || "0");
    logMutation.mutate({
      exerciseName: exerciseName.trim(),
      resultType,
      weight: weight ? parseFloat(weight) : null,
      reps: reps ? parseInt(reps) : null,
      sets: sets ? parseInt(sets) : null,
      timeSeconds: timeSeconds > 0 ? timeSeconds : null,
      rounds: rounds ? parseInt(rounds) : null,
      distance: distance ? parseFloat(distance) : null,
      calories: calories ? parseFloat(calories) : null,
      notes: notes || null,
      rx,
    });
  };

  const startEdit = (result: any) => {
    setEditingId(result.id);
    setExerciseName(result.exerciseName);
    setResultType(result.resultType);
    setWeight(result.weight?.toString() || "");
    setReps(result.reps?.toString() || "");
    setSets(result.sets?.toString() || "");
    if (result.timeSeconds) {
      setMinutes(Math.floor(result.timeSeconds / 60).toString());
      setSeconds((result.timeSeconds % 60).toString());
    }
    setRounds(result.rounds?.toString() || "");
    setDistance(result.distance?.toString() || "");
    setCalories(result.calories?.toString() || "");
    setNotes(result.notes || "");
    setRx(result.rx || false);
  };

  const filteredExercises = CROSSFIT_EXERCISES.filter(e => {
    const matchesCategory = filterCategory === "All" || e.category === filterCategory;
    const matchesSearch = !exerciseSearch || e.name.toLowerCase().includes(exerciseSearch.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const formatResultDisplay = (r: any) => {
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
    return parts.join(" / ") || "No data";
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) { resetForm(); onClose(); } }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-primary" />
            Log Results - {workoutTitle}
          </DialogTitle>
        </DialogHeader>

        {existingResults && existingResults.length > 0 && (
          <div className="space-y-2">
            <Label className="text-sm font-medium">Your Logged Results</Label>
            {existingResults.filter((r: any) => r.user).map((r: any) => (
              <Card key={r.id} className="border">
                <CardContent className="p-3 flex items-center justify-between">
                  <div>
                    <div className="font-medium text-sm flex items-center gap-2">
                      {r.exerciseName}
                      {r.rx && <Badge variant="secondary" className="text-xs">Rx</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">{formatResultDisplay(r)}</p>
                    {r.notes && <p className="text-xs text-muted-foreground mt-0.5 italic">{r.notes}</p>}
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => startEdit(r)}>
                      <PenLine className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => {
                      if (confirm("Delete this result?")) deleteMutation.mutate(r.id);
                    }}>
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <div className="space-y-4 border-t pt-4">
          <Label className="text-sm font-medium">{editingId ? "Edit Result" : "Add New Result"}</Label>

          <div className="space-y-2">
            <Label>Exercise</Label>
            {allowedExercises && allowedExercises.length > 0 ? (
              <Select value={exerciseName} onValueChange={setExerciseName}>
                <SelectTrigger>
                  <SelectValue placeholder="Select an exercise..." />
                </SelectTrigger>
                <SelectContent>
                  {allowedExercises.map(ex => (
                    <SelectItem key={ex} value={ex}>{ex}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <>
                <Input
                  placeholder="Type exercise name or pick below..."
                  value={exerciseName}
                  onChange={(e) => { setExerciseName(e.target.value); setExerciseSearch(e.target.value); }}
                />
                {exerciseSearch && !CROSSFIT_EXERCISES.find(e => e.name === exerciseName) && (
                  <div className="space-y-1">
                    <div className="flex gap-1 flex-wrap">
                      {EXERCISE_CATEGORIES.map(cat => (
                        <Badge
                          key={cat}
                          variant={filterCategory === cat ? "default" : "outline"}
                          className="cursor-pointer text-xs"
                          onClick={() => setFilterCategory(cat)}
                        >
                          {cat}
                        </Badge>
                      ))}
                    </div>
                    <div className="max-h-32 overflow-y-auto border rounded-md">
                      {filteredExercises.slice(0, 20).map(e => (
                        <div
                          key={e.name}
                          className="px-3 py-1.5 text-sm hover:bg-accent cursor-pointer"
                          onClick={() => { setExerciseName(e.name); setExerciseSearch(""); }}
                        >
                          {e.name} <span className="text-muted-foreground text-xs">({e.category})</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="space-y-2">
            <Label>Result Type</Label>
            <Select value={resultType} onValueChange={setResultType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RESULT_TYPES.map(t => (
                  <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {resultType === "weight" && (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-xs">Weight (lbs)</Label>
                <Input type="number" placeholder="0" value={weight} onChange={e => setWeight(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Reps</Label>
                <Input type="number" placeholder="0" value={reps} onChange={e => setReps(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Sets</Label>
                <Input type="number" placeholder="0" value={sets} onChange={e => setSets(e.target.value)} />
              </div>
            </div>
          )}

          {resultType === "time" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Minutes</Label>
                <Input type="number" placeholder="0" value={minutes} onChange={e => setMinutes(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Seconds</Label>
                <Input type="number" placeholder="0" value={seconds} onChange={e => setSeconds(e.target.value)} />
              </div>
            </div>
          )}

          {resultType === "rounds_reps" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Rounds</Label>
                <Input type="number" placeholder="0" value={rounds} onChange={e => setRounds(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Reps</Label>
                <Input type="number" placeholder="0" value={reps} onChange={e => setReps(e.target.value)} />
              </div>
            </div>
          )}

          {resultType === "reps" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Reps</Label>
                <Input type="number" placeholder="0" value={reps} onChange={e => setReps(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Sets</Label>
                <Input type="number" placeholder="0" value={sets} onChange={e => setSets(e.target.value)} />
              </div>
            </div>
          )}

          {resultType === "distance" && (
            <div>
              <Label className="text-xs">Distance (meters)</Label>
              <Input type="number" placeholder="0" value={distance} onChange={e => setDistance(e.target.value)} />
            </div>
          )}

          {resultType === "calories" && (
            <div>
              <Label className="text-xs">Calories</Label>
              <Input type="number" placeholder="0" value={calories} onChange={e => setCalories(e.target.value)} />
            </div>
          )}

          <div>
            <Label className="text-xs">Notes (optional)</Label>
            <Textarea
              placeholder="How did it feel? Any modifications?"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={2}
            />
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant={rx ? "default" : "outline"}
              size="sm"
              onClick={() => setRx(!rx)}
              className="gap-1"
            >
              {rx && <Check className="h-3.5 w-3.5" />}
              Rx
            </Button>
            <span className="text-xs text-muted-foreground">As prescribed (no modifications)</span>
          </div>
        </div>

        <DialogFooter className="gap-2">
          {editingId && (
            <Button variant="outline" onClick={resetForm}>Cancel Edit</Button>
          )}
          <Button onClick={handleSubmit} disabled={logMutation.isPending}>
            {logMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {editingId ? "Update Result" : "Log Result"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}