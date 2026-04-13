import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useParams, Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { WaiverSignDialog } from "@/components/waiver-sign-dialog";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Users,
  Plus,
  Calendar,
  MessageSquare,
  ArrowLeft,
  Trophy,
  Clock,
  MapPin,
  Check,
  X,
  HelpCircle,
  Mail,
  Send,
  DollarSign,
  Trash2,
  Activity,
  Copy,
  LinkIcon,
  ChevronDown,
  ChevronRight,
  KeyRound,
  PenLine,
  Loader2,
  FileText,
  UserMinus,
  CalendarPlus,
} from "lucide-react";
import { format } from "date-fns";
import type { Team, TeamMember, User, Event, Rsvp, Invitation, FeeOption, TeamMemberFee, Organization, Waiver, Tournament } from "@shared/schema";
import { useCanWriteTeam } from "@/hooks/use-permissions";

interface MemberFeeAssignment extends TeamMemberFee {
  feeOption?: FeeOption;
  paymentStatus: "unpaid" | "paid" | "failed";
  stripePaymentIntentId?: string;
  paidAt?: string;
}

interface TeamMemberWithUser extends TeamMember {
  user?: User;
}

interface EventWithRsvp extends Event {
  rsvps?: Rsvp[];
  userRsvp?: Rsvp;
}

interface InvitationWithInviter extends Invitation {
  inviter?: User;
}

interface AttendanceUsage {
  used: number;
  limit: number;
  frequency: string;
  periodStart: string;
  periodEnd: string;
}

interface MemberWaiverSig {
  id: number;
  waiverId: number;
  signedName: string;
  signedAt: string;
  waiver?: Waiver;
}

function formatFrequency(freq: string): string {
  switch (freq) {
    case "weekly": return "/week";
    case "monthly": return "/month";
    case "yearly": return "/year";
    default: return "";
  }
}

