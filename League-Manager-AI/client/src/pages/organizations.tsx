import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useHasAnyAdminRole } from "@/hooks/use-permissions";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Building2, Plus, Users, Settings, Trash2, DollarSign } from "lucide-react";
import { Link } from "wouter";
import type { Organization, Team, FeeOption } from "@shared/schema";
import { ORG_TYPES } from "@shared/schema";
import { UpgradePlanDialog } from "@/components/upgrade-plan-dialog";

const createOrgSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  description: z.string().optional(),
  orgType: z.string().optional(),
});

type CreateOrgForm = z.infer<typeof createOrgSchema>;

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

export default function Organizations() {
  const { hasAdminRole } = useHasAnyAdminRole();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createdOrgId, setCreatedOrgId] = useState<number | null>(null);
  const [upgradeDialog, setUpgradeDialog] = useState<{ open: boolean; tier: string; currentCount: number; limit: number }>({ open: false, tier: "starter", currentCount: 0, limit: 1 });
  const { toast } = useToast();

  const { data: organizations, isLoading } = useQuery<Organization[]>({
    queryKey: ["/api/organizations"],
  });

  const { data: teams } = useQuery<Team[]>({
    queryKey: ["/api/teams"],
  });

  const { data: feeOptionsList } = useQuery<FeeOption[]>({
    queryKey: ["/api/organizations", createdOrgId, "fees"],
    enabled: !!createdOrgId,
  });

  const form = useForm<CreateOrgForm>({
    resolver: zodResolver(createOrgSchema),
    defaultValues: {
      name: "",
      description: "",
      orgType: "",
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

  const createMutation = useMutation({
    mutationFn: async (data: CreateOrgForm) => {
      const res = await fetch("/api/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(data),
      });
      const body = await res.json();
      if (!res.ok) {
        const err: any = new Error(body.message || "Failed to create organization");
        err.data = body;
        throw err;
      }
      return body;
    },
    onSuccess: (org: Organization) => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations"] });
      setCreatedOrgId(org.id);
      toast({
        title: "Organization created",
        description: "Now add fee options for your organization.",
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
          description: "Failed to create organization. Please try again.",
          variant: "destructive",
        });
      }
    },
  });

  const addFeeMutation = useMutation({
    mutationFn: async (data: FeeForm) => {
      return apiRequest("POST", `/api/organizations/${createdOrgId}/fees`, {
        amount: parseFloat(data.amount),
        frequency: data.frequency,
        attendance: data.attendance,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", createdOrgId, "fees"] });
      toast({ title: "Fee option added" });
      feeForm.reset();
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to add fee option.", variant: "destructive" });
    },
  });

  const deleteFeeMutation = useMutation({
    mutationFn: async (feeId: number) => {
      return apiRequest("DELETE", `/api/organizations/${createdOrgId}/fees/${feeId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/organizations", createdOrgId, "fees"] });
      toast({ title: "Fee option removed" });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to remove fee option.", variant: "destructive" });
    },
  });

  const onSubmit = (data: CreateOrgForm) => {
    createMutation.mutate(data);
  };

  const handleDialogClose = (open: boolean) => {
    if (!open) {
      setCreatedOrgId(null);
      form.reset();
      feeForm.reset();
    }
    setIsCreateOpen(open);
  };

  const watchedAmount = feeForm.watch("amount");
  const watchedFrequency = feeForm.watch("frequency");

  const getTeamCount = (orgId: number) => {
    return teams?.filter((t) => t.organizationId === orgId).length || 0;
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-6 p-3 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold" data-testid="text-page-title">Organizations</h1>
          <p className="text-muted-foreground">
            Manage your sports organizations and their teams.
          </p>
        </div>
        {hasAdminRole && (
        <Dialog open={isCreateOpen} onOpenChange={handleDialogClose}>
          <DialogTrigger asChild>
            <Button data-testid="button-create-organization">
              <Plus className="mr-2 h-4 w-4" />
              New Organization
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{createdOrgId ? "Add Fee Options" : "Create Organization"}</DialogTitle>
              <DialogDescription>
                {createdOrgId
                  ? "Add fee options for your organization, then close when done."
                  : "Fill in the details to create a new organization."}
              </DialogDescription>
            </DialogHeader>

            {!createdOrgId ? (
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Organization Name</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="e.g., City Youth Sports League"
                            data-testid="input-org-name"
                            {...field}
                          />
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
                            placeholder="Brief description of your organization..."
                            className="resize-none"
                            data-testid="input-org-description"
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
                            <SelectTrigger data-testid="select-create-org-type">
                              <SelectValue placeholder="Select a type" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {ORG_TYPES.map((type) => (
                              <SelectItem key={type} value={type}>
                                {type}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="flex justify-end gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleDialogClose(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      disabled={createMutation.isPending}
                      data-testid="button-submit-organization"
                    >
                      {createMutation.isPending ? "Creating..." : "Create Organization"}
                    </Button>
                  </div>
                </form>
              </Form>
            ) : (
              <div className="space-y-4">
                <Card>
                  <CardContent className="p-0">
                    <div className="hidden sm:grid grid-cols-[1fr_1fr_1fr_1fr_auto] gap-3 p-3 border-b bg-muted/50">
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
                            className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto] gap-2 sm:gap-3 items-center p-3 border-b last:border-b-0"
                            data-testid={`create-fee-row-${fee.id}`}
                          >
                            <p className="font-medium" data-testid={`create-fee-amount-${fee.id}`}>
                              {formatAmount(fee.amount)}
                            </p>
                            <p className="capitalize" data-testid={`create-fee-frequency-${fee.id}`}>
                              {fee.frequency}
                            </p>
                            <p data-testid={`create-fee-attendance-${fee.id}`}>
                              {fee.attendance === 0 ? "Unlimited" : `${fee.attendance}/${fee.frequency === "weekly" ? "wk" : fee.frequency === "monthly" ? "mo" : "yr"}`}
                            </p>
                            <p className="font-semibold" data-testid={`create-fee-total-${fee.id}`}>
                              {calculateTotal(fee.amount, fee.frequency)}
                            </p>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => deleteFeeMutation.mutate(fee.id)}
                              disabled={deleteFeeMutation.isPending}
                              data-testid={`button-create-delete-fee-${fee.id}`}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}

                    {(!feeOptionsList || feeOptionsList.length === 0) && (
                      <div className="flex flex-col items-center justify-center py-6">
                        <DollarSign className="h-8 w-8 text-muted-foreground mb-2" />
                        <p className="text-sm text-muted-foreground">No fee options added yet</p>
                      </div>
                    )}

                    <Form {...feeForm}>
                      <form
                        onSubmit={feeForm.handleSubmit((data) => addFeeMutation.mutate(data))}
                        className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto] gap-2 sm:gap-3 items-start p-3 bg-muted/30"
                        data-testid="form-create-add-fee"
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
                                  data-testid="input-create-fee-amount"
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
                                  <SelectTrigger data-testid="select-create-fee-frequency">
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
                                  data-testid="input-create-fee-attendance"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <div className="flex items-center min-h-9">
                          <p className="font-semibold text-sm" data-testid="text-create-calculated-total">
                            {watchedAmount && watchedFrequency
                              ? calculateTotal(watchedAmount, watchedFrequency)
                              : "--"}
                          </p>
                        </div>
                        <Button
                          type="submit"
                          size="icon"
                          disabled={addFeeMutation.isPending}
                          data-testid="button-create-add-fee"
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      </form>
                    </Form>
                  </CardContent>
                </Card>

                <div className="flex justify-end">
                  <Button
                    onClick={() => handleDialogClose(false)}
                    data-testid="button-done-fees"
                  >
                    Done
                  </Button>
                </div>
              </div>
            )}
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
      ) : organizations && organizations.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {organizations.map((org) => (
            <Card key={org.id} className="hover-elevate" data-testid={`org-card-${org.id}`}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    {org.logoUrl ? (
                      <img src={org.logoUrl} alt={`${org.name} logo`} className="h-12 w-12 rounded-lg object-cover shrink-0 border" />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
                        <Building2 className="h-6 w-6 text-primary" />
                      </div>
                    )}
                    <div>
                      <CardTitle className="text-lg">{org.name}</CardTitle>
                      <CardDescription className="line-clamp-1">
                        {org.description || "No description"}
                      </CardDescription>
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-center gap-2 mb-4">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">
                      {getTeamCount(org.id)} Teams
                    </span>
                  </div>
                  {org.orgType && (
                    <Badge variant="outline" className="text-xs" data-testid={`badge-type-${org.id}`}>
                      {org.orgType}
                    </Badge>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" className="flex-1" asChild>
                    <Link href={`/organizations/${org.id}`} data-testid={`link-view-org-${org.id}`}>
                      View Details
                    </Link>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/organizations/${org.id}`}>
                      <Settings className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Building2 className="h-16 w-16 text-muted-foreground/50" />
            <h3 className="mt-4 text-lg font-semibold">No Organizations Yet</h3>
            <p className="mt-1 text-center text-muted-foreground max-w-sm">
              Create your first organization to start managing teams, players, and events.
            </p>
            {hasAdminRole && (
              <Button className="mt-6" onClick={() => setIsCreateOpen(true)}>
                <Plus className="mr-2 h-4 w-4" />
                Create Your First Organization
              </Button>
            )}
          </CardContent>
        </Card>
      )}
      <UpgradePlanDialog
        open={upgradeDialog.open}
        onOpenChange={(open) => setUpgradeDialog(prev => ({ ...prev, open }))}
        currentTier={upgradeDialog.tier}
        resourceType="organization"
        currentCount={upgradeDialog.currentCount}
        limit={upgradeDialog.limit}
      />
    </div>
  );
}
