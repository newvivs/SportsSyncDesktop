import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useParams, Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useIsMobile } from "@/hooks/use-mobile";
import { useCanWriteOrg } from "@/hooks/use-permissions";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ArrowLeft, Building2, Users, Trophy, Settings, DollarSign, Tag, Plus, Trash2, FileText, Check, Loader2, ChevronDown, ChevronRight, ChevronLeft, X, Upload, Download, Eye, PenLine, Calendar, Clock, MapPin, Repeat, Mail, Send, KeyRound, UserCog, Shield, Dumbbell, Cake } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { WaiverAnnotator } from "@/components/waiver-annotator";
import { WaiverSignDialog } from "@/components/waiver-sign-dialog";
import { WaiverDocumentViewer } from "@/components/waiver-document-viewer";
import type { Organization, Team, FeeOption, Waiver, WaiverField, Event } from "@shared/schema";
import { ORG_TYPES } from "@shared/schema";
import { CROSSFIT_EXERCISES, EXERCISE_CATEGORIES } from "@/lib/crossfit-workouts";
import { LogResultDialog } from "@/components/log-result-dialog";
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addWeeks, subWeeks, eachDayOfInterval, isSameDay, isSameMonth, addMonths, subMonths } from "date-fns";

interface OrgMember {
  id: number;
  organizationId: number;
  userId: string;
  role: string;
  user?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    dateOfBirth?: string | null;
  };
}

const settingsSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  description: z.string().optional(),
  orgType: z.string().optional(),
  cancellationDeadlineEnabled: z.boolean().default(false),
  cancellationDeadlineValue: z.string().default(""),
  cancellationDeadlineUnit: z.enum(["minutes", "hours", "days"]).default("hours"),
}).refine((data) => {
  if (data.cancellationDeadlineEnabled) {
    const val = parseInt(data.cancellationDeadlineValue);
    return !isNaN(val) && val > 0;
  }
  return true;
}, { message: "Please enter a valid deadline time", path: ["cancellationDeadlineValue"] });

type SettingsForm = z.infer<typeof settingsSchema>;

const feeSchema = z.object({
  amount: z.string().min(1, "Amount is required").refine((v) => !isNaN(parseFloat(v)) && parseFloat(v) > 0, "Must be a positive number"),
  frequency: z.enum(["weekly", "monthly", "yearly"], { required_error: "Select a frequency" }),
  attendance: z.string().default("0"),
});

type FeeForm = z.infer<typeof feeSchema>;

