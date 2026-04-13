import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  User,
  Lock,
  CreditCard,
  Check,
  Zap,
  Trophy,
  Building2,
  ArrowRight,
  Loader2,
  Crown,
} from "lucide-react";

export default function Account() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [profileLoading, setProfileLoading] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [planLoading, setPlanLoading] = useState(false);

  const [firstName, setFirstName] = useState(user?.firstName || "");
  const [lastName, setLastName] = useState(user?.lastName || "");
  const [email, setEmail] = useState(user?.email || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [username, setUsername] = useState(user?.username || "");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const currentTier = user?.subscriptionTier || "starter";

  const handleProfileSave = async () => {
    setProfileLoading(true);
    try {
      const res = await apiRequest("PATCH", "/api/user/me", {
        firstName,
        lastName,
        email,
        phone,
        username,
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update profile");
      }
      await queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      toast({ title: "Profile updated", description: "Your profile has been saved." });
    } catch (error: any) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } finally {
      setProfileLoading(false);
    }
  };

  const handlePasswordChange = async () => {
    if (newPassword !== confirmPassword) {
      toast({ title: "Error", description: "New passwords do not match.", variant: "destructive" });
      return;
    }
    if (newPassword.length < 6) {
      toast({ title: "Error", description: "Password must be at least 6 characters.", variant: "destructive" });
      return;
    }
    setPasswordLoading(true);
    try {
      const res = await apiRequest("PATCH", "/api/user/me", {
        currentPassword,
        newPassword,
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to change password");
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast({ title: "Password changed", description: "Your password has been updated." });
    } catch (error: any) {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleUpgrade = async (tier: string) => {
    setPlanLoading(true);
    try {
      const res = await apiRequest("POST", "/api/subscription/select-plan", { tier });
      const data = await res.json();

      if (data.contactSales) {
        toast({
          title: "Enterprise Plan",
          description: "Please contact our sales team at sales@sportsync.com for custom pricing.",
        });
        setPlanLoading(false);
        return;
      }

      if (data.checkoutUrl) {
        const stripeWindow = window.open(data.checkoutUrl, "_blank");
        if (!stripeWindow) {
          window.location.href = data.checkoutUrl;
        }
        setPlanLoading(false);
        return;
      }

      if (data.success) {
        await queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
        toast({
          title: "Plan updated!",
          description: `You're now on the ${tier.charAt(0).toUpperCase() + tier.slice(1)} plan.`,
        });
      }
    } catch (error: any) {
      toast({ title: "Error", description: "Failed to update plan.", variant: "destructive" });
    } finally {
      setPlanLoading(false);
    }
  };

  const plans = [
    {
      id: "starter",
      name: "Starter",
      price: "Free",
      period: "",
      description: "Up to 1 organization, 2 teams",
      icon: Trophy,
    },
    {
      id: "pro",
      name: "Pro",
      price: "$29",
      period: "/month",
      description: "Unlimited teams & organizations",
      icon: Zap,
    },
    {
      id: "enterprise",
      name: "Enterprise",
      price: "Custom",
      period: "",
      description: "Custom integrations & dedicated support",
      icon: Building2,
    },
  ];

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Account Settings</h1>
        <p className="text-muted-foreground">Manage your profile, password, and subscription plan.</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <User className="h-5 w-5 text-primary" />
            <CardTitle>Profile Information</CardTitle>
          </div>
          <CardDescription>Update your personal details and contact information.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="firstName">First Name</Label>
              <Input id="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Last Name</Label>
              <Input id="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Phone</Label>
              <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="username">Username</Label>
            <Input id="username" value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className="flex justify-end">
            <Button onClick={handleProfileSave} disabled={profileLoading}>
              {profileLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Save Changes
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-primary" />
            <CardTitle>Change Password</CardTitle>
          </div>
          <CardDescription>Update your password to keep your account secure.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="currentPassword">Current Password</Label>
            <Input id="currentPassword" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="newPassword">New Password</Label>
              <Input id="newPassword" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm New Password</Label>
              <Input id="confirmPassword" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end">
            <Button onClick={handlePasswordChange} disabled={passwordLoading || !currentPassword || !newPassword}>
              {passwordLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Update Password
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-primary" />
            <CardTitle>Subscription Plan</CardTitle>
          </div>
          <CardDescription>
            You are currently on the{" "}
            <Badge variant="secondary" className="mx-1">
              {currentTier.charAt(0).toUpperCase() + currentTier.slice(1)}
            </Badge>{" "}
            plan.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {plans.map((plan) => {
              const Icon = plan.icon;
              const isCurrent = currentTier === plan.id;
              const isUpgrade =
                (currentTier === "starter" && (plan.id === "pro" || plan.id === "enterprise")) ||
                (currentTier === "pro" && plan.id === "enterprise");

              return (
                <div
                  key={plan.id}
                  className={`relative rounded-lg border p-4 transition-all ${
                    isCurrent
                      ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                      : "border-border hover:border-primary/50"
                  }`}
                >
                  {isCurrent && (
                    <Badge className="absolute -top-2 right-3 bg-primary text-primary-foreground text-xs">
                      Current
                    </Badge>
                  )}
                  <div className="flex items-center gap-2 mb-2">
                    <Icon className="h-5 w-5 text-primary" />
                    <span className="font-semibold">{plan.name}</span>
                  </div>
                  <div className="mb-2">
                    <span className="text-2xl font-bold">{plan.price}</span>
                    {plan.period && <span className="text-muted-foreground text-sm">{plan.period}</span>}
                  </div>
                  <p className="text-sm text-muted-foreground mb-3">{plan.description}</p>
                  {isUpgrade && (
                    <Button
                      size="sm"
                      className="w-full"
                      onClick={() => handleUpgrade(plan.id)}
                      disabled={planLoading}
                    >
                      {planLoading ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : (
                        <Crown className="h-4 w-4 mr-2" />
                      )}
                      {plan.id === "enterprise" ? "Contact Sales" : "Upgrade"}
                    </Button>
                  )}
                  {isCurrent && (
                    <div className="flex items-center gap-1 text-sm text-primary">
                      <Check className="h-4 w-4" />
                      <span>Active</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