function TeamMemberManageCard({
  member,
  isExpanded,
  onToggle,
  canWrite,
  teamId,
  feeOptions: orgFeeOptions,
  orgWaivers,
  currentUserId,
}: {
  member: TeamMemberWithUser;
  isExpanded: boolean;
  onToggle: () => void;
  canWrite: boolean;
  teamId: number;
  feeOptions: FeeOption[];
  orgWaivers: Waiver[];
  currentUserId: string;
}) {
  const { toast } = useToast();

  const { data: memberFees, refetch: refetchFees } = useQuery<MemberFeeAssignment[]>({
    queryKey: ["team-member-fees-card", member.id],
    queryFn: async () => {
      const res = await fetch(`/api/team-members/${member.id}/fees`, { credentials: "include" });
      return res.json();
    },
    enabled: isExpanded,
  });

  const { data: memberWaivers, refetch: refetchWaivers } = useQuery<MemberWaiverSig[]>({
    queryKey: ["team-member-waivers", member.id],
    queryFn: async () => {
      const res = await fetch(`/api/team-members/${member.id}/waivers`, { credentials: "include" });
      return res.json();
    },
    enabled: isExpanded,
  });

  const assignFeeMutation = useMutation({
    mutationFn: async (feeOptionId: number) => {
      return apiRequest("POST", `/api/team-members/${member.id}/fees`, { feeOptionId });
    },
    onSuccess: () => {
      refetchFees();
      toast({ title: "Fee assigned to member" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to assign fee.", variant: "destructive" });
    },
  });

  const removeFeeMutation = useMutation({
    mutationFn: async (feeAssignmentId: number) => {
      return apiRequest("DELETE", `/api/team-member-fees/${feeAssignmentId}`);
    },
    onSuccess: () => {
      refetchFees();
      toast({ title: "Fee removed from member" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to remove fee.", variant: "destructive" });
    },
  });

  const roleChangeMutation = useMutation({
    mutationFn: async (newRole: string) => {
      return apiRequest("PATCH", `/api/teams/${teamId}/members/${member.id}/role`, { role: newRole });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/teams", String(teamId), "members"] });
      toast({ title: "Role updated" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err?.message || "Failed to update role", variant: "destructive" });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("DELETE", `/api/teams/${teamId}/members/${member.id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/teams", String(teamId), "members"] });
      toast({ title: "Member removed" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to remove member.", variant: "destructive" });
    },
  });

  const [showSignWaiver, setShowSignWaiver] = useState(false);
  const [selectedWaiverId, setSelectedWaiverId] = useState<number | null>(null);
  const [signName, setSignName] = useState("");
  const [editingCredentials, setEditingCredentials] = useState(false);
  const [credForm, setCredForm] = useState({ username: "", password: "" });
  const [savingCreds, setSavingCreds] = useState(false);
  const [sendingLogin, setSendingLogin] = useState(false);

  const signWaiverMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("POST", `/api/waivers/${selectedWaiverId}/sign`, {
        teamMemberId: member.id,
        signedName: signName,
      });
    },
    onSuccess: () => {
      refetchWaivers();
      setShowSignWaiver(false);
      setSelectedWaiverId(null);
      setSignName("");
      toast({ title: "Waiver signed" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to sign waiver.", variant: "destructive" });
    },
  });

  const assignedFeeIds = new Set(memberFees?.map((f) => f.feeOptionId) || []);
  const availableFees = orgFeeOptions.filter((f) => !assignedFeeIds.has(f.id));
  const signedWaiverIds = new Set(memberWaivers?.map((s) => s.waiverId) || []);
  const unsignedWaivers = orgWaivers.filter((w) => !signedWaiverIds.has(w.id));
  const selectedWaiver = orgWaivers.find((w) => w.id === selectedWaiverId);

  const getInitials = (firstName?: string, lastName?: string) => {
    if (!firstName) return "U";
    return `${firstName[0]}${lastName?.[0] || ""}`.toUpperCase();
  };

  const getRoleBadgeColor = (role: string) => {
    switch (role) {
      case "team_manager":
        return "bg-purple-500/10 text-purple-600 dark:text-purple-400";
      case "coach":
      case "assistant_coach":
        return "bg-blue-500/10 text-blue-600 dark:text-blue-400";
      case "parent":
        return "bg-green-500/10 text-green-600 dark:text-green-400";
      default:
        return "bg-orange-500/10 text-orange-600 dark:text-orange-400";
    }
  };

  const formatRoleLabel = (role: string) => {
    switch (role) {
      case "team_manager": return "Team Manager";
      case "assistant_coach": return "Assistant Coach";
      default: return role.charAt(0).toUpperCase() + role.slice(1);
    }
  };

  return (
    <Card>
      <Collapsible open={isExpanded} onOpenChange={onToggle}>
        <CollapsibleTrigger asChild>
          <CardContent className="p-3 sm:p-4 cursor-pointer hover:bg-muted/50 transition-colors">
            <div className="flex items-center gap-3 sm:gap-4">
              <Avatar className="h-10 w-10 sm:h-12 sm:w-12 shrink-0">
                {member.user?.avatarUrl && (
                  <AvatarImage src={member.user.avatarUrl} alt={member.user?.firstName} />
                )}
                <AvatarFallback>
                  {getInitials(member.user?.firstName, member.user?.lastName)}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <h4 className="font-medium truncate">
                  {member.user
                    ? `${member.user.firstName} ${member.user.lastName}`
                    : "Unknown User"}
                </h4>
                <p className="text-sm text-muted-foreground truncate">{member.user?.email}</p>
                {member.role === "player" && (member.jerseyNumber || member.position) && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                    {member.jerseyNumber && <span>#{member.jerseyNumber}</span>}
                    {member.position && <span>{member.position}</span>}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {canWrite ? (
                  <Select
                    value={member.role}
                    onValueChange={(newRole) => roleChangeMutation.mutate(newRole)}
                  >
                    <SelectTrigger className="h-7 w-auto min-w-[100px] max-w-[140px] text-xs" onClick={(e) => e.stopPropagation()}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="player">Player</SelectItem>
                      <SelectItem value="coach">Coach</SelectItem>
                      <SelectItem value="assistant_coach">Asst. Coach</SelectItem>
                      <SelectItem value="parent">Parent</SelectItem>
                      <SelectItem value="team_manager">Team Manager</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <Badge variant="secondary" className={`${getRoleBadgeColor(member.role)} shrink-0`}>
                    {formatRoleLabel(member.role)}
                  </Badge>
                )}
                {isExpanded ? (
                  <ChevronDown className="h-5 w-5 text-muted-foreground shrink-0" />
                ) : (
                  <ChevronRight className="h-5 w-5 text-muted-foreground shrink-0" />
                )}
              </div>
            </div>
          </CardContent>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="border-t px-3 sm:px-4 pb-3 sm:pb-4 pt-3 space-y-4 overflow-hidden">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h5 className="text-sm font-semibold flex items-center gap-2">
                  <DollarSign className="h-4 w-4" />
                  Assigned Fees
                </h5>
              </div>
              {memberFees && memberFees.length > 0 ? (
                <div className="space-y-2">
                  {memberFees.map((fa) => (
                    <div key={fa.id} className={`rounded-md border p-2 text-sm ${fa.paymentStatus === "paid" ? "bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800" : ""}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium">
                              ${parseFloat(fa.feeOption?.amount || "0").toFixed(2)}
                            </span>
                            <span className="text-muted-foreground">
                              {formatFrequency(fa.feeOption?.frequency || "")}
                            </span>
                            {fa.feeOption?.attendance && fa.feeOption.attendance > 0 && (
                              <span className="text-muted-foreground">
                                ({fa.feeOption.attendance}x)
                              </span>
                            )}
                            {fa.paymentStatus === "paid" ? (
                              <Badge variant="outline" className="bg-green-100 text-green-700 border-green-300 dark:bg-green-900/50 dark:text-green-400 dark:border-green-700 text-xs">
                                <Check className="h-3 w-3 mr-1" /> Paid
                              </Badge>
                            ) : fa.paymentStatus === "failed" ? (
                              <Badge variant="outline" className="bg-red-100 text-red-700 border-red-300 dark:bg-red-900/50 dark:text-red-400 dark:border-red-700 text-xs">
                                Failed
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="bg-yellow-100 text-yellow-700 border-yellow-300 dark:bg-yellow-900/50 dark:text-yellow-400 dark:border-yellow-700 text-xs">
                                Unpaid
                              </Badge>
                            )}
                          </div>
                          {fa.paymentStatus === "paid" && fa.paidAt && (
                            <p className="text-xs text-muted-foreground mt-1">
                              Paid {format(new Date(fa.paidAt), "MMM d, yyyy")}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {fa.paymentStatus !== "paid" && member.userId === currentUserId && (
                            <Button
                              variant="default"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={async () => {
                                try {
                                  const res = await apiRequest("POST", "/api/stripe/create-checkout", {
                                    feeAssignmentId: fa.id,
                                    feeType: "team",
                                  });
                                  const data = await res.json();
                                  if (data.url) {
                                    window.location.href = data.url;
                                  }
                                } catch (err: any) {
                                  toast({ title: "Error", description: "Failed to start payment", variant: "destructive" });
                                }
                              }}
                            >
                              <DollarSign className="h-3 w-3 mr-1" />
                              Pay Now
                            </Button>
                          )}
                          {canWrite && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => removeFeeMutation.mutate(fa.id)}
                              disabled={removeFeeMutation.isPending}
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No fees assigned</p>
              )}
              {canWrite && availableFees.length > 0 && (
                <Select onValueChange={(val) => assignFeeMutation.mutate(parseInt(val))}>
                  <SelectTrigger className="mt-2 h-8 text-sm">
                    <SelectValue placeholder="Assign a fee..." />
                  </SelectTrigger>
                  <SelectContent>
                    {availableFees.map((fee) => (
                      <SelectItem key={fee.id} value={fee.id.toString()}>
                        ${parseFloat(fee.amount).toFixed(2)}{formatFrequency(fee.frequency)}
                        {fee.attendance > 0 ? ` (${fee.attendance}x)` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h5 className="text-sm font-semibold flex items-center gap-2">
                  <FileText className="h-4 w-4" />
                  Waivers
                </h5>
                {unsignedWaivers.length > 0 && (
                  <Badge variant="secondary" className="text-xs">
                    {unsignedWaivers.length} unsigned
                  </Badge>
                )}
              </div>
              {memberWaivers && memberWaivers.length > 0 && (
                <div className="space-y-1 mb-2">
                  {memberWaivers.map((sig) => (
                    <div key={sig.id} className="flex items-center gap-2 rounded-md border p-2 text-sm bg-green-50 dark:bg-green-950/30">
                      <Check className="h-3.5 w-3.5 text-green-600" />
                      <span className="flex-1">{sig.waiver?.title || "Waiver"}</span>
                      <span className="text-xs text-muted-foreground">
                        Signed {format(new Date(sig.signedAt), "MMM d, yyyy")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {unsignedWaivers.length > 0 ? (
                <div className="space-y-1">
                  {unsignedWaivers.map((w) => (
                    <div key={w.id} className="flex items-center justify-between rounded-md border p-2 text-sm">
                      <span className="text-muted-foreground">{w.title}</span>
                      {canWrite && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            setSelectedWaiverId(w.id);
                            setSignName("");
                            setShowSignWaiver(true);
                          }}
                        >
                          Sign
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              ) : memberWaivers && memberWaivers.length === 0 && orgWaivers.length === 0 ? (
                <p className="text-sm text-muted-foreground">No waivers for this organization</p>
              ) : unsignedWaivers.length === 0 && memberWaivers && memberWaivers.length > 0 ? (
                <p className="text-sm text-green-600">All waivers signed</p>
              ) : null}
            </div>

            {canWrite && member.user && (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2">
                  <h5 className="text-sm font-semibold flex items-center gap-2">
                    <KeyRound className="h-4 w-4" />
                    Login Credentials
                  </h5>
                  <div className="flex flex-wrap gap-2">
                    {member.user?.email && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        disabled={sendingLogin}
                        onClick={async () => {
                          setSendingLogin(true);
                          try {
                            await apiRequest("POST", `/api/teams/${teamId}/members/${member.id}/send-login-info`);
                            toast({ title: "Login info sent", description: `Email sent to ${member.user?.email}` });
                          } catch (err: any) {
                            toast({ title: "Error", description: err?.message || "Failed to send", variant: "destructive" });
                          } finally {
                            setSendingLogin(false);
                          }
                        }}
                      >
                        {sendingLogin ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Mail className="h-3.5 w-3.5 mr-1" />}
                        Send Login Info
                      </Button>
                    )}
                    <Button
                      variant={editingCredentials ? "secondary" : "outline"}
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => {
                        if (editingCredentials) {
                          setEditingCredentials(false);
                        } else {
                          setCredForm({ username: (member.user as any)?.username || "", password: "" });
                          setEditingCredentials(true);
                        }
                      }}
                    >
                      <PenLine className="h-3.5 w-3.5 mr-1" />
                      {editingCredentials ? "Cancel" : "Edit Credentials"}
                    </Button>
                  </div>
                </div>
                <div className="text-sm text-muted-foreground">
                  Username: <span className="font-mono text-foreground">{(member.user as any).username}</span>
                </div>
                {editingCredentials && (
                  <div className="mt-3 space-y-3 rounded-md border p-3 bg-muted/30">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium text-muted-foreground mb-1 block">Username</label>
                        <Input
                          value={credForm.username}
                          onChange={(e) => setCredForm(f => ({ ...f, username: e.target.value }))}
                          placeholder="Min 3 characters"
                          className="h-8 text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-muted-foreground mb-1 block">New Password</label>
                        <Input
                          type="password"
                          value={credForm.password}
                          onChange={(e) => setCredForm(f => ({ ...f, password: e.target.value }))}
                          placeholder="Leave blank to keep current"
                          className="h-8 text-sm"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        disabled={savingCreds || (!credForm.username && !credForm.password)}
                        onClick={async () => {
                          setSavingCreds(true);
                          try {
                            const payload: any = {};
                            if (credForm.username && credForm.username !== (member.user as any)?.username) {
                              payload.username = credForm.username;
                            }
                            if (credForm.password) {
                              payload.password = credForm.password;
                            }
                            if (Object.keys(payload).length === 0) {
                              toast({ title: "No changes", description: "No changes were made" });
                              return;
                            }
                            await apiRequest("PATCH", `/api/teams/${teamId}/members/${member.id}/credentials`, payload);
                            queryClient.invalidateQueries({ queryKey: ["/api/teams", String(teamId), "members"] });
                            toast({ title: "Credentials updated" });
                            setEditingCredentials(false);
                          } catch (err: any) {
                            toast({ title: "Error", description: err?.message || "Failed to update", variant: "destructive" });
                          } finally {
                            setSavingCreds(false);
                          }
                        }}
                      >
                        {savingCreds ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                        Save Credentials
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {canWrite && (
              <div className="pt-2 border-t">
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive hover:bg-destructive/10 h-8 text-xs"
                  onClick={() => {
                    if (confirm(`Remove ${member.user?.firstName || "this member"} from the team?`)) {
                      removeMemberMutation.mutate();
                    }
                  }}
                  disabled={removeMemberMutation.isPending}
                >
                  <UserMinus className="h-3.5 w-3.5 mr-1" />
                  Remove from Team
                </Button>
              </div>
            )}
          </div>

          {showSignWaiver && selectedWaiver && (
            <WaiverSignDialog
              waiver={selectedWaiver}
              open={showSignWaiver}
              signName={signName}
              onSignNameChange={setSignName}
              onClose={() => setShowSignWaiver(false)}
              onSign={() => signWaiverMutation.mutate()}
              isPending={signWaiverMutation.isPending}
            />
          )}
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

const inviteMemberSchema = z.object({
  email: z.string().email("Please enter a valid email"),
  role: z.enum(["player", "parent", "team_manager", "coach", "assistant_coach"]),
  jerseyNumber: z.string().optional(),
  position: z.string().optional(),
});

type InviteMemberForm = z.infer<typeof inviteMemberSchema>;

export default function TeamDetail() {
  const params = useParams();
  const teamId = params.id;
  const { user } = useAuth();
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [inviteSent, setInviteSent] = useState(false);
  const [expandedMemberId, setExpandedMemberId] = useState<number | null>(null);
  const { toast } = useToast();
  const { canWrite } = useCanWriteTeam(teamId ? parseInt(teamId) : undefined);

  const { data: team, isLoading: teamLoading } = useQuery<Team>({
    queryKey: ["/api/teams", teamId],
  });

  const { data: members, isLoading: membersLoading } = useQuery<TeamMemberWithUser[]>({
    queryKey: ["/api/teams", teamId, "members"],
    enabled: !!teamId,
  });

  const { data: events, isLoading: eventsLoading } = useQuery<EventWithRsvp[]>({
    queryKey: ["/api/teams", teamId, "events"],
    enabled: !!teamId,
  });

  const { data: pendingInvites } = useQuery<InvitationWithInviter[]>({
    queryKey: ["/api/teams", teamId, "invitations"],
    enabled: !!teamId && canWrite,
  });

  const { data: orgFeeOptions } = useQuery<FeeOption[]>({
    queryKey: ["/api/organizations", team?.organizationId, "fees"],
    enabled: !!team?.organizationId,
  });

  const { data: attendanceData } = useQuery<Record<string, AttendanceUsage | null>>({
    queryKey: ["/api/teams", teamId, "attendance"],
    enabled: !!teamId,
  });

  const { data: organization } = useQuery<Organization>({
    queryKey: ["/api/organizations", team?.organizationId],
    enabled: !!team?.organizationId,
  });

  const { data: orgWaivers } = useQuery<Waiver[]>({
    queryKey: ["/api/organizations", team?.organizationId, "waivers"],
    enabled: !!team?.organizationId,
  });

  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [addMemberData, setAddMemberData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    username: "",
    password: "",
    dateOfBirth: "",
    address: "",
    role: "player",
  });
  const [showWaiverDialog, setShowWaiverDialog] = useState(false);
  const [newMemberId, setNewMemberId] = useState<number | null>(null);
  const [memberSignedName, setMemberSignedName] = useState("");
  const [signedWaivers, setSignedWaivers] = useState<Set<number>>(new Set());
  const [waiverSignNames, setWaiverSignNames] = useState<Record<number, string>>({});

  const [selectedMemberForFee, setSelectedMemberForFee] = useState<number | null>(null);
  const [selectedFeeToAssign, setSelectedFeeToAssign] = useState<string>("");

  const memberFeesQueries = useQuery<Record<number, MemberFeeAssignment[]>>({
    queryKey: ["/api/team-member-fees", teamId],
    queryFn: async () => {
      if (!members) return {};
      const results: Record<number, MemberFeeAssignment[]> = {};
      for (const member of members) {
        const res = await fetch(`/api/team-members/${member.id}/fees`, { credentials: "include" });
        if (res.ok) {
          results[member.id] = await res.json();
        }
      }
      return results;
    },
    enabled: !!members && members.length > 0,
  });

  const assignFeeMutation = useMutation({
    mutationFn: async ({ memberId, feeOptionId }: { memberId: number; feeOptionId: number }) => {
      return apiRequest("POST", `/api/team-members/${memberId}/fees`, { feeOptionId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/team-member-fees", teamId] });
      setSelectedMemberForFee(null);
      setSelectedFeeToAssign("");
      toast({ title: "Fee assigned", description: "Fee option has been assigned to the member." });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to assign fee.", variant: "destructive" });
    },
  });

  const removeFeeMutation = useMutation({
    mutationFn: async (assignmentId: number) => {
      return apiRequest("DELETE", `/api/team-member-fees/${assignmentId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/team-member-fees", teamId] });
      toast({ title: "Fee removed", description: "Fee assignment has been removed." });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to remove fee.", variant: "destructive" });
    },
  });

  const form = useForm<InviteMemberForm>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: {
      email: "",
      role: "player",
      jerseyNumber: "",
      position: "",
    },
  });

  const inviteMutation = useMutation({
    mutationFn: async (data: InviteMemberForm) => {
      const res = await apiRequest("POST", `/api/teams/${teamId}/invite`, data);
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/teams", teamId, "invitations"] });
      setInviteSent(true);
      form.reset();
      if (data.emailSent) {
        toast({
          title: "Invitation emailed",
          description: `An invitation email has been sent to ${data.invitation.email}.`,
        });
      } else {
        toast({
          title: "Invitation created",
          description: "Email couldn't be sent. Copy the invite link below to share manually.",
          duration: 8000,
        });
      }
    },
    onError: (error: any) => {
      const message = error?.message || "Failed to send invitation. Please try again.";
      toast({
        title: "Error",
        description: message,
        variant: "destructive",
      });
    },
  });

  const deleteInviteMutation = useMutation({
    mutationFn: async (inviteId: number) => {
      await apiRequest("DELETE", `/api/teams/${teamId}/invitations/${inviteId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/teams", teamId, "invitations"] });
      toast({ title: "Invitation removed" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to remove invitation.", variant: "destructive" });
    },
  });

  const rsvpMutation = useMutation({
    mutationFn: async ({ eventId, status }: { eventId: number; status: string }) => {
      return apiRequest("POST", `/api/events/${eventId}/rsvp`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/teams", teamId, "events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/teams", teamId, "attendance"] });
      toast({
        title: "RSVP updated",
        description: "Your response has been recorded.",
      });
    },
  });

  const addMemberMutation = useMutation({
    mutationFn: async (data: typeof addMemberData) => {
      const res = await apiRequest("POST", `/api/teams/${teamId}/members`, data);
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/teams", teamId, "members"] });
      setIsAddMemberOpen(false);
      const fullName = (addMemberData.firstName + " " + addMemberData.lastName).trim();
      setMemberSignedName(fullName);
      setAddMemberData({ firstName: "", lastName: "", email: "", username: "", password: "", dateOfBirth: "", address: "", role: "player" });
      toast({ title: "Member added", description: "Member has been added to the team." });

      if (orgWaivers && orgWaivers.length > 0 && data?.id) {
        setNewMemberId(data.id);
        setShowWaiverDialog(true);
      }
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error?.message || "Failed to add member.", variant: "destructive" });
    },
  });

  const signWaiverMutation = useMutation({
    mutationFn: async ({ waiverId, signedName }: { waiverId: number; signedName: string }) => {
      return apiRequest("POST", `/api/waivers/${waiverId}/sign`, { teamMemberId: newMemberId, signedName });
    },
    onSuccess: (_, variables) => {
      setSignedWaivers(prev => { const next = new Set(Array.from(prev)); next.add(variables.waiverId); return next; });
      toast({ title: "Waiver signed", description: "Waiver has been signed successfully." });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to sign waiver.", variant: "destructive" });
    },
  });

  const onSubmit = (data: InviteMemberForm) => {
    setInviteSent(false);
    inviteMutation.mutate(data);
  };


  const getRoleBadge = (role: string) => {
    switch (role) {
      case "team_manager":
        return "bg-purple-500/10 text-purple-600 dark:text-purple-400";
      case "coach":
      case "assistant_coach":
        return "bg-blue-500/10 text-blue-600 dark:text-blue-400";
      case "parent":
        return "bg-green-500/10 text-green-600 dark:text-green-400";
      default:
        return "bg-orange-500/10 text-orange-600 dark:text-orange-400";
    }
  };

  const formatRoleName = (role: string) => {
    switch (role) {
      case "team_manager": return "Team Manager";
      case "assistant_coach": return "Assistant Coach";
      default: return role.charAt(0).toUpperCase() + role.slice(1);
    }
  };

  const getInitials = (firstName?: string, lastName?: string) => {
    if (!firstName) return "U";
    return `${firstName[0]}${lastName?.[0] || ""}`.toUpperCase();
  };

  const players = members?.filter((m) => m.role === "player") || [];
  const coaches = members?.filter((m) => m.role === "coach" || m.role === "assistant_coach") || [];
  const parents = members?.filter((m) => m.role === "parent") || [];
  const teamManagers = members?.filter((m) => m.role === "team_manager") || [];
  const activePendingInvites = pendingInvites?.filter((i) => i.status === "pending") || [];

  if (teamLoading) {
    return (
      <div className="p-3 sm:p-6">
        <Skeleton className="h-10 w-64 mb-6" />
        <Skeleton className="h-[400px] w-full" />
      </div>
    );
  }

  if (!team) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh]">
        <Users className="h-16 w-16 text-muted-foreground/50" />
        <h2 className="mt-4 text-xl font-semibold">Team not found</h2>
        <Button variant="outline" className="mt-4" asChild>
          <Link href="/teams">Back to Teams</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-6 p-3 sm:p-6">
      <div className="flex items-center gap-4 flex-wrap">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/teams">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold truncate" data-testid="text-team-name">{team.name}</h1>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <Badge variant="secondary">{team.sport}</Badge>
            {team.ageGroup && <Badge variant="outline">{team.ageGroup}</Badge>}
            {team.season && <Badge variant="outline">{team.season}</Badge>}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/messages?team=${team.id}`} aria-label="Chat">
              <MessageSquare className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Chat</span>
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/calendar?team=${team.id}`} aria-label="Schedule">
              <Calendar className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Schedule</span>
            </Link>
          </Button>
        </div>
      </div>

      <Tabs defaultValue="roster" className="w-full">
        <TabsList className="w-full sm:w-auto overflow-x-auto">
          <TabsTrigger value="roster" data-testid="tab-roster">
            <Users className="mr-2 h-4 w-4" />
            Roster
          </TabsTrigger>
          <TabsTrigger value="events" data-testid="tab-events">
            <Calendar className="mr-2 h-4 w-4" />
            Events
          </TabsTrigger>
          <TabsTrigger value="fees" data-testid="tab-team-fees">
            <DollarSign className="mr-2 h-4 w-4" />
            Fees
          </TabsTrigger>
          <TabsTrigger value="tournaments" data-testid="tab-tournaments">
            <Trophy className="mr-2 h-4 w-4" />
            Tournaments
          </TabsTrigger>
        </TabsList>

        <TabsContent value="roster" className="mt-3 sm:mt-6">
          <div className="flex justify-between items-center gap-4 mb-4 flex-wrap">
            <h2 className="text-xl font-semibold">Team Roster</h2>
            {canWrite && (
              <div className="flex gap-2 flex-wrap">
                <Dialog open={isInviteOpen} onOpenChange={(open) => {
                  setIsInviteOpen(open);
                  if (!open) {
                    setInviteSent(false);
                    form.reset();
                  }
                }}>
                  <DialogTrigger asChild>
                    <Button data-testid="button-invite-member">
                      <Send className="mr-2 h-4 w-4" />
                      Invite Member
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-md">
                    <DialogHeader>
                      <DialogTitle>Invite Team Member</DialogTitle>
                    </DialogHeader>
                    <Form {...form}>
                      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                        <FormField
                          control={form.control}
                          name="email"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Email Address</FormLabel>
                              <FormControl>
                                <Input
                                  type="email"
                                  placeholder="member@example.com"
                                  data-testid="input-invite-email"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="role"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Role</FormLabel>
                              <Select onValueChange={field.onChange} value={field.value}>
                                <FormControl>
                                  <SelectTrigger data-testid="select-invite-role">
                                    <SelectValue placeholder="Select role" />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value="player">Player</SelectItem>
                                  <SelectItem value="parent">Parent</SelectItem>
                                  <SelectItem value="coach">Coach</SelectItem>
                                  <SelectItem value="assistant_coach">Assistant Coach</SelectItem>
                                  <SelectItem value="team_manager">Team Manager</SelectItem>
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        {form.watch("role") === "player" && (
                          <>
                            <FormField
                              control={form.control}
                              name="jerseyNumber"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Jersey Number</FormLabel>
                                  <FormControl>
                                    <Input
                                      placeholder="e.g., 10"
                                      data-testid="input-jersey-number"
                                      {...field}
                                    />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                            <FormField
                              control={form.control}
                              name="position"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Position</FormLabel>
                                  <FormControl>
                                    <Input
                                      placeholder="e.g., Forward"
                                      data-testid="input-position"
                                      {...field}
                                    />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          </>
                        )}

                        {inviteSent && (
                          <div className="rounded-md border border-primary/30 bg-primary/5 p-4" data-testid="invite-sent-confirmation">
                            <div className="flex items-center gap-3">
                              <div className="rounded-full bg-primary/10 p-2">
                                <Check className="h-5 w-5 text-primary" />
                              </div>
                              <div>
                                <p className="text-sm font-medium">Invitation emailed successfully</p>
                                <p className="text-xs text-muted-foreground mt-1">
                                  The invitation has been sent. They will receive an email with a link to join the team.
                                </p>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="flex justify-end gap-3">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setIsInviteOpen(false)}
                          >
                            {inviteSent ? "Done" : "Cancel"}
                          </Button>
                          {!inviteSent && (
                            <Button
                              type="submit"
                              disabled={inviteMutation.isPending}
                              data-testid="button-send-invite"
                            >
                              {inviteMutation.isPending ? "Sending..." : "Send Invite"}
                            </Button>
                          )}
                        </div>
                      </form>
                    </Form>
                  </DialogContent>
                </Dialog>
                {canWrite && (<>
                <Dialog open={isAddMemberOpen} onOpenChange={(open) => {
                  setIsAddMemberOpen(open);
                  if (!open) {
                    setAddMemberData({ firstName: "", lastName: "", email: "", username: "", password: "", dateOfBirth: "", address: "", role: "player" });
                  }
                }}>
                  <DialogTrigger asChild>
                    <Button variant="outline" data-testid="button-add-member">
                      <Plus className="mr-2 h-4 w-4" />
                      Add Member
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-md">
                    <DialogHeader>
                      <DialogTitle>Add Team Member</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-sm font-medium">First Name</label>
                          <Input
                            placeholder="First name"
                            value={addMemberData.firstName}
                            onChange={(e) => setAddMemberData(prev => ({ ...prev, firstName: e.target.value }))}
                            data-testid="input-add-first-name"
                          />
                        </div>
                        <div>
                          <label className="text-sm font-medium">Last Name</label>
                          <Input
                            placeholder="Last name"
                            value={addMemberData.lastName}
                            onChange={(e) => setAddMemberData(prev => ({ ...prev, lastName: e.target.value }))}
                            data-testid="input-add-last-name"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-sm font-medium">Email</label>
                        <Input
                          type="email"
                          placeholder="member@example.com"
                          value={addMemberData.email}
                          onChange={(e) => setAddMemberData(prev => ({ ...prev, email: e.target.value }))}
                          data-testid="input-add-email"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-sm font-medium">Username</label>
                          <Input
                            placeholder="Username for login"
                            value={addMemberData.username}
                            onChange={(e) => setAddMemberData(prev => ({ ...prev, username: e.target.value }))}
                            data-testid="input-add-username"
                          />
                        </div>
                        <div>
                          <label className="text-sm font-medium">Password</label>
                          <Input
                            type="password"
                            placeholder="Password for login"
                            value={addMemberData.password}
                            onChange={(e) => setAddMemberData(prev => ({ ...prev, password: e.target.value }))}
                            data-testid="input-add-password"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-sm font-medium">Date of Birth</label>
                        <Input
                          type="date"
                          value={addMemberData.dateOfBirth}
                          onChange={(e) => setAddMemberData(prev => ({ ...prev, dateOfBirth: e.target.value }))}
                          data-testid="input-add-dob"
                        />
                      </div>
                      <div>
                        <label className="text-sm font-medium">Address</label>
                        <Input
                          placeholder="Full address"
                          value={addMemberData.address}
                          onChange={(e) => setAddMemberData(prev => ({ ...prev, address: e.target.value }))}
                          data-testid="input-add-address"
                        />
                      </div>
                      <div>
                        <label className="text-sm font-medium">Role</label>
                        <Select 
                          value={addMemberData.role} 
                          onValueChange={(val) => setAddMemberData(prev => ({ ...prev, role: val }))}
                        >
                          <SelectTrigger data-testid="select-add-role">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="player">Player / Member</SelectItem>
                            <SelectItem value="parent">Parent</SelectItem>
                            <SelectItem value="coach">Coach</SelectItem>
                            <SelectItem value="assistant_coach">Assistant Coach</SelectItem>
                            <SelectItem value="team_manager">Team Manager</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex justify-end gap-3">
                        <Button variant="outline" type="button" onClick={() => setIsAddMemberOpen(false)}>
                          Cancel
                        </Button>
                        <Button
                          onClick={() => addMemberMutation.mutate(addMemberData)}
                          disabled={addMemberMutation.isPending || !addMemberData.email || !addMemberData.firstName || !addMemberData.username || !addMemberData.password}
                          data-testid="button-submit-add-member"
                        >
                          {addMemberMutation.isPending ? "Adding..." : "Add Member"}
                        </Button>
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
                <Dialog open={showWaiverDialog} onOpenChange={setShowWaiverDialog}>
                  <DialogContent className="max-w-2xl w-[95vw] sm:w-full max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                      <DialogTitle>Sign Required Waivers</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                      <p className="text-sm text-muted-foreground">
                        Please read and sign each waiver below. All waivers must be signed for this member.
                      </p>
                      <p className="text-sm font-medium">
                        {signedWaivers.size} of {orgWaivers?.length || 0} waivers signed
                      </p>
                      {orgWaivers?.map((waiver) => (
                        <Card key={waiver.id} className={signedWaivers.has(waiver.id) ? "border-green-500/50 bg-green-50/30 dark:bg-green-950/10" : ""}>
                          <CardContent className="p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <h4 className="font-semibold text-base">{waiver.title}</h4>
                              {signedWaivers.has(waiver.id) && (
                                <Badge className="bg-green-600 text-white" data-testid={`badge-waiver-signed-${waiver.id}`}>Signed</Badge>
                              )}
                            </div>
                            <div className="max-h-48 overflow-y-auto rounded border bg-muted/30 p-3">
                              <p className="text-sm whitespace-pre-wrap">{waiver.content}</p>
                            </div>
                            {!signedWaivers.has(waiver.id) && (
                              <div className="space-y-2">
                                <label className="text-sm font-medium">Type full name to sign</label>
                                <div className="flex gap-2">
                                  <Input
                                    placeholder="Full legal name"
                                    value={waiverSignNames[waiver.id] ?? memberSignedName}
                                    onChange={(e) => setWaiverSignNames(prev => ({ ...prev, [waiver.id]: e.target.value }))}
                                    data-testid={`input-sign-name-${waiver.id}`}
                                  />
                                  <Button
                                    variant="default"
                                    onClick={() => {
                                      const name = (waiverSignNames[waiver.id] ?? memberSignedName).trim();
                                      if (name) {
                                        signWaiverMutation.mutate({ waiverId: waiver.id, signedName: name });
                                      }
                                    }}
                                    disabled={signWaiverMutation.isPending || !(waiverSignNames[waiver.id] ?? memberSignedName).trim()}
                                    data-testid={`button-sign-waiver-${waiver.id}`}
                                  >
                                    Sign
                                  </Button>
                                </div>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      ))}
                      <div className="flex justify-end">
                        <Button onClick={() => { setShowWaiverDialog(false); setSignedWaivers(new Set()); setNewMemberId(null); setWaiverSignNames({}); }} data-testid="button-done-waivers">
                          Done
                        </Button>
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
                </>)}
              </div>
            )}
          </div>

          {activePendingInvites.length > 0 && canWrite && (
            <div className="mb-6">
              <h3 className="text-lg font-medium mb-3 flex items-center gap-2">
                <Mail className="h-5 w-5 text-muted-foreground" />
                Pending Invitations ({activePendingInvites.length})
              </h3>
              <div className="grid gap-3 lg:grid-cols-2">
                {activePendingInvites.map((invite) => (
                  <Card key={invite.id} data-testid={`invite-card-${invite.id}`}>
                    <CardContent className="p-4">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-10 w-10 shrink-0">
                          <AvatarFallback className="bg-muted text-muted-foreground">
                            <Mail className="h-5 w-5" />
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <h4 className="font-medium truncate text-sm">{invite.email}</h4>
                          <p className="text-xs text-muted-foreground">
                            Invited {format(new Date(invite.createdAt), "MMM d, yyyy")}
                          </p>
                          <div className="flex flex-wrap gap-1 mt-1">
                            <Badge variant="outline" className="text-amber-600 dark:text-amber-400 border-amber-300 dark:border-amber-700 text-xs">
                              Pending
                            </Badge>
                            <Badge variant="secondary" className={`${getRoleBadge(invite.role)} text-xs`}>
                              {formatRoleName(invite.role)}
                            </Badge>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              const link = `${window.location.origin}/invite/${invite.token}`;
                              try {
                                await navigator.clipboard.writeText(link);
                                toast({ title: "Link copied", description: "Invite link copied to clipboard." });
                              } catch {
                                prompt("Copy this invite link:", link);
                              }
                            }}
                          >
                            <Copy className="h-4 w-4 mr-1" />
                            <span className="hidden sm:inline">Copy Link</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive hover:text-destructive"
                            onClick={() => deleteInviteMutation.mutate(invite.id)}
                            disabled={deleteInviteMutation.isPending}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {membersLoading ? (
            <div className="grid gap-4 md:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-20 w-full" />
              ))}
            </div>
          ) : members && members.length > 0 ? (
            <div className="space-y-6">
              {players.length > 0 && (
                <div>
                  <h3 className="text-lg font-medium mb-3 flex items-center gap-2">
                    <Trophy className="h-5 w-5 text-orange-500" />
                    Players ({players.length})
                  </h3>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {players.map((member) => (
                      <TeamMemberManageCard
                        key={member.id}
                        member={member}
                        isExpanded={expandedMemberId === member.id}
                        onToggle={() => setExpandedMemberId(expandedMemberId === member.id ? null : member.id)}
                        canWrite={canWrite}
                        teamId={parseInt(teamId!)}
                        feeOptions={orgFeeOptions || []}
                        orgWaivers={orgWaivers || []}
                        currentUserId={user?.id || ""}
                      />
                    ))}
                  </div>
                </div>
              )}

              {coaches.length > 0 && (
                <div>
                  <h3 className="text-lg font-medium mb-3">Coaches ({coaches.length})</h3>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {coaches.map((member) => (
                      <TeamMemberManageCard
                        key={member.id}
                        member={member}
                        isExpanded={expandedMemberId === member.id}
                        onToggle={() => setExpandedMemberId(expandedMemberId === member.id ? null : member.id)}
                        canWrite={canWrite}
                        teamId={parseInt(teamId!)}
                        feeOptions={orgFeeOptions || []}
                        orgWaivers={orgWaivers || []}
                        currentUserId={user?.id || ""}
                      />
                    ))}
                  </div>
                </div>
              )}

              {parents.length > 0 && (
                <div>
                  <h3 className="text-lg font-medium mb-3">Parents ({parents.length})</h3>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {parents.map((member) => (
                      <TeamMemberManageCard
                        key={member.id}
                        member={member}
                        isExpanded={expandedMemberId === member.id}
                        onToggle={() => setExpandedMemberId(expandedMemberId === member.id ? null : member.id)}
                        canWrite={canWrite}
                        teamId={parseInt(teamId!)}
                        feeOptions={orgFeeOptions || []}
                        orgWaivers={orgWaivers || []}
                        currentUserId={user?.id || ""}
                      />
                    ))}
                  </div>
                </div>
              )}

              {teamManagers.length > 0 && (
                <div>
                  <h3 className="text-lg font-medium mb-3">Team Managers ({teamManagers.length})</h3>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {teamManagers.map((member) => (
                      <TeamMemberManageCard
                        key={member.id}
                        member={member}
                        isExpanded={expandedMemberId === member.id}
                        onToggle={() => setExpandedMemberId(expandedMemberId === member.id ? null : member.id)}
                        canWrite={canWrite}
                        teamId={parseInt(teamId!)}
                        feeOptions={orgFeeOptions || []}
                        orgWaivers={orgWaivers || []}
                        currentUserId={user?.id || ""}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12">
                <Users className="h-16 w-16 text-muted-foreground/50" />
                <h3 className="mt-4 text-lg font-semibold">No Members Yet</h3>
                <p className="mt-1 text-muted-foreground">
                  Invite players, coaches, and parents to your team.
                </p>
                {canWrite && (
                  <Button className="mt-6" onClick={() => setIsInviteOpen(true)} data-testid="button-invite-first-member">
                    <Send className="mr-2 h-4 w-4" />
                    Invite First Member
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="events" className="mt-3 sm:mt-6">
          <div className="flex justify-between items-center gap-4 mb-4 flex-wrap">
            <h2 className="text-xl font-semibold">Team Events</h2>
            <Button asChild>
              <Link href="/calendar" data-testid="button-schedule-event">
                <Plus className="mr-2 h-4 w-4" />
                Schedule Event
              </Link>
            </Button>
          </div>

          {eventsLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-32 w-full" />
              ))}
            </div>
          ) : events && events.length > 0 ? (
            <div className="space-y-4">
              {events.map((event) => (
                <Card key={event.id} data-testid={`event-card-${event.id}`}>
                  <CardContent className="p-4">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
                      <div className="flex gap-3 sm:gap-4">
                        <div className="flex flex-col items-center justify-center rounded-lg bg-muted p-2 sm:p-3 text-center min-w-[60px] sm:min-w-[70px]">
                          <span className="text-xs font-medium text-muted-foreground">
                            {format(new Date(event.startTime), "MMM")}
                          </span>
                          <span className="text-2xl font-bold">
                            {format(new Date(event.startTime), "dd")}
                          </span>
                        </div>
                        <div>
                          <h4 className="font-medium">{event.title}</h4>
                          <Badge variant="secondary" className="mt-1">
                            {event.eventType}
                          </Badge>
                          <div className="mt-2 space-y-1 text-sm text-muted-foreground">
                            <div className="flex items-center gap-2">
                              <Clock className="h-4 w-4" />
                              {format(new Date(event.startTime), "h:mm a")} -{" "}
                              {format(new Date(event.endTime), "h:mm a")}
                            </div>
                            {event.location && (
                              <div className="flex items-center gap-2">
                                <MapPin className="h-4 w-4" />
                                {event.location}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex sm:flex-col items-center sm:items-end gap-2">
                        <span className="text-sm text-muted-foreground">RSVP</span>
                        <div className="flex gap-1">
                          <Button
                            size="icon"
                            variant={event.userRsvp?.status === "going" ? "default" : "outline"}
                            onClick={() =>
                              rsvpMutation.mutate({ eventId: event.id, status: "going" })
                            }
                            data-testid={`rsvp-going-${event.id}`}
                          >
                            <Check className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant={event.userRsvp?.status === "maybe" ? "default" : "outline"}
                            onClick={() =>
                              rsvpMutation.mutate({ eventId: event.id, status: "maybe" })
                            }
                            data-testid={`rsvp-maybe-${event.id}`}
                          >
                            <HelpCircle className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant={event.userRsvp?.status === "not_going" ? "default" : "outline"}
                            onClick={() =>
                              rsvpMutation.mutate({ eventId: event.id, status: "not_going" })
                            }
                            data-testid={`rsvp-not-going-${event.id}`}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                        <a
                          href={`/api/events/${event.id}/ical`}
                          download
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary/80 transition-colors mt-1"
                          data-testid={`add-to-calendar-${event.id}`}
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          Add to Calendar
                        </a>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12">
                <Calendar className="h-16 w-16 text-muted-foreground/50" />
                <h3 className="mt-4 text-lg font-semibold">No Events Yet</h3>
                <p className="mt-1 text-muted-foreground">
                  Schedule practices, games, and more.
                </p>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="fees" className="mt-3 sm:mt-6">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <h2 className="text-xl font-semibold">Member Fee Assignments</h2>
              {orgFeeOptions && orgFeeOptions.length > 0 && (
                <Badge variant="outline">
                  {orgFeeOptions.length} fee option{orgFeeOptions.length !== 1 ? "s" : ""} available
                </Badge>
              )}
            </div>

            {!orgFeeOptions || orgFeeOptions.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <DollarSign className="h-12 w-12 text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No fee options configured for this organization</p>
                  {team?.organizationId && (
                    <Link href={`/organizations/${team.organizationId}`}>
                      <Button variant="outline" className="mt-3" data-testid="link-manage-org-fees">
                        Manage Organization Fees
                      </Button>
                    </Link>
                  )}
                </CardContent>
              </Card>
            ) : members && members.length > 0 ? (
              <div className="space-y-3">
                {members.map((member) => {
                  const memberFees = memberFeesQueries.data?.[member.id] || [];
                  const isAssigning = selectedMemberForFee === member.id;
                  const assignedFeeIds = memberFees.map((f) => f.feeOptionId);
                  const availableFees = orgFeeOptions.filter((f) => !assignedFeeIds.includes(f.id));

                  return (
                    <Card key={member.id} data-testid={`fee-member-card-${member.id}`}>
                      <CardContent className="p-4">
                        <div className="flex items-center gap-3 mb-3 flex-wrap">
                          <Avatar className="h-10 w-10 shrink-0">
                            {member.user?.avatarUrl && (
                              <AvatarImage src={member.user.avatarUrl} alt={member.user?.firstName} />
                            )}
                            <AvatarFallback className="bg-primary/10 text-primary">
                              {getInitials(member.user?.firstName, member.user?.lastName)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <h4 className="font-medium text-sm truncate">
                              {member.user
                                ? `${member.user.firstName} ${member.user.lastName}`
                                : "Unknown"}
                            </h4>
                            <Badge variant="secondary" className={getRoleBadge(member.role)}>
                              {formatRoleName(member.role)}
                            </Badge>
                          </div>
                          {canWrite && availableFees.length > 0 && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="shrink-0"
                              onClick={() => {
                                setSelectedMemberForFee(isAssigning ? null : member.id);
                                setSelectedFeeToAssign("");
                              }}
                              data-testid={`button-assign-fee-${member.id}`}
                            >
                              <Plus className="mr-1 h-4 w-4" />
                              Assign Fee
                            </Button>
                          )}
                        </div>

                        {isAssigning && canWrite && (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3 mb-3 p-3 rounded-md bg-muted">
                            <Select
                              value={selectedFeeToAssign}
                              onValueChange={setSelectedFeeToAssign}
                            >
                              <SelectTrigger className="flex-1" data-testid={`select-fee-for-${member.id}`}>
                                <SelectValue placeholder="Select a fee option" />
                              </SelectTrigger>
                              <SelectContent>
                                {availableFees.map((fee) => (
                                  <SelectItem key={fee.id} value={String(fee.id)}>
                                    ${parseFloat(fee.amount).toFixed(2)} / {fee.frequency}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button
                              size="sm"
                              disabled={!selectedFeeToAssign || assignFeeMutation.isPending}
                              onClick={() => {
                                if (selectedFeeToAssign) {
                                  assignFeeMutation.mutate({
                                    memberId: member.id,
                                    feeOptionId: parseInt(selectedFeeToAssign),
                                  });
                                }
                              }}
                              data-testid={`button-confirm-assign-${member.id}`}
                            >
                              {assignFeeMutation.isPending ? "Assigning..." : "Assign"}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => {
                                setSelectedMemberForFee(null);
                                setSelectedFeeToAssign("");
                              }}
                              data-testid={`button-cancel-assign-${member.id}`}
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        )}

                        {memberFees.length > 0 ? (
                          <div className="space-y-3">
                            <div className="flex flex-wrap gap-2">
                              {memberFees.map((assignment) => (
                                <div
                                  key={assignment.id}
                                  className="flex items-center gap-2 rounded-md bg-muted px-3 py-1.5"
                                  data-testid={`fee-assignment-${assignment.id}`}
                                >
                                  <DollarSign className="h-3.5 w-3.5 text-muted-foreground" />
                                  <span className="text-sm font-medium">
                                    ${parseFloat(assignment.feeOption?.amount || "0").toFixed(2)}
                                  </span>
                                  <span className="text-xs text-muted-foreground">
                                    {assignment.feeOption?.frequency}
                                  </span>
                                  {canWrite && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-6 w-6"
                                      onClick={() => removeFeeMutation.mutate(assignment.id)}
                                      disabled={removeFeeMutation.isPending}
                                      data-testid={`button-remove-fee-${assignment.id}`}
                                    >
                                      <Trash2 className="h-3 w-3 text-destructive" />
                                    </Button>
                                  )}
                                </div>
                              ))}
                            </div>
                            {(() => {
                              const usage = attendanceData?.[member.userId];
                              if (!usage) return null;
                              const remaining = usage.limit - usage.used;
                              const freqLabel = usage.frequency === "weekly" ? "wk" : usage.frequency === "monthly" ? "mo" : "yr";
                              const isLow = remaining <= Math.ceil(usage.limit * 0.2);
                              return (
                                <div
                                  className={`flex items-center gap-2 sm:gap-3 rounded-md px-2 sm:px-3 py-2 flex-wrap ${isLow ? "bg-destructive/10" : "bg-muted"}`}
                                  data-testid={`attendance-usage-${member.id}`}
                                >
                                  <Activity className={`h-4 w-4 shrink-0 ${isLow ? "text-destructive" : "text-muted-foreground"}`} />
                                  <div className="flex-1 min-w-0">
                                    <span className="text-sm font-medium">
                                      {usage.used}/{usage.limit} attended
                                    </span>
                                    <span className="text-xs text-muted-foreground ml-2">
                                      this {freqLabel}
                                    </span>
                                  </div>
                                  <Badge
                                    variant={isLow ? "destructive" : "secondary"}
                                    className="shrink-0"
                                    data-testid={`attendance-remaining-${member.id}`}
                                  >
                                    {remaining} remaining
                                  </Badge>
                                </div>
                              );
                            })()}
                          </div>
                        ) : (
                          <p className="text-sm text-muted-foreground">No fees assigned</p>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <Users className="h-12 w-12 text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No team members to assign fees to</p>
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>

        <TabsContent value="tournaments" className="mt-3 sm:mt-6">
          <TeamTournamentsTab teamId={team.id} teamName={team.name} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function TeamTournamentsTab({ teamId, teamName }: { teamId: number; teamName: string }) {
  const { data: teamTournaments, isLoading } = useQuery<(Tournament & { bracketGamesCount?: number })[]>({
    queryKey: ["/api/teams", teamId, "tournaments"],
    queryFn: async () => {
      const res = await fetch(`/api/teams/${teamId}/tournaments`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const formatLabels: Record<string, string> = {
    single_elimination: "Single Elim",
    double_elimination: "Double Elim",
    round_robin: "Round Robin",
    pool_play: "Pool Play",
    custom: "Custom",
  };

  const statusColors: Record<string, string> = {
    upcoming: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
    in_progress: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200",
    completed: "bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200",
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold">Tournaments</h2>
        <Link href="/tournaments">
          <Button variant="outline" size="sm">
            <Trophy className="mr-2 h-4 w-4" />
            Find Tournaments
          </Button>
        </Link>
      </div>

      {!teamTournaments || teamTournaments.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Trophy className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-lg font-medium mb-1">No Tournaments Yet</p>
            <p className="text-muted-foreground text-sm text-center max-w-md">
              Search for tournaments to register {teamName} and track your progress through brackets, scores, and stats.
            </p>
            <Link href="/tournaments">
              <Button className="mt-4" size="sm">
                <Trophy className="mr-2 h-4 w-4" />
                Browse Tournaments
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {teamTournaments.map(t => {
            const now = new Date();
            const start = new Date(t.startDate);
            const end = new Date(t.endDate);
            const status = t.status || (now < start ? "upcoming" : now > end ? "completed" : "in_progress");
            const statusLabel = status === "in_progress" ? "In Progress" : status === "completed" ? "Completed" : "Upcoming";

            return (
              <Link key={t.id} href={`/tournaments/${t.id}`}>
                <Card className="hover-elevate cursor-pointer h-full">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-base line-clamp-1">{t.name}</CardTitle>
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${statusColors[status] || statusColors.upcoming}`}>
                        {statusLabel}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {t.sport && <Badge variant="outline" className="text-xs">{t.sport}</Badge>}
                      {t.format && <Badge variant="secondary" className="text-xs">{formatLabels[t.format] || t.format}</Badge>}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        <span>{format(start, "MMM d")} - {format(end, "MMM d, yyyy")}</span>
                      </div>
                      {t.location && (
                        <div className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{t.location}</span>
                        </div>
                      )}
                      {(t.bracketGamesCount ?? 0) > 0 && (
                        <div className="flex items-center gap-1.5">
                          <Activity className="h-3.5 w-3.5 shrink-0" />
                          <span>{t.bracketGamesCount} bracket games</span>
                        </div>
                      )}
                      {t.entryFee && (
                        <div className="flex items-center gap-1.5">
                          <DollarSign className="h-3.5 w-3.5 shrink-0" />
                          <span>{t.entryFee}</span>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