function calculateTotal(amount: string, frequency: string): string {
  const num = parseFloat(amount);
  if (isNaN(num)) return "$0.00";
  let yearly: number;
  switch (frequency) {
    case "weekly": yearly = num * 52; break;
    case "monthly": yearly = num * 12; break;
    case "yearly": yearly = num; break;
    default: yearly = 0;
  }
  return `$${yearly.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatAmount(amount: string): string {
  const num = parseFloat(amount);
  if (isNaN(num)) return "$0.00";
  return `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatFrequency(freq: string): string {
  switch (freq) {
    case "weekly": return "/week";
    case "monthly": return "/month";
    case "yearly": return "/year";
    default: return "";
  }
}

function getRoleBadgeClass(role: string): string {
  switch (role) {
    case "admin":
      return "bg-purple-500/10 text-purple-600 border-purple-200";
    case "head_coach":
      return "bg-blue-500/10 text-blue-600 border-blue-200";
    case "member":
      return "bg-gray-500/10 text-gray-600 border-gray-200";
    default:
      return "";
  }
}

function formatRole(role: string): string {
  return role.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function getInitials(firstName?: string, lastName?: string): string {
  return `${firstName?.[0] || ""}${lastName?.[0] || ""}`.toUpperCase() || "?";
}

interface MemberFeeAssignment {
  id: number;
  orgMemberId: number;
  feeOptionId: number;
  paymentStatus: "unpaid" | "paid" | "failed";
  stripePaymentIntentId?: string;
  paidAt?: string;
  assignedAt: string;
  feeOption?: FeeOption;
}

interface MemberWaiverSig {
  id: number;
  waiverId: number;
  signedName: string;
  signedAt: string;
  waiver?: Waiver;
}

function OrgMemberManageCard({
  member,
  isExpanded,
  onToggle,
  canWrite,
  isOrgAdmin,
  feeOptions: orgFeeOptions,
  orgWaivers,
  orgId,
  currentUserId,
}: {
  member: OrgMember;
  isExpanded: boolean;
  onToggle: () => void;
  canWrite: boolean;
  isOrgAdmin: boolean;
  feeOptions: FeeOption[];
  orgWaivers: Waiver[];
  orgId: number;
  currentUserId: string;
}) {
  const { toast } = useToast();

  const { data: memberFees, refetch: refetchFees } = useQuery<MemberFeeAssignment[]>({
    queryKey: ["org-member-fees", member.id],
    queryFn: async () => {
      const res = await fetch(`/api/org-members/${member.id}/fees`, { credentials: "include" });
      return res.json();
    },
    enabled: isExpanded,
  });

  const { data: memberWaivers, refetch: refetchWaivers } = useQuery<MemberWaiverSig[]>({
    queryKey: ["org-member-waivers", member.id],
    queryFn: async () => {
      const res = await fetch(`/api/org-members/${member.id}/waivers`, { credentials: "include" });
      return res.json();
    },
    enabled: isExpanded,
  });

  const assignFeeMutation = useMutation({
    mutationFn: async (feeOptionId: number) => {
      return apiRequest("POST", `/api/org-members/${member.id}/fees`, { feeOptionId });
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
      return apiRequest("DELETE", `/api/org-member-fees/${feeAssignmentId}`);
    },
    onSuccess: () => {
      refetchFees();
      toast({ title: "Fee removed from member" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to remove fee.", variant: "destructive" });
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
        orgMemberId: member.id,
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

  return (
    <Card>
      <Collapsible open={isExpanded} onOpenChange={onToggle}>
        <CollapsibleTrigger asChild>
          <CardContent className="flex items-center gap-3 sm:gap-4 p-3 sm:p-4 cursor-pointer hover:bg-muted/50 transition-colors">
            <Avatar className="h-10 w-10 sm:h-12 sm:w-12 shrink-0">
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
            </div>
            {isOrgAdmin ? (
              <Select
                value={member.role}
                onValueChange={async (newRole) => {
                  try {
                    await apiRequest("PATCH", `/api/organizations/${orgId}/members/${member.id}/role`, { role: newRole });
                    queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "members"] });
                    toast({ title: "Role updated", description: `${member.user?.firstName || "Member"} is now ${formatRole(newRole)}` });
                  } catch (err: any) {
                    toast({ title: "Error", description: err?.message || "Failed to update role", variant: "destructive" });
                  }
                }}
              >
                <SelectTrigger className="h-7 w-auto min-w-[100px] max-w-[140px] text-xs shrink-0" onClick={(e) => e.stopPropagation()}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="head_coach">Head Coach</SelectItem>
                  <SelectItem value="member">Member</SelectItem>
                </SelectContent>
              </Select>
            ) : (
              <Badge variant="outline" className={`${getRoleBadgeClass(member.role)} shrink-0`}>
                {formatRole(member.role)}
              </Badge>
            )}
            {isExpanded ? (
              <ChevronDown className="h-5 w-5 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-5 w-5 text-muted-foreground" />
            )}
          </CardContent>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="border-t px-3 sm:px-4 pb-4 pt-3 space-y-4">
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
                    <div key={fa.id} className={`flex items-center justify-between rounded-md border p-2 text-sm ${fa.paymentStatus === "paid" ? "bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800" : ""}`}>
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
                      <div className="flex items-center gap-1 shrink-0 ml-2">
                        {fa.paymentStatus !== "paid" && member.userId === currentUserId && (
                          <Button
                            variant="default"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={async () => {
                              try {
                                const res = await apiRequest("POST", "/api/stripe/create-checkout", {
                                  feeAssignmentId: fa.id,
                                  feeType: "org",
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
                            await apiRequest("POST", `/api/organizations/${orgId}/members/${member.id}/send-login-info`);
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
                            await apiRequest("PATCH", `/api/organizations/${orgId}/members/${member.id}/credentials`, payload);
                            queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "members"] });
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

function MyAccountPanel({
  orgId,
  user,
  members,
  orgWaivers,
  myAttendance,
}: {
  orgId: number;
  user: { id: string; username: string; firstName: string; lastName: string; email: string };
  members: OrgMember[];
  orgWaivers: Waiver[];
  myAttendance: { used: number; limit: number; frequency: string; periodStart: string; periodEnd: string } | null | undefined;
}) {
  const { toast } = useToast();
  const myMembership = members.find((m) => m.userId === user.id);

  const { data: memberFees } = useQuery<MemberFeeAssignment[]>({
    queryKey: ["org-member-fees", myMembership?.id],
    queryFn: async () => {
      const res = await fetch(`/api/org-members/${myMembership!.id}/fees`, { credentials: "include" });
      return res.json();
    },
    enabled: !!myMembership,
  });

  const { data: memberWaivers, refetch: refetchWaivers } = useQuery<MemberWaiverSig[]>({
    queryKey: ["org-member-waivers", myMembership?.id],
    queryFn: async () => {
      const res = await fetch(`/api/org-members/${myMembership!.id}/waivers`, { credentials: "include" });
      return res.json();
    },
    enabled: !!myMembership,
  });

  const signedWaiverIds = new Set(memberWaivers?.map((s) => s.waiverId) || []);
  const unsignedWaivers = orgWaivers.filter((w) => !signedWaiverIds.has(w.id));
  const [signingWaiver, setSigningWaiver] = useState<Waiver | null>(null);
  const [signName, setSignName] = useState("");

  const signWaiverMutation = useMutation({
    mutationFn: async ({ waiverId, name }: { waiverId: number; name: string }) => {
      const res = await apiRequest("POST", `/api/waivers/${waiverId}/sign`, {
        signedName: name,
        orgMemberId: myMembership?.id,
      });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Waiver signed successfully" });
      setSigningWaiver(null);
      setSignName("");
      refetchWaivers();
    },
    onError: (err: any) => {
      toast({ title: "Failed to sign waiver", description: err.message, variant: "destructive" });
    },
  });

  const [credUsername, setCredUsername] = useState(user.username);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const updateCredentialsMutation = useMutation({
    mutationFn: async (data: { username?: string; currentPassword?: string; newPassword?: string }) => {
      const res = await apiRequest("PATCH", "/api/user/me", data);
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Profile updated successfully" });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
    },
    onError: (err: any) => {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    },
  });

  const handleCredentialsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword && newPassword !== confirmPassword) {
      toast({ title: "Passwords do not match", variant: "destructive" });
      return;
    }
    const data: any = {};
    if (credUsername !== user.username) data.username = credUsername;
    if (newPassword) {
      data.currentPassword = currentPassword;
      data.newPassword = newPassword;
    }
    if (Object.keys(data).length === 0) {
      toast({ title: "No changes to save" });
      return;
    }
    updateCredentialsMutation.mutate(data);
  };

  return (
    <div className="grid gap-4 sm:gap-6 md:grid-cols-2">
      <div className="space-y-4 sm:space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <DollarSign className="h-5 w-5" />
              My Plan
            </CardTitle>
          </CardHeader>
          <CardContent>
            {memberFees && memberFees.length > 0 ? (
              <div className="space-y-3">
                {memberFees.map((fa) => (
                  <div key={fa.id} className="rounded-lg border p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-lg font-semibold">
                          ${parseFloat(fa.feeOption?.amount || "0").toFixed(2)}
                        </span>
                        <span className="text-muted-foreground ml-1">
                          {formatFrequency(fa.feeOption?.frequency || "")}
                        </span>
                      </div>
                      {fa.feeOption?.attendance && fa.feeOption.attendance > 0 && (
                        <Badge variant="secondary">
                          {fa.feeOption.attendance} sessions{formatFrequency(fa.feeOption?.frequency || "")}
                        </Badge>
                      )}
                    </div>
                    {fa.feeOption?.name && (
                      <p className="text-sm text-muted-foreground mt-1">{fa.feeOption.name}</p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">No plan assigned yet. Contact your admin.</p>
            )}
          </CardContent>
        </Card>

        {myAttendance && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Session Usage
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Sessions used this period</span>
                  <span className="text-lg font-semibold">{myAttendance.used} / {myAttendance.limit}</span>
                </div>
                <div className="w-full bg-secondary rounded-full h-3">
                  <div
                    className={`h-3 rounded-full transition-all ${myAttendance.used >= myAttendance.limit ? "bg-destructive" : myAttendance.used >= myAttendance.limit * 0.8 ? "bg-yellow-500" : "bg-primary"}`}
                    style={{ width: `${Math.min((myAttendance.used / myAttendance.limit) * 100, 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Period: {format(new Date(myAttendance.periodStart), "MMM d")} - {format(new Date(myAttendance.periodEnd), "MMM d")}</span>
                  <span>{myAttendance.limit - myAttendance.used} remaining</span>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              Waivers
            </CardTitle>
          </CardHeader>
          <CardContent>
            {memberWaivers && memberWaivers.length > 0 && (
              <div className="space-y-2 mb-4">
                {memberWaivers.map((sig) => (
                  <div key={sig.id} className="flex items-center gap-2 rounded-md border p-3 bg-green-50 dark:bg-green-950/30">
                    <Check className="h-4 w-4 text-green-600 shrink-0" />
                    <span className="flex-1 text-sm">{sig.waiver?.title || "Waiver"}</span>
                    <span className="text-xs text-muted-foreground">
                      Signed {format(new Date(sig.signedAt), "MMM d, yyyy")}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {unsignedWaivers.length > 0 ? (
              <div className="space-y-2">
                {unsignedWaivers.map((w) => (
                  <div key={w.id} className="flex items-center justify-between rounded-md border border-yellow-200 bg-yellow-50 dark:bg-yellow-950/30 p-3">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-yellow-600 shrink-0" />
                      <span className="text-sm">{w.title}</span>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setSigningWaiver(w)}>
                      Sign
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              !memberWaivers?.length && (
                <p className="text-muted-foreground text-sm">No waivers to sign.</p>
              )
            )}
            {unsignedWaivers.length === 0 && memberWaivers && memberWaivers.length > 0 && (
              <p className="text-sm text-green-600 flex items-center gap-1 mt-2">
                <Check className="h-4 w-4" /> All waivers signed
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <div>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5" />
              Login Credentials
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label>Username</Label>
                <Input value={credUsername} onChange={(e) => setCredUsername(e.target.value)} />
              </div>
              <div className="border-t pt-4 space-y-3">
                <p className="text-sm text-muted-foreground">Change Password</p>
                <div className="space-y-2">
                  <Label>Current Password</Label>
                  <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Enter current password" />
                </div>
                <div className="space-y-2">
                  <Label>New Password</Label>
                  <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Enter new password" />
                </div>
                <div className="space-y-2">
                  <Label>Confirm New Password</Label>
                  <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm new password" />
                </div>
              </div>
              <Button type="submit" disabled={updateCredentialsMutation.isPending} className="w-full">
                {updateCredentialsMutation.isPending ? (
                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving...</>
                ) : (
                  "Save Changes"
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {signingWaiver && (
        <WaiverSignDialog
          waiver={signingWaiver}
          open={!!signingWaiver}
          signName={signName}
          onSignNameChange={setSignName}
          onClose={() => { setSigningWaiver(null); setSignName(""); }}
          onSign={() => signWaiverMutation.mutate({ waiverId: signingWaiver.id, name: signName })}
          isPending={signWaiverMutation.isPending}
        />
      )}
    </div>
  );
}

export default function OrganizationDetail() {
  const params = useParams<{ id: string }>();
  const orgId = parseInt(params.id || "0");
  const { toast } = useToast();
  const { user } = useAuth();
  const { canWrite } = useCanWriteOrg(orgId);

  const { data: organization, isLoading: orgLoading } = useQuery<Organization>({
    queryKey: ["/api/organizations", orgId],
    enabled: !!orgId,
  });

  const { data: teams, isLoading: teamsLoading } = useQuery<Team[]>({
    queryKey: ["/api/teams"],
  });

  const { data: members, isLoading: membersLoading } = useQuery<OrgMember[]>({
    queryKey: ["/api/organizations", orgId, "members"],
    enabled: !!orgId,
  });

  const myMembership = members?.find((m) => m.userId === user?.id);
  const isOrgAdmin = myMembership?.role === "admin";

  const { data: feeOptionsList } = useQuery<FeeOption[]>({
    queryKey: ["/api/organizations", orgId, "fees"],
    enabled: !!orgId,
  });

  const { data: orgWaivers } = useQuery<Waiver[]>({
    queryKey: ["/api/organizations", orgId, "waivers"],
    enabled: !!orgId,
  });

  interface EventWithRsvp extends Event {
    userRsvp?: { id: number; status: string } | null;
  }

  const { data: orgEvents, isLoading: orgEventsLoading } = useQuery<EventWithRsvp[]>({
    queryKey: ["/api/organizations", orgId, "events"],
    enabled: !!orgId && organization?.orgType === "Gym/Workout",
  });

  const createOrgEventMutation = useMutation({
    mutationFn: async (data: {
      title: string;
      eventType: string;
      startTime: string;
      endTime: string;
      location?: string;
      description?: string;
      maxCapacity?: number;
      recurrenceFrequency?: string;
      recurrenceEndDate?: string;
    }) => {
      return apiRequest("POST", "/api/events", {
        ...data,
        organizationId: orgId,
        startTime: new Date(data.startTime).toISOString(),
        endTime: new Date(data.endTime).toISOString(),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      setIsCreateEventOpen(false);
      toast({ title: "Event created" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to create event", variant: "destructive" });
    },
  });

  const deleteOrgEventMutation = useMutation({
    mutationFn: async (eventId: number) => {
      return apiRequest("DELETE", `/api/events/${eventId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      toast({ title: "Event deleted" });
    },
  });

  const rsvpMutation = useMutation({
    mutationFn: async ({ eventId, status }: { eventId: number; status: string }) => {
      return apiRequest("POST", `/api/events/${eventId}/rsvp`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "my-attendance"] });
      toast({ title: "RSVP updated" });
    },
    onError: (error: any) => {
      const msg = error?.message || "Failed to update RSVP";
      toast({ title: "Cannot sign up", description: msg, variant: "destructive" });
    },
  });

  const { data: myAttendance } = useQuery<{ used: number; limit: number; frequency: string; periodStart: string; periodEnd: string } | null>({
    queryKey: ["/api/organizations", orgId, "my-attendance"],
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/members/${user?.id}/attendance`, { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!orgId && !!user?.id && organization?.orgType === "Gym/Workout",
  });

  const [newWaiverTitle, setNewWaiverTitle] = useState("");
  const [newWaiverContent, setNewWaiverContent] = useState("");
  const [waiverFile, setWaiverFile] = useState<File | null>(null);
  const [annotatingWaiver, setAnnotatingWaiver] = useState<Waiver | null>(null);
  const [annotatingFields, setAnnotatingFields] = useState<WaiverField[]>([]);

  const [showAddMember, setShowAddMember] = useState(false);
  const [sendingLoginInfoId, setSendingLoginInfoId] = useState<number | null>(null);
  const [editingCredentialsId, setEditingCredentialsId] = useState<number | null>(null);
  const [credentialsForm, setCredentialsForm] = useState({ username: "", password: "" });
  const [savingCredentials, setSavingCredentials] = useState(false);
  const [showWaiverSigning, setShowWaiverSigning] = useState(false);
  const [newMemberForm, setNewMemberForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    username: "",
    password: "",
    dateOfBirth: "",
  });
  const [newMemberId, setNewMemberId] = useState<number | null>(null);
  const [waiverSignatures, setWaiverSignatures] = useState<Record<number, string>>({});
  const [currentWaiverIndex, setCurrentWaiverIndex] = useState(0);
  const [expandedMemberId, setExpandedMemberId] = useState<number | null>(null);
  const [calSelectedDate, setCalSelectedDate] = useState<Date>(new Date());
  const [calMonth, setCalMonth] = useState(new Date());
  const [calWeek, setCalWeek] = useState(startOfWeek(new Date()));
  const [isCreateEventOpen, setIsCreateEventOpen] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const isMobile = useIsMobile();
  const hasAutoSelectedDate = useRef(false);

  useEffect(() => {
    if (orgEvents && orgEvents.length > 0 && !hasAutoSelectedDate.current) {
      const now = new Date();
      const nextEvent = orgEvents.find((e) => new Date(e.startTime) > now);
      if (nextEvent) {
        const nextDate = new Date(nextEvent.startTime);
        setCalSelectedDate(nextDate);
        setCalMonth(nextDate);
        hasAutoSelectedDate.current = true;
      }
    }
  }, [orgEvents]);

  const isGymOrg = organization?.orgType === "Gym/Workout";

  const [workoutDate, setWorkoutDate] = useState(new Date());
  const [showCreateWorkout, setShowCreateWorkout] = useState(false);
  const [editingWorkout, setEditingWorkout] = useState<any>(null);
  const [workoutTitle, setWorkoutTitle] = useState("");
  const [workoutDescription, setWorkoutDescription] = useState("");
  const [workoutExercises, setWorkoutExercises] = useState<string[]>([]);
  const [exerciseInput, setExerciseInput] = useState("");
  const [exercisePickerSearch, setExercisePickerSearch] = useState("");
  const [exercisePickerCategory, setExercisePickerCategory] = useState("All");
  const [templateCategory, setTemplateCategory] = useState("All");
  const [templateSearch, setTemplateSearch] = useState("");
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [logResultWorkout, setLogResultWorkout] = useState<any>(null);

  const workoutDateStr = `${workoutDate.getFullYear()}-${String(workoutDate.getMonth() + 1).padStart(2, "0")}-${String(workoutDate.getDate()).padStart(2, "0")}`;

  const { data: dayWorkouts, isLoading: workoutsLoading } = useQuery<any[]>({
    queryKey: [`/api/organizations/${orgId}/workouts`, workoutDateStr],
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/workouts?date=${workoutDateStr}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch workouts");
      return res.json();
    },
    enabled: !!orgId && isGymOrg,
  });

  const createWorkoutMutation = useMutation({
    mutationFn: async (data: { title: string; description: string; workoutDate: string; exercises?: string }) => {
      return apiRequest("POST", `/api/organizations/${orgId}/workouts`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/organizations/${orgId}/workouts`, workoutDateStr] });
      setShowCreateWorkout(false);
      setWorkoutTitle("");
      setWorkoutDescription("");
      setWorkoutExercises([]);
      toast({ title: "Workout created" });
    },
    onError: () => toast({ title: "Failed to create workout", variant: "destructive" }),
  });

  const updateWorkoutMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: { title: string; description: string; exercises?: string } }) => {
      return apiRequest("PUT", `/api/workouts/${id}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/organizations/${orgId}/workouts`, workoutDateStr] });
      setEditingWorkout(null);
      setWorkoutTitle("");
      setWorkoutDescription("");
      setWorkoutExercises([]);
      toast({ title: "Workout updated" });
    },
    onError: () => toast({ title: "Failed to update workout", variant: "destructive" }),
  });

  const deleteWorkoutMutation = useMutation({
    mutationFn: async (id: number) => {
      return apiRequest("DELETE", `/api/workouts/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/organizations/${orgId}/workouts`, workoutDateStr] });
      toast({ title: "Workout deleted" });
    },
    onError: () => toast({ title: "Failed to delete workout", variant: "destructive" }),
  });

  const orgTeams = teams?.filter((t) => t.organizationId === orgId) || [];

  const getDeadlineDisplay = (minutes: number | null | undefined) => {
    if (!minutes) return { enabled: false, value: "", unit: "hours" as const };
    if (minutes % 1440 === 0) return { enabled: true, value: String(minutes / 1440), unit: "days" as const };
    if (minutes % 60 === 0) return { enabled: true, value: String(minutes / 60), unit: "hours" as const };
    return { enabled: true, value: String(minutes), unit: "minutes" as const };
  };

  const deadlineDisplay = getDeadlineDisplay(organization?.cancellationDeadline);

  const form = useForm<SettingsForm>({
    resolver: zodResolver(settingsSchema),
    values: {
      name: organization?.name || "",
      description: organization?.description || "",
      orgType: organization?.orgType || "",
      cancellationDeadlineEnabled: deadlineDisplay.enabled,
      cancellationDeadlineValue: deadlineDisplay.value,
      cancellationDeadlineUnit: deadlineDisplay.unit,
    },
  });

  const feeForm = useForm<FeeForm>({
    resolver: zodResolver(feeSchema),
    defaultValues: {
      amount: "",
      frequency: undefined,
      attendance: "0",
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (data: SettingsForm) => {
      let cancellationDeadline: number | null = null;
      if (data.cancellationDeadlineEnabled && data.cancellationDeadlineValue) {
        const val = parseInt(data.cancellationDeadlineValue);
        if (!isNaN(val) && val > 0) {
          const multiplier = data.cancellationDeadlineUnit === "days" ? 1440 : data.cancellationDeadlineUnit === "hours" ? 60 : 1;
          cancellationDeadline = val * multiplier;
        }
      }
      return apiRequest("PATCH", `/api/organizations/${orgId}`, {
        name: data.name,
        description: data.description,
        orgType: data.orgType,
        cancellationDeadline,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId] });
      queryClient.invalidateQueries({ queryKey: ["/api/organizations"] });
      toast({ title: "Settings saved", description: "Organization settings have been updated." });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to save settings.", variant: "destructive" });
    },
  });

  const addFeeMutation = useMutation({
    mutationFn: async (data: FeeForm) => {
      return apiRequest("POST", `/api/organizations/${orgId}/fees`, {
        amount: data.amount,
        frequency: data.frequency,
        attendance: data.attendance,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "fees"] });
      toast({ title: "Fee option added" });
      feeForm.reset();
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to add fee option.", variant: "destructive" });
    },
  });

  const deleteFeeMutation = useMutation({
    mutationFn: async (feeId: number) => {
      return apiRequest("DELETE", `/api/organizations/${orgId}/fees/${feeId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "fees"] });
      toast({ title: "Fee option removed" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to remove fee option.", variant: "destructive" });
    },
  });

  const addWaiverMutation = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      formData.append("title", newWaiverTitle);
      formData.append("content", newWaiverContent);
      if (waiverFile) {
        formData.append("file", waiverFile);
      }
      const res = await fetch(`/api/organizations/${orgId}/waivers`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to create waiver");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "waivers"] });
      toast({ title: "Waiver added" });
      setNewWaiverTitle("");
      setNewWaiverContent("");
      setWaiverFile(null);
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to add waiver.", variant: "destructive" });
    },
  });

  const deleteWaiverMutation = useMutation({
    mutationFn: async (waiverId: number) => {
      return apiRequest("DELETE", `/api/waivers/${waiverId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "waivers"] });
      toast({ title: "Waiver removed" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to remove waiver.", variant: "destructive" });
    },
  });

  const openAnnotator = async (waiver: Waiver) => {
    try {
      const res = await fetch(`/api/waivers/${waiver.id}/fields`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch fields");
      const existingFields = await res.json();
      setAnnotatingFields(existingFields);
      setAnnotatingWaiver(waiver);
    } catch {
      toast({ title: "Error", description: "Failed to load annotation fields.", variant: "destructive" });
    }
  };

  const saveAnnotationFields = async (fields: any[]) => {
    if (!annotatingWaiver) return;
    try {
      await apiRequest("PUT", `/api/waivers/${annotatingWaiver.id}/fields`, { fields });
      toast({ title: "Annotation fields saved" });
    } catch (err: any) {
      toast({ title: "Failed to save fields", description: err?.message || "Please try again", variant: "destructive" });
    }
  };

  const addGymMemberMutation = useMutation({
    mutationFn: async (data: typeof newMemberForm) => {
      const res = await apiRequest("POST", `/api/organizations/${orgId}/members/add-new`, data);
      return res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "members"] });
      setNewMemberId(data.id);
      setShowAddMember(false);
      if (orgWaivers && orgWaivers.length > 0) {
        setCurrentWaiverIndex(0);
        setWaiverSignatures({});
        setShowWaiverSigning(true);
      } else {
        toast({ title: "Member added successfully" });
        resetMemberForm();
      }
    },
    onError: async (error: any) => {
      let message = "Failed to add member";
      try {
        if (error?.message) message = error.message;
      } catch {}
      toast({ title: "Error", description: message, variant: "destructive" });
    },
  });

  const signWaiverMutation = useMutation({
    mutationFn: async ({ waiverId, signedName }: { waiverId: number; signedName: string }) => {
      return apiRequest("POST", `/api/waivers/${waiverId}/sign`, {
        orgMemberId: newMemberId,
        signedName,
      });
    },
  });

  function resetMemberForm() {
    setNewMemberForm({
      firstName: "",
      lastName: "",
      email: "",
      username: "",
      password: "",
      dateOfBirth: "",
    });
    setNewMemberId(null);
    setWaiverSignatures({});
    setCurrentWaiverIndex(0);
  }

  async function handleSignAllWaivers() {
    if (!orgWaivers) return;
    for (const waiver of orgWaivers) {
      const signedName = waiverSignatures[waiver.id];
      if (!signedName?.trim()) continue;
      await signWaiverMutation.mutateAsync({ waiverId: waiver.id, signedName });
    }
    toast({ title: "All waivers signed", description: "Member has been added and waivers signed successfully." });
    setShowWaiverSigning(false);
    resetMemberForm();
    queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "members"] });
  }

  if (orgLoading) {
    return (
      <div className="flex flex-col gap-4 sm:gap-6 p-3 sm:p-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (!organization) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 p-12">
        <Building2 className="h-12 w-12 text-muted-foreground" />
        <h2 className="text-xl font-semibold">Organization not found</h2>
        <Link href="/organizations">
          <Button variant="outline">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Organizations
          </Button>
        </Link>
      </div>
    );
  }

  const watchedAmount = feeForm.watch("amount");
  const watchedFrequency = feeForm.watch("frequency");

  return (
    <div className="flex flex-col gap-4 sm:gap-6 p-3 sm:p-6 pb-20 sm:pb-6">
      <div className="flex items-center gap-3 sm:gap-4">
        <Link href="/organizations">
          <Button variant="ghost" size="icon" data-testid="button-back">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </Link>
        {organization.logoUrl ? (
          <img
            src={organization.logoUrl}
            alt={`${organization.name} logo`}
            className="h-12 w-12 sm:h-14 sm:w-14 rounded-lg object-cover shrink-0 border"
          />
        ) : (
          <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-lg bg-muted flex items-center justify-center shrink-0 border">
            <Building2 className="h-6 w-6 text-muted-foreground" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold truncate" data-testid="text-org-name">
              {organization.name}
            </h1>
            {organization.orgType && (
              <Badge variant="outline" data-testid="badge-org-type">
                <Tag className="mr-1 h-3 w-3" />
                {organization.orgType}
              </Badge>
            )}
          </div>
          {organization.description && (
            <p className="text-muted-foreground mt-1">{organization.description}</p>
          )}
        </div>
      </div>

      <div className={`grid gap-3 sm:gap-4 grid-cols-2 ${isGymOrg ? "md:grid-cols-2" : "md:grid-cols-3"}`}>
        {!isGymOrg && (
          <Card>
            <CardContent className="flex items-center gap-3 sm:gap-4 p-4 sm:p-6">
              <div className="rounded-full bg-primary/10 p-3">
                <Users className="h-6 w-6 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{orgTeams.length}</p>
                <p className="text-sm text-muted-foreground">Teams</p>
              </div>
            </CardContent>
          </Card>
        )}
        {canWrite && (
          <Card>
            <CardContent className="flex items-center gap-3 sm:gap-4 p-4 sm:p-6">
              <div className="rounded-full bg-blue-500/10 p-3">
                <Users className="h-6 w-6 text-blue-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{members?.length || 0}</p>
                <p className="text-sm text-muted-foreground">Members</p>
              </div>
            </CardContent>
          </Card>
        )}
        {canWrite && (
          <Card>
            <CardContent className="flex items-center gap-3 sm:gap-4 p-4 sm:p-6">
              <div className="rounded-full bg-green-500/10 p-3">
                <DollarSign className="h-6 w-6 text-green-500" />
              </div>
              <div>
                <p className="text-2xl font-bold" data-testid="text-fee-count">
                  {feeOptionsList?.length || 0}
                </p>
                <p className="text-sm text-muted-foreground">Fee Options</p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {(() => {
        const today = new Date();
        const birthdayMembers = members?.filter((m) => {
          if (!m.user?.dateOfBirth) return false;
          const dob = new Date(m.user.dateOfBirth);
          return dob.getMonth() === today.getMonth() && dob.getDate() === today.getDate();
        }) || [];
        const upcomingBirthdays = members?.filter((m) => {
          if (!m.user?.dateOfBirth) return false;
          const dob = new Date(m.user.dateOfBirth);
          const thisYear = new Date(today.getFullYear(), dob.getMonth(), dob.getDate());
          const diff = (thisYear.getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
          return diff > 0 && diff <= 7;
        }) || [];
        if (birthdayMembers.length === 0 && upcomingBirthdays.length === 0) return null;
        return (
          <div className="rounded-lg border bg-gradient-to-r from-pink-500/10 via-purple-500/10 to-indigo-500/10 p-3 mb-2 sm:mb-4">
            <div className="flex items-center gap-2 mb-2">
              <Cake className="h-4 w-4 text-pink-500" />
              <span className="text-sm font-semibold">Birthdays</span>
            </div>
            <div className="flex flex-wrap gap-3">
              {birthdayMembers.map((m) => (
                <div key={m.id} className="flex items-center gap-2 rounded-full bg-pink-500/15 px-3 py-1">
                  <Avatar className="h-6 w-6">
                    <AvatarFallback className="text-xs bg-pink-500 text-white">
                      {m.user?.firstName?.[0]}{m.user?.lastName?.[0]}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-sm font-medium">{m.user?.firstName} {m.user?.lastName}</span>
                  <Badge variant="secondary" className="bg-pink-500/20 text-pink-600 text-xs h-5">Today!</Badge>
                </div>
              ))}
              {upcomingBirthdays.map((m) => {
                const dob = new Date(m.user!.dateOfBirth!);
                const bday = new Date(today.getFullYear(), dob.getMonth(), dob.getDate());
                const daysUntil = Math.ceil((bday.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
                return (
                  <div key={m.id} className="flex items-center gap-2 rounded-full bg-purple-500/10 px-3 py-1">
                    <Avatar className="h-6 w-6">
                      <AvatarFallback className="text-xs bg-purple-500 text-white">
                        {m.user?.firstName?.[0]}{m.user?.lastName?.[0]}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-sm">{m.user?.firstName} {m.user?.lastName}</span>
                    <Badge variant="secondary" className="bg-purple-500/15 text-purple-600 text-xs h-5">
                      {format(bday, "MMM d")} ({daysUntil}d)
                    </Badge>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      <Tabs defaultValue={isGymOrg ? "calendar" : "teams"} className="w-full">
        <TabsList className="hidden sm:flex w-full overflow-x-auto flex-nowrap justify-start">
          {!isGymOrg && (
            <TabsTrigger value="teams" data-testid="tab-teams">
              Teams
            </TabsTrigger>
          )}
          {canWrite && (
            <TabsTrigger value="members" data-testid="tab-members">
              Members
            </TabsTrigger>
          )}
          {isGymOrg && (
            <TabsTrigger value="calendar" data-testid="tab-calendar">
              <Calendar className="mr-1 h-4 w-4" />
              Calendar
            </TabsTrigger>
          )}
          {isGymOrg && (
            <TabsTrigger value="workouts" data-testid="tab-workouts">
              <Dumbbell className="mr-1 h-4 w-4" />
              Workouts
            </TabsTrigger>
          )}
          {isGymOrg && !canWrite && (
            <TabsTrigger value="my-account" data-testid="tab-my-account">
              <UserCog className="mr-1 h-4 w-4" />
              My Account
            </TabsTrigger>
          )}
          {canWrite && (
            <TabsTrigger value="fees" data-testid="tab-fees">
              <DollarSign className="mr-1 h-4 w-4" />
              Fees
            </TabsTrigger>
          )}
          {canWrite && (
            <TabsTrigger value="waivers" data-testid="tab-waivers">
              <FileText className="mr-1 h-4 w-4" />
              Waivers
            </TabsTrigger>
          )}
          {canWrite && (
            <TabsTrigger value="settings" data-testid="tab-settings">
              <Settings className="mr-1 h-4 w-4" />
              Settings
            </TabsTrigger>
          )}
        </TabsList>

        <div className="fixed bottom-0 left-0 right-0 z-50 bg-background border-t shadow-lg sm:hidden safe-area-bottom">
          <TabsList className="flex w-full h-auto bg-transparent rounded-none p-0">
            {!isGymOrg && (
              <TabsTrigger value="teams" className="flex-1 flex-col gap-0.5 py-2 px-1 rounded-none data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary" data-testid="tab-teams-mobile">
                <Users className="h-5 w-5" />
                <span className="text-[10px]">Teams</span>
              </TabsTrigger>
            )}
            {canWrite && (
              <TabsTrigger value="members" className="flex-1 flex-col gap-0.5 py-2 px-1 rounded-none data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary" data-testid="tab-members-mobile">
                <Users className="h-5 w-5" />
                <span className="text-[10px]">Members</span>
              </TabsTrigger>
            )}
            {isGymOrg && (
              <TabsTrigger value="calendar" className="flex-1 flex-col gap-0.5 py-2 px-1 rounded-none data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary" data-testid="tab-calendar-mobile">
                <Calendar className="h-5 w-5" />
                <span className="text-[10px]">Calendar</span>
              </TabsTrigger>
            )}
            {isGymOrg && (
              <TabsTrigger value="workouts" className="flex-1 flex-col gap-0.5 py-2 px-1 rounded-none data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary" data-testid="tab-workouts-mobile">
                <Dumbbell className="h-5 w-5" />
                <span className="text-[10px]">Workouts</span>
              </TabsTrigger>
            )}
            {isGymOrg && !canWrite && (
              <TabsTrigger value="my-account" className="flex-1 flex-col gap-0.5 py-2 px-1 rounded-none data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary" data-testid="tab-my-account-mobile">
                <UserCog className="h-5 w-5" />
                <span className="text-[10px]">Account</span>
              </TabsTrigger>
            )}
            {canWrite && (
              <TabsTrigger value="fees" className="flex-1 flex-col gap-0.5 py-2 px-1 rounded-none data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary" data-testid="tab-fees-mobile">
                <DollarSign className="h-5 w-5" />
                <span className="text-[10px]">Fees</span>
              </TabsTrigger>
            )}
            {canWrite && (
              <TabsTrigger value="waivers" className="flex-1 flex-col gap-0.5 py-2 px-1 rounded-none data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary" data-testid="tab-waivers-mobile">
                <FileText className="h-5 w-5" />
                <span className="text-[10px]">Waivers</span>
              </TabsTrigger>
            )}
            {canWrite && (
              <TabsTrigger value="settings" className="flex-1 flex-col gap-0.5 py-2 px-1 rounded-none data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary" data-testid="tab-settings-mobile">
                <Settings className="h-5 w-5" />
                <span className="text-[10px]">Settings</span>
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        {!isGymOrg && (
          <TabsContent value="teams" className="mt-4">
            {teamsLoading ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-32 w-full" />
                ))}
              </div>
            ) : orgTeams.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {orgTeams.map((team) => (
                  <Card key={team.id} className="hover-elevate">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-lg">{team.name}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="flex flex-wrap items-center gap-2 mb-4">
                        <Badge variant="outline">{team.sport}</Badge>
                        <Badge variant="secondary">{team.ageGroup}</Badge>
                        <Badge variant="secondary">{team.season}</Badge>
                      </div>
                      <Link href={`/teams/${team.id}`}>
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full"
                          data-testid={`link-team-${team.id}`}
                        >
                          View Team
                        </Button>
                      </Link>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <Users className="h-12 w-12 text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No teams in this organization yet</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        )}

        {isGymOrg && (
          <TabsContent value="calendar" className="mt-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
              <h2 className="text-xl font-semibold">Organization Calendar</h2>
              {canWrite && (
                <Dialog open={isCreateEventOpen} onOpenChange={setIsCreateEventOpen}>
                  <Button onClick={() => setIsCreateEventOpen(true)} data-testid="button-create-org-event">
                    <Plus className="mr-2 h-4 w-4" />
                    New Event
                  </Button>
                  <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                      <DialogTitle>Schedule Event for {format(calSelectedDate, "MMMM d, yyyy")}</DialogTitle>
                    </DialogHeader>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const formData = new FormData(e.currentTarget);
                        const startTimeStr = formData.get("startTime") as string;
                        const endTimeStr = formData.get("endTime") as string;
                        const dateStr = format(calSelectedDate, "yyyy-MM-dd");
                        const eventType = formData.get("eventType") as string;
                        const maxCapStr = formData.get("maxCapacity") as string;
                        const recFreq = formData.get("recurrenceFrequency") as string;
                        const recEnd = formData.get("recurrenceEndDate") as string;
                        createOrgEventMutation.mutate({
                          title: formData.get("title") as string,
                          eventType,
                          startTime: `${dateStr}T${startTimeStr}`,
                          endTime: `${dateStr}T${endTimeStr}`,
                          location: formData.get("location") as string || undefined,
                          description: formData.get("description") as string || undefined,
                          maxCapacity: maxCapStr ? parseInt(maxCapStr) : undefined,
                          recurrenceFrequency: recFreq && recFreq !== "none" ? recFreq : undefined,
                          recurrenceEndDate: recEnd || undefined,
                        });
                      }}
                      className="space-y-4"
                    >
                      <div className="space-y-2">
                        <Label>Event Title *</Label>
                        <Input name="title" placeholder="e.g., Morning Yoga Class" required />
                      </div>
                      <div className="space-y-2">
                        <Label>Event Type *</Label>
                        <select name="eventType" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" defaultValue="class">
                          <option value="class">Class</option>
                          <option value="practice">Practice</option>
                          <option value="meeting">Meeting</option>
                          <option value="game">Competition</option>
                          <option value="tournament">Tournament</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label>Start Time *</Label>
                          <Input name="startTime" type="time" required defaultValue="09:00" />
                        </div>
                        <div className="space-y-2">
                          <Label>End Time *</Label>
                          <Input name="endTime" type="time" required defaultValue="10:00" />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label>Max Capacity</Label>
                        <Input name="maxCapacity" type="number" min="1" placeholder="Leave empty for unlimited" />
                      </div>
                      <div className="space-y-2">
                        <Label>Location</Label>
                        <Input name="location" placeholder="e.g., Main Gym" />
                      </div>
                      <div className="space-y-2">
                        <Label>Notes</Label>
                        <Textarea name="description" placeholder="Additional details..." className="resize-none" />
                      </div>
                      <div className="rounded-lg border p-4 space-y-3">
                        <Label className="text-sm font-medium">Recurring Event</Label>
                        <div className="space-y-2">
                          <select name="recurrenceFrequency" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" defaultValue="none">
                            <option value="none">Does not repeat</option>
                            <option value="daily">Daily</option>
                            <option value="weekly">Weekly</option>
                            <option value="biweekly">Every 2 weeks</option>
                            <option value="monthly">Monthly</option>
                          </select>
                        </div>
                        <div className="space-y-2">
                          <Label className="text-sm text-muted-foreground">Repeat until</Label>
                          <Input name="recurrenceEndDate" type="date" />
                        </div>
                      </div>
                      <div className="flex justify-end gap-3">
                        <Button type="button" variant="outline" onClick={() => setIsCreateEventOpen(false)}>Cancel</Button>
                        <Button type="submit" disabled={createOrgEventMutation.isPending}>
                          {createOrgEventMutation.isPending ? "Creating..." : "Create Event"}
                        </Button>
                      </div>
                    </form>
                  </DialogContent>
                </Dialog>
              )}
            </div>

            <div className="flex flex-col gap-4 sm:gap-6 sm:grid sm:grid-cols-1 lg:grid-cols-3">
              {isMobile ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Button variant="ghost" size="icon" onClick={() => {
                      const prev = subWeeks(calWeek, 1);
                      setCalWeek(prev);
                      setCalMonth(prev);
                    }}>
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="text-sm font-medium">{format(calWeek, "MMM d")} - {format(endOfWeek(calWeek), "MMM d, yyyy")}</span>
                    <Button variant="ghost" size="icon" onClick={() => {
                      const next = addWeeks(calWeek, 1);
                      setCalWeek(next);
                      setCalMonth(next);
                    }}>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {eachDayOfInterval({ start: calWeek, end: endOfWeek(calWeek) }).map((day) => {
                      const dayEvents = orgEvents?.filter((e) => isSameDay(new Date(e.startTime), day)) || [];
                      const isSelected = isSameDay(day, calSelectedDate);
                      const isToday = isSameDay(day, new Date());
                      return (
                        <button
                          key={day.toISOString()}
                          onClick={() => setCalSelectedDate(day)}
                          className={`flex flex-col items-center gap-1 py-2 rounded-xl transition-colors ${isSelected ? "bg-primary text-primary-foreground" : isToday ? "bg-accent" : "hover:bg-accent/50"}`}
                        >
                          <span className="text-[10px] font-medium uppercase">{format(day, "EEE")}</span>
                          <span className={`text-lg font-semibold leading-none`}>{format(day, "d")}</span>
                          {dayEvents.length > 0 && (
                            <div className="flex gap-0.5">
                              {dayEvents.slice(0, 3).map((e) => (
                                <div key={e.id} className={`h-1.5 w-1.5 rounded-full ${isSelected ? "bg-primary-foreground" : e.eventType === "class" ? "bg-teal-500" : e.eventType === "game" ? "bg-blue-500" : e.eventType === "practice" ? "bg-green-500" : "bg-muted-foreground"}`} />
                              ))}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
              <Card className="lg:col-span-2">
                <CardHeader className="flex flex-row items-center justify-between gap-4">
                  <CardTitle>{format(calMonth, "MMMM yyyy")}</CardTitle>
                  <div className="flex gap-2">
                    <Button variant="outline" size="icon" onClick={() => setCalMonth(subMonths(calMonth, 1))}>
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="icon" onClick={() => setCalMonth(addMonths(calMonth, 1))}>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-7 gap-px bg-border rounded-lg overflow-hidden">
                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                      <div key={day} className="bg-muted p-2 text-center text-sm font-medium">{day}</div>
                    ))}
                    {Array(startOfMonth(calMonth).getDay()).fill(null).map((_, i) => (
                      <div key={`empty-${i}`} className="bg-card p-2 min-h-[80px]" />
                    ))}
                    {eachDayOfInterval({ start: startOfMonth(calMonth), end: endOfMonth(calMonth) }).map((day) => {
                      const dayEvents = orgEvents?.filter((e) => isSameDay(new Date(e.startTime), day)) || [];
                      const isSelected = isSameDay(day, calSelectedDate);
                      const isToday = isSameDay(day, new Date());
                      return (
                        <button
                          key={day.toISOString()}
                          onClick={() => setCalSelectedDate(day)}
                          className={`bg-card p-2 min-h-[80px] text-left hover:bg-accent/50 transition-colors ${isSelected ? "ring-2 ring-primary ring-inset" : ""}`}
                        >
                          <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-sm ${isToday ? "bg-primary text-primary-foreground" : ""}`}>
                            {format(day, "d")}
                          </span>
                          <div className="mt-1 space-y-1">
                            {dayEvents.slice(0, 2).map((event) => (
                              <div key={event.id} className={`h-1.5 w-full rounded-full ${event.eventType === "game" ? "bg-blue-500" : event.eventType === "class" ? "bg-teal-500" : event.eventType === "practice" ? "bg-green-500" : event.eventType === "tournament" ? "bg-orange-500" : event.eventType === "meeting" ? "bg-purple-500" : "bg-muted"}`} />
                            ))}
                            {dayEvents.length > 2 && <span className="text-xs text-muted-foreground">+{dayEvents.length - 2}</span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Calendar className="h-5 w-5" />
                    {format(calSelectedDate, "EEEE, MMMM d")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {orgEventsLoading ? (
                    <div className="space-y-3">
                      {[1, 2].map((i) => <Skeleton key={i} className="h-24 w-full" />)}
                    </div>
                  ) : (() => {
                    const selectedDayEvents = orgEvents?.filter((e) => isSameDay(new Date(e.startTime), calSelectedDate)) || [];
                    return selectedDayEvents.length > 0 ? (
                      <div className="space-y-3">
                        {selectedDayEvents.map((event) => {
                          const userRsvp = event.userRsvp;
                          const isGoing = userRsvp?.status === "going";
                          const isFutureEvent = new Date(event.startTime) > new Date();
                          const cancellationLocked = (() => {
                            if (!organization?.cancellationDeadline || !isGoing || canWrite) return false;
                            const now = new Date();
                            const eventStart = new Date(event.startTime);
                            const minutesBefore = (eventStart.getTime() - now.getTime()) / (1000 * 60);
                            return minutesBefore < organization.cancellationDeadline;
                          })();
                          const cancellationLockText = (() => {
                            if (!organization?.cancellationDeadline) return "";
                            const d = organization.cancellationDeadline;
                            if (d % 1440 === 0) return `Cancellation locked (${d / 1440} day${d / 1440 > 1 ? "s" : ""} before class)`;
                            if (d % 60 === 0) return `Cancellation locked (${d / 60} hour${d / 60 > 1 ? "s" : ""} before class)`;
                            return `Cancellation locked (${d} min before class)`;
                          })();
                          return (
                          <div key={event.id} className="rounded-lg border p-4">
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="font-medium">{event.title}</h4>
                              <Badge variant="secondary" className={`${event.eventType === "game" ? "bg-blue-500/10 text-blue-600" : event.eventType === "class" ? "bg-teal-500/10 text-teal-600" : event.eventType === "practice" ? "bg-green-500/10 text-green-600" : event.eventType === "tournament" ? "bg-orange-500/10 text-orange-600" : event.eventType === "meeting" ? "bg-purple-500/10 text-purple-600" : "bg-muted text-muted-foreground"}`}>
                                {event.eventType}
                              </Badge>
                            </div>
                            <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                              <div className="flex items-center gap-2">
                                <Clock className="h-4 w-4" />
                                <span>{format(new Date(event.startTime), "h:mm a")} - {format(new Date(event.endTime), "h:mm a")}</span>
                              </div>
                              {event.location && (
                                <div className="flex items-center gap-2">
                                  <MapPin className="h-4 w-4" />
                                  <span>{event.location}</span>
                                </div>
                              )}
                              {(event as any).maxCapacity && (
                                <div className="flex items-center gap-2">
                                  <Users className="h-4 w-4" />
                                  <span>Capacity: {(event as any).maxCapacity}</span>
                                </div>
                              )}
                            </div>
                            {event.description && <p className="mt-2 text-sm text-muted-foreground">{event.description}</p>}

                            {myAttendance && (
                              <div className="mt-2 text-xs text-muted-foreground">
                                Sessions used: {myAttendance.used} / {myAttendance.limit} ({myAttendance.frequency})
                              </div>
                            )}

                            <div className="mt-3 flex items-center gap-2 flex-wrap">
                              {isFutureEvent && !canWrite && (
                                isGoing ? (
                                  cancellationLocked ? (
                                    <span className="text-xs text-amber-600 flex items-center gap-1">
                                      <Clock className="h-3 w-3" /> {cancellationLockText}
                                    </span>
                                  ) : (
                                    <Button variant="outline" size="sm" onClick={() => rsvpMutation.mutate({ eventId: event.id, status: "not_going" })} disabled={rsvpMutation.isPending}>
                                      <X className="h-4 w-4 mr-1" /> Cancel RSVP
                                    </Button>
                                  )
                                ) : (
                                  <Button size="sm" onClick={() => rsvpMutation.mutate({ eventId: event.id, status: "going" })} disabled={rsvpMutation.isPending}>
                                    <Check className="h-4 w-4 mr-1" /> Sign Up
                                  </Button>
                                )
                              )}
                              {isFutureEvent && canWrite && (
                                <>
                                  {isGoing ? (
                                    <Button variant="outline" size="sm" onClick={() => rsvpMutation.mutate({ eventId: event.id, status: "not_going" })} disabled={rsvpMutation.isPending}>
                                      <X className="h-4 w-4 mr-1" /> Cancel RSVP
                                    </Button>
                                  ) : (
                                    <Button size="sm" variant="outline" onClick={() => rsvpMutation.mutate({ eventId: event.id, status: "going" })} disabled={rsvpMutation.isPending}>
                                      <Check className="h-4 w-4 mr-1" /> Sign Up
                                    </Button>
                                  )}
                                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => deleteOrgEventMutation.mutate(event.id)}>
                                    <Trash2 className="h-4 w-4 mr-1" /> Delete
                                  </Button>
                                </>
                              )}
                              {isGoing && <Badge variant="secondary" className="bg-green-500/10 text-green-600">Signed Up</Badge>}
                            </div>
                          </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-8 text-center">
                        <Calendar className="h-8 w-8 text-muted-foreground mb-2" />
                        <p className="text-muted-foreground text-sm">No events scheduled</p>
                      </div>
                    );
                  })()}
                </CardContent>
              </Card>
            </div>

            <Card className="mt-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Calendar className="h-5 w-5" />
                  Upcoming Classes
                </CardTitle>
              </CardHeader>
              <CardContent>
                {(() => {
                  const now = new Date();
                  const upcomingOrgEvents = orgEvents?.filter((e) => new Date(e.startTime) > now).slice(0, 8) || [];
                  return upcomingOrgEvents.length > 0 ? (
                    <div className="space-y-3">
                      {upcomingOrgEvents.map((event) => {
                        const userRsvp = event.userRsvp;
                        const isGoing = userRsvp?.status === "going";
                        const upcomingLocked = (() => {
                          if (!organization?.cancellationDeadline || !isGoing || canWrite) return false;
                          const now = new Date();
                          const eventStart = new Date(event.startTime);
                          const minutesBefore = (eventStart.getTime() - now.getTime()) / (1000 * 60);
                          return minutesBefore < organization.cancellationDeadline;
                        })();
                        return (
                          <div key={event.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 rounded-lg border p-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex flex-col items-center justify-center rounded-lg bg-muted p-2 text-center min-w-[50px]">
                                <span className="text-xs font-medium text-muted-foreground">{format(new Date(event.startTime), "MMM")}</span>
                                <span className="text-lg font-bold">{format(new Date(event.startTime), "dd")}</span>
                              </div>
                              <div className="min-w-0">
                                <h4 className="font-medium truncate">{event.title}</h4>
                                <p className="text-sm text-muted-foreground">
                                  {format(new Date(event.startTime), "EEEE")} &middot; {format(new Date(event.startTime), "h:mm a")} - {format(new Date(event.endTime), "h:mm a")}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {isGoing ? (
                                <>
                                  <Badge variant="secondary" className="bg-green-500/10 text-green-600">Signed Up</Badge>
                                  {upcomingLocked ? (
                                    <span className="text-xs text-amber-600 flex items-center gap-1">
                                      <Clock className="h-3 w-3" /> Locked
                                    </span>
                                  ) : (
                                    <Button variant="outline" size="sm" onClick={() => rsvpMutation.mutate({ eventId: event.id, status: "not_going" })} disabled={rsvpMutation.isPending}>
                                      <X className="h-3 w-3 mr-1" /> Cancel
                                    </Button>
                                  )}
                                </>
                              ) : (
                                <Button size="sm" onClick={() => rsvpMutation.mutate({ eventId: event.id, status: "going" })} disabled={rsvpMutation.isPending}>
                                  <Check className="h-3 w-3 mr-1" /> Sign Up
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm">No upcoming events</p>
                  );
                })()}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {isGymOrg && (
          <TabsContent value="workouts" className="mt-4">
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Button variant="outline" size="icon" onClick={() => {
                    const prev = new Date(workoutDate);
                    prev.setDate(prev.getDate() - 1);
                    setWorkoutDate(prev);
                  }}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <div className="text-center">
                    <h2 className="text-xl font-semibold">{format(workoutDate, "EEEE, MMMM d, yyyy")}</h2>
                    {workoutDate.toDateString() === new Date().toDateString() && (
                      <Badge variant="secondary" className="mt-1">Today</Badge>
                    )}
                  </div>
                  <Button variant="outline" size="icon" onClick={() => {
                    const next = new Date(workoutDate);
                    next.setDate(next.getDate() + 1);
                    setWorkoutDate(next);
                  }}>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  {workoutDate.toDateString() !== new Date().toDateString() && (
                    <Button variant="ghost" size="sm" onClick={() => setWorkoutDate(new Date())}>
                      Today
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="date"
                    value={workoutDateStr}
                    onChange={(e) => {
                      if (e.target.value) {
                        const [y, m, d] = e.target.value.split("-").map(Number);
                        setWorkoutDate(new Date(y, m - 1, d));
                      }
                    }}
                    className="w-auto"
                  />
                  {canWrite && (
                    <Button onClick={() => {
                      setEditingWorkout(null);
                      setWorkoutTitle("");
                      setWorkoutDescription("");
                      setWorkoutExercises([]);
                      setShowTemplatePicker(false);
                      setShowCreateWorkout(true);
                    }} data-testid="button-create-workout">
                      <Plus className="mr-2 h-4 w-4" />
                      Add Workout
                    </Button>
                  )}
                </div>
              </div>

              {showCreateWorkout && canWrite && (
                <div className="space-y-4">
                  <Card>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle>New Workout for {format(workoutDate, "MMMM d, yyyy")}</CardTitle>
                        <Button variant="outline" size="sm" onClick={() => setShowTemplatePicker(!showTemplatePicker)}>
                          <Dumbbell className="mr-2 h-4 w-4" />
                          {showTemplatePicker ? "Hide Exercises" : "Browse Exercises"}
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="flex flex-col lg:flex-row gap-6">
                        <div className="space-y-4 flex-1 min-w-0">
                          <div>
                            <Label>Title</Label>
                            <Input
                              value={workoutTitle}
                              onChange={(e) => setWorkoutTitle(e.target.value)}
                              placeholder="e.g., Upper Body Strength, HIIT Circuit, Legs & Core"
                              data-testid="input-workout-title"
                            />
                          </div>
                          <div>
                            <Label>Description</Label>
                            <Textarea
                              value={workoutDescription}
                              onChange={(e) => setWorkoutDescription(e.target.value)}
                              placeholder="Pick exercises from the list or type your own..."
                              rows={10}
                              className="font-mono text-sm"
                              data-testid="input-workout-description"
                            />
                          </div>
                          <div>
                            <Label>Allowed Exercises for Logging</Label>
                            <p className="text-xs text-muted-foreground mb-2">Specify which exercises members can log results for. Leave empty to allow any exercise.</p>
                            <div className="flex gap-2 mb-2">
                              <div className="relative flex-1">
                                <Input
                                  placeholder="Type exercise name or search..."
                                  value={exerciseInput}
                                  onChange={(e) => { setExerciseInput(e.target.value); setExercisePickerSearch(e.target.value); }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" && exerciseInput.trim()) {
                                      e.preventDefault();
                                      if (!workoutExercises.includes(exerciseInput.trim())) {
                                        setWorkoutExercises([...workoutExercises, exerciseInput.trim()]);
                                      }
                                      setExerciseInput("");
                                      setExercisePickerSearch("");
                                    }
                                  }}
                                />
                                {exercisePickerSearch && (
                                  <div className="absolute z-10 top-full left-0 right-0 mt-1 border rounded-md bg-popover shadow-md max-h-40 overflow-y-auto">
                                    {CROSSFIT_EXERCISES
                                      .filter(ex => {
                                        const q = exercisePickerSearch.toLowerCase();
                                        return ex.name.toLowerCase().includes(q);
                                      })
                                      .filter(ex => !workoutExercises.includes(ex.name))
                                      .slice(0, 10)
                                      .map(ex => (
                                        <div
                                          key={ex.name}
                                          className="px-3 py-1.5 text-sm hover:bg-accent cursor-pointer"
                                          onClick={() => {
                                            setWorkoutExercises([...workoutExercises, ex.name]);
                                            setExerciseInput("");
                                            setExercisePickerSearch("");
                                          }}
                                        >
                                          {ex.name} <span className="text-muted-foreground text-xs">({ex.category})</span>
                                        </div>
                                      ))}
                                    {exercisePickerSearch.trim() && !CROSSFIT_EXERCISES.some(ex => ex.name.toLowerCase() === exercisePickerSearch.toLowerCase()) && (
                                      <div
                                        className="px-3 py-1.5 text-sm hover:bg-accent cursor-pointer border-t"
                                        onClick={() => {
                                          if (!workoutExercises.includes(exercisePickerSearch.trim())) {
                                            setWorkoutExercises([...workoutExercises, exercisePickerSearch.trim()]);
                                          }
                                          setExerciseInput("");
                                          setExercisePickerSearch("");
                                        }}
                                      >
                                        Add custom: "<span className="font-medium">{exercisePickerSearch.trim()}</span>"
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  if (exerciseInput.trim() && !workoutExercises.includes(exerciseInput.trim())) {
                                    setWorkoutExercises([...workoutExercises, exerciseInput.trim()]);
                                    setExerciseInput("");
                                    setExercisePickerSearch("");
                                  }
                                }}
                                disabled={!exerciseInput.trim()}
                              >
                                <Plus className="h-4 w-4" />
                              </Button>
                            </div>
                            {workoutExercises.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {workoutExercises.map(ex => (
                                  <Badge key={ex} variant="secondary" className="gap-1 pr-1">
                                    {ex}
                                    <button
                                      type="button"
                                      className="ml-1 rounded-full hover:bg-destructive/20 p-0.5"
                                      onClick={() => setWorkoutExercises(workoutExercises.filter(e => e !== ex))}
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  </Badge>
                                ))}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 text-xs text-muted-foreground"
                                  onClick={() => setWorkoutExercises([])}
                                >
                                  Clear all
                                </Button>
                              </div>
                            )}
                          </div>
                          <div className="flex gap-2">
                            <Button
                              onClick={() => createWorkoutMutation.mutate({
                                title: workoutTitle,
                                description: workoutDescription,
                                workoutDate: workoutDateStr,
                                exercises: workoutExercises.length > 0 ? JSON.stringify(workoutExercises) : undefined,
                              })}
                              disabled={!workoutTitle.trim() || createWorkoutMutation.isPending}
                              data-testid="button-save-workout"
                            >
                              {createWorkoutMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                              Create Workout
                            </Button>
                            <Button variant="outline" onClick={() => { setShowCreateWorkout(false); setShowTemplatePicker(false); }}>Cancel</Button>
                          </div>
                        </div>

                        {showTemplatePicker && (
                          <div className="w-full lg:w-[340px] shrink-0 border rounded-lg p-4 space-y-3 bg-muted/30">
                            <h4 className="font-semibold text-sm">Add Exercises</h4>
                            <Input
                              placeholder="Search exercises..."
                              value={templateSearch}
                              onChange={(e) => setTemplateSearch(e.target.value)}
                              className="h-8 text-sm"
                            />
                            <Select value={templateCategory} onValueChange={setTemplateCategory}>
                              <SelectTrigger className="h-8 text-sm">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {EXERCISE_CATEGORIES.map((cat) => (
                                  <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <ScrollArea className="h-[300px]">
                              <div className="space-y-1 pr-3">
                                {CROSSFIT_EXERCISES
                                  .filter((ex) => templateCategory === "All" || ex.category === templateCategory)
                                  .filter((ex) => {
                                    if (!templateSearch.trim()) return true;
                                    const q = templateSearch.toLowerCase();
                                    return ex.name.toLowerCase().includes(q) || ex.category.toLowerCase().includes(q);
                                  })
                                  .map((exercise, idx) => (
                                    <button
                                      key={idx}
                                      type="button"
                                      className="w-full text-left px-3 py-2 rounded-md hover:bg-accent transition-colors text-sm group"
                                      onClick={() => {
                                        const line = `- ${exercise.name}: ${exercise.defaultReps}`;
                                        setWorkoutDescription((prev) =>
                                          prev.trim() ? prev.trimEnd() + "\n" + line : line
                                        );
                                      }}
                                    >
                                      <div className="flex items-center justify-between">
                                        <span className="font-medium">{exercise.name}</span>
                                        <Plus className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                                      </div>
                                      <span className="text-xs text-muted-foreground">{exercise.category} · {exercise.defaultReps}</span>
                                    </button>
                                  ))}
                                {CROSSFIT_EXERCISES
                                  .filter((ex) => templateCategory === "All" || ex.category === templateCategory)
                                  .filter((ex) => {
                                    if (!templateSearch.trim()) return true;
                                    const q = templateSearch.toLowerCase();
                                    return ex.name.toLowerCase().includes(q) || ex.category.toLowerCase().includes(q);
                                  }).length === 0 && (
                                  <p className="text-center text-muted-foreground text-sm py-6">No exercises found.</p>
                                )}
                              </div>
                            </ScrollArea>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}

              {editingWorkout && canWrite && (
                <Card>
                  <CardHeader>
                    <CardTitle>Edit Workout</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4 max-w-lg">
                      <div>
                        <Label>Title</Label>
                        <Input
                          value={workoutTitle}
                          onChange={(e) => setWorkoutTitle(e.target.value)}
                        />
                      </div>
                      <div>
                        <Label>Description</Label>
                        <Textarea
                          value={workoutDescription}
                          onChange={(e) => setWorkoutDescription(e.target.value)}
                          rows={8}
                          className="font-mono text-sm"
                        />
                      </div>
                      <div>
                        <Label>Allowed Exercises for Logging</Label>
                        <p className="text-xs text-muted-foreground mb-2">Specify which exercises members can log results for. Leave empty to allow any exercise.</p>
                        <div className="flex gap-2 mb-2">
                          <div className="relative flex-1">
                            <Input
                              placeholder="Type exercise name or search..."
                              value={exerciseInput}
                              onChange={(e) => { setExerciseInput(e.target.value); setExercisePickerSearch(e.target.value); }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && exerciseInput.trim()) {
                                  e.preventDefault();
                                  if (!workoutExercises.includes(exerciseInput.trim())) {
                                    setWorkoutExercises([...workoutExercises, exerciseInput.trim()]);
                                  }
                                  setExerciseInput("");
                                  setExercisePickerSearch("");
                                }
                              }}
                            />
                            {exercisePickerSearch && (
                              <div className="absolute z-10 top-full left-0 right-0 mt-1 border rounded-md bg-popover shadow-md max-h-40 overflow-y-auto">
                                {CROSSFIT_EXERCISES
                                  .filter(ex => ex.name.toLowerCase().includes(exercisePickerSearch.toLowerCase()))
                                  .filter(ex => !workoutExercises.includes(ex.name))
                                  .slice(0, 10)
                                  .map(ex => (
                                    <div
                                      key={ex.name}
                                      className="px-3 py-1.5 text-sm hover:bg-accent cursor-pointer"
                                      onClick={() => {
                                        setWorkoutExercises([...workoutExercises, ex.name]);
                                        setExerciseInput("");
                                        setExercisePickerSearch("");
                                      }}
                                    >
                                      {ex.name} <span className="text-muted-foreground text-xs">({ex.category})</span>
                                    </div>
                                  ))}
                                {exercisePickerSearch.trim() && !CROSSFIT_EXERCISES.some(ex => ex.name.toLowerCase() === exercisePickerSearch.toLowerCase()) && (
                                  <div
                                    className="px-3 py-1.5 text-sm hover:bg-accent cursor-pointer border-t"
                                    onClick={() => {
                                      if (!workoutExercises.includes(exercisePickerSearch.trim())) {
                                        setWorkoutExercises([...workoutExercises, exercisePickerSearch.trim()]);
                                      }
                                      setExerciseInput("");
                                      setExercisePickerSearch("");
                                    }}
                                  >
                                    Add custom: "<span className="font-medium">{exercisePickerSearch.trim()}</span>"
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              if (exerciseInput.trim() && !workoutExercises.includes(exerciseInput.trim())) {
                                setWorkoutExercises([...workoutExercises, exerciseInput.trim()]);
                                setExerciseInput("");
                                setExercisePickerSearch("");
                              }
                            }}
                            disabled={!exerciseInput.trim()}
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                        </div>
                        {workoutExercises.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {workoutExercises.map(ex => (
                              <Badge key={ex} variant="secondary" className="gap-1 pr-1">
                                {ex}
                                <button
                                  type="button"
                                  className="ml-1 rounded-full hover:bg-destructive/20 p-0.5"
                                  onClick={() => setWorkoutExercises(workoutExercises.filter(e => e !== ex))}
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </Badge>
                            ))}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 text-xs text-muted-foreground"
                              onClick={() => setWorkoutExercises([])}
                            >
                              Clear all
                            </Button>
                          </div>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <Button
                          onClick={() => updateWorkoutMutation.mutate({
                            id: editingWorkout.id,
                            data: {
                              title: workoutTitle,
                              description: workoutDescription,
                              exercises: workoutExercises.length > 0 ? JSON.stringify(workoutExercises) : undefined,
                            },
                          })}
                          disabled={!workoutTitle.trim() || updateWorkoutMutation.isPending}
                        >
                          {updateWorkoutMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                          Save Changes
                        </Button>
                        <Button variant="outline" onClick={() => {
                          setEditingWorkout(null);
                          setWorkoutTitle("");
                          setWorkoutDescription("");
                          setWorkoutExercises([]);
                        }}>Cancel</Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {workoutsLoading ? (
                <div className="space-y-4">
                  {[1, 2].map((i) => <Skeleton key={i} className="h-40 w-full" />)}
                </div>
              ) : dayWorkouts && dayWorkouts.length > 0 ? (
                <div className="space-y-4">
                  {dayWorkouts.map((workout: any) => (
                    <Card key={workout.id}>
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between">
                          <div>
                            <CardTitle className="flex items-center gap-2">
                              <Dumbbell className="h-5 w-5 text-primary" />
                              {workout.title}
                            </CardTitle>
                            {workout.creator && (
                              <p className="text-sm text-muted-foreground mt-1">
                                Posted by {workout.creator.firstName} {workout.creator.lastName}
                              </p>
                            )}
                          </div>
                          {canWrite && (
                            <div className="flex gap-1">
                              <Button variant="ghost" size="icon" onClick={() => {
                                setEditingWorkout(workout);
                                setWorkoutTitle(workout.title);
                                setWorkoutDescription(workout.description || "");
                                try {
                                  setWorkoutExercises(workout.exercises ? JSON.parse(workout.exercises) : []);
                                } catch { setWorkoutExercises([]); }
                                setShowCreateWorkout(false);
                              }}>
                                <PenLine className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" size="icon" onClick={() => {
                                if (confirm("Delete this workout?")) {
                                  deleteWorkoutMutation.mutate(workout.id);
                                }
                              }}>
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </div>
                          )}
                        </div>
                      </CardHeader>
                      {workout.description && (
                        <CardContent className="pb-2">
                          <div className="whitespace-pre-wrap text-sm bg-muted/50 rounded-lg p-4 font-mono">
                            {workout.description}
                          </div>
                        </CardContent>
                      )}
                      {workout.exercises && (() => { try { const exList = JSON.parse(workout.exercises); return exList.length > 0 ? (
                        <CardContent className={workout.description ? "pt-0 pb-2" : "pb-2"}>
                          <div className="flex flex-wrap gap-1.5 items-center">
                            <span className="text-xs text-muted-foreground font-medium">Log results for:</span>
                            {exList.map((ex: string) => (
                              <Badge key={ex} variant="outline" className="text-xs">{ex}</Badge>
                            ))}
                          </div>
                        </CardContent>
                      ) : null; } catch { return null; } })()}
                      <CardContent className={workout.description || workout.exercises ? "pt-0" : ""}>
                        {new Date(workout.workoutDate) <= new Date(new Date().toDateString()) ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => setLogResultWorkout(workout)}
                          >
                            <Trophy className="h-4 w-4" />
                            Log Results
                          </Button>
                        ) : (
                          <p className="text-xs text-muted-foreground italic">Results can be logged on or after the workout date</p>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : (
                <Card>
                  <CardContent className="flex flex-col items-center justify-center py-12">
                    <Dumbbell className="h-12 w-12 text-muted-foreground/50 mb-4" />
                    <h3 className="text-lg font-medium mb-1">No workouts for this day</h3>
                    <p className="text-sm text-muted-foreground">
                      {canWrite
                        ? "Click 'Add Workout' to create the workout of the day."
                        : "Check back later or try a different date."}
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>
        )}

        {logResultWorkout && (
          <LogResultDialog
            open={!!logResultWorkout}
            onClose={() => setLogResultWorkout(null)}
            workoutId={logResultWorkout.id}
            workoutTitle={logResultWorkout.title}
            orgId={orgId}
            allowedExercises={(() => { try { return logResultWorkout.exercises ? JSON.parse(logResultWorkout.exercises) : undefined; } catch { return undefined; } })()}
          />
        )}

        {isGymOrg && !canWrite && (
          <TabsContent value="my-account" className="mt-4">
            <MyAccountPanel orgId={orgId} user={user!} members={members || []} orgWaivers={orgWaivers || []} myAttendance={myAttendance} />
          </TabsContent>
        )}

        {canWrite && (
          <TabsContent value="members" className="mt-4">
          {isGymOrg && canWrite && (
            <div className="flex justify-end mb-4">
              <Button onClick={() => setShowAddMember(true)} data-testid="button-add-gym-member">
                <Plus className="h-4 w-4 mr-2" />
                Add Member
              </Button>
            </div>
          )}
          {membersLoading ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-20 w-full" />
              ))}
            </div>
          ) : members && members.length > 0 ? (
            isGymOrg ? (
              <div className="space-y-3">
                {members.map((member) => (
                  <OrgMemberManageCard
                    key={member.id}
                    member={member}
                    isExpanded={expandedMemberId === member.id}
                    onToggle={() => setExpandedMemberId(expandedMemberId === member.id ? null : member.id)}
                    canWrite={canWrite}
                    isOrgAdmin={isOrgAdmin}
                    feeOptions={feeOptionsList || []}
                    orgWaivers={orgWaivers || []}
                    orgId={orgId}
                    currentUserId={user?.id || ""}
                  />
                ))}
              </div>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {members.map((member) => (
                  <Card key={member.id}>
                    <CardContent className="p-3 sm:p-4">
                      <div className="flex items-start gap-3 sm:gap-4">
                        <Avatar className="h-10 w-10 sm:h-12 sm:w-12 shrink-0">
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
                          <p className="text-sm text-muted-foreground truncate">
                            {member.user?.email}
                          </p>
                          {member.user && (
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Username: <span className="font-mono">{(member.user as any).username}</span>
                            </p>
                          )}
                          {isGymOrg && canWrite && (
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs text-muted-foreground">Billing day:</span>
                              <select
                                className="text-xs border rounded px-1 py-0.5 bg-background"
                                value={(member as any).billingDate || ""}
                                onChange={(e) => {
                                  const val = e.target.value ? parseInt(e.target.value) : null;
                                  apiRequest("PATCH", `/api/organizations/${orgId}/members/${member.id}/billing-date`, { billingDate: val })
                                    .then(() => {
                                      queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "members"] });
                                      toast({ title: "Billing date updated" });
                                    })
                                    .catch(() => toast({ title: "Error", description: "Failed to update billing date", variant: "destructive" }));
                                }}
                              >
                                <option value="">Auto (join date)</option>
                                {Array.from({ length: 28 }, (_, i) => i + 1).map(d => (
                                  <option key={d} value={d}>{d}</option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {canWrite && member.user && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2"
                              onClick={() => {
                                if (editingCredentialsId === member.id) {
                                  setEditingCredentialsId(null);
                                } else {
                                  setEditingCredentialsId(member.id);
                                  setCredentialsForm({ username: (member.user as any)?.username || "", password: "" });
                                }
                              }}
                            >
                              <KeyRound className="h-4 w-4" />
                              <span className="ml-1 text-xs">Credentials</span>
                            </Button>
                          )}
                          {canWrite && member.user?.email && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2"
                              disabled={sendingLoginInfoId === member.id}
                              onClick={async () => {
                                setSendingLoginInfoId(member.id);
                                try {
                                  await apiRequest("POST", `/api/organizations/${orgId}/members/${member.id}/send-login-info`);
                                  toast({ title: "Login info sent", description: `Email sent to ${member.user?.email}` });
                                } catch (err: any) {
                                  const msg = err?.message || "Failed to send login info";
                                  toast({ title: "Error", description: msg, variant: "destructive" });
                                } finally {
                                  setSendingLoginInfoId(null);
                                }
                              }}
                            >
                              {sendingLoginInfoId === member.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Mail className="h-4 w-4" />
                              )}
                              <span className="ml-1 text-xs">Send Login</span>
                            </Button>
                          )}
                          {isOrgAdmin ? (
                            <Select
                              value={member.role}
                              onValueChange={async (newRole) => {
                                try {
                                  await apiRequest("PATCH", `/api/organizations/${orgId}/members/${member.id}/role`, { role: newRole });
                                  queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "members"] });
                                  toast({ title: "Role updated", description: `${member.user?.firstName || "Member"} is now ${formatRole(newRole)}` });
                                } catch (err: any) {
                                  toast({ title: "Error", description: err?.message || "Failed to update role", variant: "destructive" });
                                }
                              }}
                            >
                              <SelectTrigger className="h-7 w-[130px] text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="admin">Admin</SelectItem>
                                <SelectItem value="head_coach">Head Coach</SelectItem>
                                <SelectItem value="member">Member</SelectItem>
                              </SelectContent>
                            </Select>
                          ) : (
                            <Badge variant="outline" className={getRoleBadgeClass(member.role)}>
                              {formatRole(member.role)}
                            </Badge>
                          )}
                        </div>
                      </div>
                      {editingCredentialsId === member.id && canWrite && (
                        <div className="mt-3 pt-3 border-t space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="text-xs font-medium text-muted-foreground mb-1 block">Username</label>
                              <Input
                                value={credentialsForm.username}
                                onChange={(e) => setCredentialsForm(f => ({ ...f, username: e.target.value }))}
                                placeholder="Username (min 3 chars)"
                                className="h-8 text-sm"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-medium text-muted-foreground mb-1 block">New Password</label>
                              <Input
                                type="password"
                                value={credentialsForm.password}
                                onChange={(e) => setCredentialsForm(f => ({ ...f, password: e.target.value }))}
                                placeholder="Leave blank to keep current"
                                className="h-8 text-sm"
                              />
                            </div>
                          </div>
                          <div className="flex gap-2 justify-end">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setEditingCredentialsId(null)}
                            >
                              Cancel
                            </Button>
                            <Button
                              size="sm"
                              disabled={savingCredentials || (!credentialsForm.username && !credentialsForm.password)}
                              onClick={async () => {
                                setSavingCredentials(true);
                                try {
                                  const payload: any = {};
                                  if (credentialsForm.username && credentialsForm.username !== (member.user as any)?.username) {
                                    payload.username = credentialsForm.username;
                                  }
                                  if (credentialsForm.password) {
                                    payload.password = credentialsForm.password;
                                  }
                                  if (Object.keys(payload).length === 0) {
                                    toast({ title: "No changes", description: "No changes were made" });
                                    return;
                                  }
                                  await apiRequest("PATCH", `/api/organizations/${orgId}/members/${member.id}/credentials`, payload);
                                  queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId, "members"] });
                                  toast({ title: "Credentials updated" });
                                  setEditingCredentialsId(null);
                                } catch (err: any) {
                                  const msg = err?.message || "Failed to update credentials";
                                  toast({ title: "Error", description: msg, variant: "destructive" });
                                } finally {
                                  setSavingCredentials(false);
                                }
                              }}
                            >
                              {savingCredentials ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                              Save Credentials
                            </Button>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12">
                <Users className="h-12 w-12 text-muted-foreground mb-4" />
                <p className="text-muted-foreground">No members in this organization yet</p>
                {isGymOrg && canWrite && (
                  <Button onClick={() => setShowAddMember(true)} variant="outline" className="mt-4">
                    <Plus className="h-4 w-4 mr-2" />
                    Add Your First Member
                  </Button>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>
        )}

        {canWrite && (
          <TabsContent value="fees" className="mt-4">
          <div className="flex flex-col gap-4">
            <h3 className="text-lg font-semibold">Fee Options</h3>

            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <div className="grid grid-cols-[1fr_1fr_1fr_1fr_auto] gap-3 p-4 border-b bg-muted/50 min-w-[500px]">
                  <p className="text-sm font-medium text-muted-foreground">Amount</p>
                  <p className="text-sm font-medium text-muted-foreground">Frequency</p>
                  <p className="text-sm font-medium text-muted-foreground">Attendance</p>
                  <p className="text-sm font-medium text-muted-foreground">Total (Annual)</p>
                  <div className="w-9" />
                </div>

                {feeOptionsList && feeOptionsList.length > 0 && (
                  <div>
                    {feeOptionsList.map((fee) => (
                      <div
                        key={fee.id}
                        className="grid grid-cols-[1fr_1fr_1fr_1fr_auto] gap-3 items-center p-4 border-b last:border-b-0 min-w-[500px]"
                        data-testid={`fee-row-${fee.id}`}
                      >
                        <p className="font-medium" data-testid={`fee-amount-${fee.id}`}>
                          {formatAmount(fee.amount)}
                        </p>
                        <p className="capitalize" data-testid={`fee-frequency-${fee.id}`}>
                          {fee.frequency}
                        </p>
                        <p data-testid={`fee-attendance-${fee.id}`}>
                          {fee.attendance === 0 ? "Unlimited" : `${fee.attendance}/${fee.frequency === "weekly" ? "wk" : fee.frequency === "monthly" ? "mo" : "yr"}`}
                        </p>
                        <p className="font-semibold" data-testid={`fee-total-${fee.id}`}>
                          {calculateTotal(fee.amount, fee.frequency)}
                        </p>
                        {canWrite ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => deleteFeeMutation.mutate(fee.id)}
                            disabled={deleteFeeMutation.isPending}
                            data-testid={`button-delete-fee-${fee.id}`}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        ) : (
                          <div className="w-9" />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {(!feeOptionsList || feeOptionsList.length === 0) && !canWrite && (
                  <div className="flex flex-col items-center justify-center py-12">
                    <DollarSign className="h-12 w-12 text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">No fee options configured yet</p>
                  </div>
                )}

                {canWrite && (
                  <Form {...feeForm}>
                    <form
                      onSubmit={feeForm.handleSubmit((data) => addFeeMutation.mutate(data))}
                      className="grid grid-cols-[1fr_1fr_1fr_1fr_auto] gap-3 items-start p-4 bg-muted/30 min-w-[500px]"
                      data-testid="form-add-fee"
                    >
                      <FormField
                        control={feeForm.control}
                        name="amount"
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <Input
                                type="number"
                                step="0.01"
                                min="0.01"
                                placeholder="$ Amount"
                                data-testid="input-fee-amount"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={feeForm.control}
                        name="frequency"
                        render={({ field }) => (
                          <FormItem>
                            <Select
                              onValueChange={field.onChange}
                              value={field.value || ""}
                            >
                              <FormControl>
                                <SelectTrigger data-testid="select-fee-frequency">
                                  <SelectValue placeholder="Frequency" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="weekly">Weekly</SelectItem>
                                <SelectItem value="monthly">Monthly</SelectItem>
                                <SelectItem value="yearly">Yearly</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={feeForm.control}
                        name="attendance"
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <Input
                                type="number"
                                min="0"
                                step="1"
                                placeholder="0 = Unlimited"
                                data-testid="input-fee-attendance"
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <div className="flex items-center min-h-9">
                        <p className="font-semibold" data-testid="text-calculated-total">
                          {watchedAmount && watchedFrequency
                            ? calculateTotal(watchedAmount, watchedFrequency)
                            : "--"}
                        </p>
                      </div>
                      <Button
                        type="submit"
                        size="icon"
                        disabled={addFeeMutation.isPending}
                        data-testid="button-add-fee"
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </form>
                  </Form>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
        )}

        {canWrite && (
          <TabsContent value="waivers" className="mt-4">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-lg font-semibold">Organization Waivers</h3>
              <Badge variant="secondary" data-testid="text-waiver-count">
                {orgWaivers?.length || 0}
              </Badge>
            </div>

            {canWrite && (
              <Card>
                <CardContent className="p-4">
                  <div className="flex flex-col gap-3">
                    <Input
                      placeholder="Waiver title"
                      value={newWaiverTitle}
                      onChange={(e) => setNewWaiverTitle(e.target.value)}
                      data-testid="input-waiver-title"
                    />
                    <Textarea
                      placeholder="Waiver content (optional if uploading a file)"
                      value={newWaiverContent}
                      onChange={(e) => setNewWaiverContent(e.target.value)}
                      className="resize-none"
                      rows={4}
                      data-testid="input-waiver-content"
                    />
                    <div>
                      <Label className="text-sm font-medium mb-1.5 block">Upload Waiver Document (optional)</Label>
                      <div className="flex items-center gap-3">
                        <label
                          className="flex items-center gap-2 px-4 py-2 border border-dashed rounded-md cursor-pointer hover:bg-muted/50 transition-colors text-sm"
                        >
                          <Upload className="h-4 w-4 text-muted-foreground" />
                          <span className="text-muted-foreground">
                            {waiverFile ? waiverFile.name : "Choose PDF, image, or document"}
                          </span>
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.doc,.docx"
                            className="hidden"
                            onChange={(e) => setWaiverFile(e.target.files?.[0] || null)}
                          />
                        </label>
                        {waiverFile && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setWaiverFile(null)}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <Button
                      onClick={() => addWaiverMutation.mutate()}
                      disabled={addWaiverMutation.isPending || !newWaiverTitle.trim() || (!newWaiverContent.trim() && !waiverFile)}
                      data-testid="button-add-waiver"
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      Add Waiver
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {orgWaivers && orgWaivers.length > 0 ? (
              <div className="flex flex-col gap-4">
                {orgWaivers.map((waiver) => (
                  <Card key={waiver.id}>
                    <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
                      <CardTitle className="text-lg">{waiver.title}</CardTitle>
                      {canWrite && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => deleteWaiverMutation.mutate(waiver.id)}
                          disabled={deleteWaiverMutation.isPending}
                          data-testid={`button-delete-waiver-${waiver.id}`}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </CardHeader>
                    <CardContent>
                      {waiver.content && (
                        <p className="text-sm text-muted-foreground mb-2">
                          {waiver.content.length > 200
                            ? `${waiver.content.substring(0, 200)}...`
                            : waiver.content}
                        </p>
                      )}
                      {waiver.fileUrl && (
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                          <FileText className="h-4 w-4 text-primary" />
                          <span className="text-sm font-medium">Uploaded Document</span>
                          <div className="flex items-center gap-1 sm:ml-auto">
                            {canWrite && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openAnnotator(waiver)}
                              >
                                <PenLine className="mr-1 h-3 w-3" />
                                Annotate
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              asChild
                            >
                              <a href={waiver.fileUrl} target="_blank" rel="noopener noreferrer">
                                <Eye className="mr-1 h-3 w-3" />
                                View
                              </a>
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              asChild
                            >
                              <a href={waiver.fileUrl} download>
                                <Download className="mr-1 h-3 w-3" />
                                Download
                              </a>
                            </Button>
                          </div>
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground">
                        Created {format(new Date(waiver.createdAt), "MMM d, yyyy")}
                      </p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <FileText className="h-12 w-12 text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No waivers created yet</p>
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>
        )}

        {canWrite && (
          <TabsContent value="settings" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Organization Settings</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="mb-6 max-w-lg">
                  <label className="text-sm font-medium mb-2 block">Organization Logo</label>
                  <div className="flex items-center gap-4">
                    {organization.logoUrl ? (
                      <img
                        src={organization.logoUrl}
                        alt="Logo"
                        className="h-16 w-16 rounded-lg object-cover border"
                      />
                    ) : (
                      <div className="h-16 w-16 rounded-lg bg-muted flex items-center justify-center border">
                        <Building2 className="h-8 w-8 text-muted-foreground" />
                      </div>
                    )}
                    <div>
                      <input
                        type="file"
                        accept="image/*"
                        id="logo-upload"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setUploadingLogo(true);
                          try {
                            const formData = new FormData();
                            formData.append("logo", file);
                            const res = await fetch(`/api/organizations/${orgId}/logo`, {
                              method: "POST",
                              body: formData,
                              credentials: "include",
                            });
                            if (!res.ok) throw new Error("Upload failed");
                            queryClient.invalidateQueries({ queryKey: ["/api/organizations", orgId] });
                            toast({ title: "Logo updated" });
                          } catch {
                            toast({ title: "Error", description: "Failed to upload logo", variant: "destructive" });
                          } finally {
                            setUploadingLogo(false);
                            e.target.value = "";
                          }
                        }}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={uploadingLogo}
                        onClick={() => document.getElementById("logo-upload")?.click()}
                      >
                        {uploadingLogo ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Upload className="mr-2 h-4 w-4" />
                        )}
                        {organization.logoUrl ? "Change Logo" : "Upload Logo"}
                      </Button>
                      <p className="text-xs text-muted-foreground mt-1">JPG, PNG, or GIF. Max 5MB.</p>
                    </div>
                  </div>
                </div>
                <Form {...form}>
                  <form
                    onSubmit={form.handleSubmit((data) => updateMutation.mutate(data))}
                    className="space-y-6 max-w-lg"
                  >
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Organization Name</FormLabel>
                          <FormControl>
                            <Input data-testid="input-settings-name" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="description"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Description</FormLabel>
                          <FormControl>
                            <Textarea
                              className="resize-none"
                              data-testid="input-settings-description"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="orgType"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Organization Type</FormLabel>
                          <Select
                            onValueChange={field.onChange}
                            value={field.value || ""}
                          >
                            <FormControl>
                              <SelectTrigger data-testid="select-org-type">
                                <SelectValue placeholder="Select a type" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {ORG_TYPES.map((type) => (
                                <SelectItem key={type} value={type} data-testid={`option-org-type-${type}`}>
                                  {type}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <div className="space-y-3 border rounded-lg p-4 bg-muted/30">
                      <div className="flex items-center justify-between">
                        <div>
                          <Label className="text-sm font-medium">Class Cancellation Deadline</Label>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Lock class sign-ups after a set time before the class starts. Members won't be able to cancel after this deadline.
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant={form.watch("cancellationDeadlineEnabled") ? "default" : "outline"}
                          size="sm"
                          onClick={() => {
                            const current = form.getValues("cancellationDeadlineEnabled");
                            form.setValue("cancellationDeadlineEnabled", !current, { shouldDirty: true });
                            if (current) {
                              form.setValue("cancellationDeadlineValue", "", { shouldDirty: true });
                            }
                          }}
                        >
                          {form.watch("cancellationDeadlineEnabled") ? "Enabled" : "Disabled"}
                        </Button>
                      </div>
                      {form.watch("cancellationDeadlineEnabled") && (
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          <Input
                            type="number"
                            min="1"
                            placeholder="e.g. 2"
                            className="w-20 sm:w-24"
                            {...form.register("cancellationDeadlineValue")}
                          />
                          <Select
                            value={form.watch("cancellationDeadlineUnit")}
                            onValueChange={(val) => form.setValue("cancellationDeadlineUnit", val as "minutes" | "hours" | "days", { shouldDirty: true })}
                          >
                            <SelectTrigger className="w-28 sm:w-32">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="minutes">Minutes</SelectItem>
                              <SelectItem value="hours">Hours</SelectItem>
                              <SelectItem value="days">Days</SelectItem>
                            </SelectContent>
                          </Select>
                          <span className="text-sm text-muted-foreground">before class</span>
                        </div>
                      )}
                      {form.formState.errors.cancellationDeadlineValue && (
                        <p className="text-xs text-destructive mt-1">{form.formState.errors.cancellationDeadlineValue.message}</p>
                      )}
                    </div>

                    <Button
                      type="submit"
                      disabled={updateMutation.isPending}
                      data-testid="button-save-settings"
                    >
                      {updateMutation.isPending ? "Saving..." : "Save Settings"}
                    </Button>
                  </form>
                </Form>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={showAddMember} onOpenChange={(open) => { if (!open) { setShowAddMember(false); resetMemberForm(); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Member</DialogTitle>
            <DialogDescription>
              Create an account and add a new member to this organization.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="firstName">First Name *</Label>
                <Input
                  id="firstName"
                  value={newMemberForm.firstName}
                  onChange={(e) => setNewMemberForm((f) => ({ ...f, firstName: e.target.value }))}
                  placeholder="First name"
                  data-testid="input-member-first-name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName">Last Name</Label>
                <Input
                  id="lastName"
                  value={newMemberForm.lastName}
                  onChange={(e) => setNewMemberForm((f) => ({ ...f, lastName: e.target.value }))}
                  placeholder="Last name"
                  data-testid="input-member-last-name"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email *</Label>
              <Input
                id="email"
                type="email"
                value={newMemberForm.email}
                onChange={(e) => setNewMemberForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="member@example.com"
                data-testid="input-member-email"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dateOfBirth">Date of Birth</Label>
              <Input
                id="dateOfBirth"
                type="date"
                value={newMemberForm.dateOfBirth}
                onChange={(e) => setNewMemberForm((f) => ({ ...f, dateOfBirth: e.target.value }))}
                data-testid="input-member-dob"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="username">Username * (min 3 characters)</Label>
              <Input
                id="username"
                value={newMemberForm.username}
                onChange={(e) => setNewMemberForm((f) => ({ ...f, username: e.target.value }))}
                placeholder="username"
                data-testid="input-member-username"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password * (min 6 characters)</Label>
              <Input
                id="password"
                type="password"
                value={newMemberForm.password}
                onChange={(e) => setNewMemberForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Password"
                data-testid="input-member-password"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowAddMember(false); resetMemberForm(); }}>
              Cancel
            </Button>
            <Button
              onClick={() => addGymMemberMutation.mutate(newMemberForm)}
              disabled={
                addGymMemberMutation.isPending ||
                !newMemberForm.firstName.trim() ||
                !newMemberForm.email.trim() ||
                newMemberForm.username.length < 3 ||
                newMemberForm.password.length < 6
              }
              data-testid="button-submit-add-member"
            >
              {addGymMemberMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Adding...
                </>
              ) : (
                "Add Member"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showWaiverSigning} onOpenChange={(open) => { if (!open) { setShowWaiverSigning(false); resetMemberForm(); } }}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh]">
          <DialogHeader>
            <DialogTitle>Sign Waivers</DialogTitle>
            <DialogDescription>
              {orgWaivers && orgWaivers.length > 0 && (
                <>Waiver {currentWaiverIndex + 1} of {orgWaivers.length} — Please read and sign each waiver below.</>
              )}
            </DialogDescription>
          </DialogHeader>
          {orgWaivers && orgWaivers.length > 0 && orgWaivers[currentWaiverIndex] && (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-semibold mb-2">{orgWaivers[currentWaiverIndex].title}</h3>
                <WaiverDocumentViewer waiver={orgWaivers[currentWaiverIndex]} />
              </div>
              <div className="space-y-2">
                <Label>Type your full name to sign *</Label>
                <Input
                  value={waiverSignatures[orgWaivers[currentWaiverIndex].id] || ""}
                  onChange={(e) =>
                    setWaiverSignatures((prev) => ({
                      ...prev,
                      [orgWaivers[currentWaiverIndex].id]: e.target.value,
                    }))
                  }
                  placeholder="Full legal name"
                  data-testid="input-waiver-signature"
                />
              </div>
              <div className="flex items-center gap-2">
                {orgWaivers.map((w, i) => (
                  <div
                    key={w.id}
                    className={`h-2 flex-1 rounded-full ${
                      waiverSignatures[w.id]?.trim()
                        ? "bg-green-500"
                        : i === currentWaiverIndex
                        ? "bg-primary"
                        : "bg-muted"
                    }`}
                  />
                ))}
              </div>
            </div>
          )}
          <DialogFooter className="flex-row justify-between sm:justify-between">
            <Button
              variant="outline"
              onClick={() => setCurrentWaiverIndex((i) => Math.max(0, i - 1))}
              disabled={currentWaiverIndex === 0}
            >
              Previous
            </Button>
            <div className="flex gap-2">
              {orgWaivers && currentWaiverIndex < orgWaivers.length - 1 ? (
                <Button
                  onClick={() => setCurrentWaiverIndex((i) => i + 1)}
                  disabled={!waiverSignatures[orgWaivers[currentWaiverIndex]?.id]?.trim()}
                >
                  Next Waiver
                </Button>
              ) : (
                <Button
                  onClick={handleSignAllWaivers}
                  disabled={
                    signWaiverMutation.isPending ||
                    !orgWaivers?.every((w) => waiverSignatures[w.id]?.trim())
                  }
                  data-testid="button-submit-all-waivers"
                >
                  {signWaiverMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Signing...
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4 mr-2" />
                      Sign All & Finish
                    </>
                  )}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {annotatingWaiver && annotatingWaiver.fileUrl && (
        <WaiverAnnotator
          waiverId={annotatingWaiver.id}
          fileUrl={annotatingWaiver.fileUrl}
          existingFields={annotatingFields}
          open={!!annotatingWaiver}
          onOpenChange={(open) => {
            if (!open) {
              setAnnotatingWaiver(null);
              setAnnotatingFields([]);
            }
          }}
          onSave={saveAnnotationFields}
        />
      )}
    </div>
  );
}
