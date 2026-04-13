import { useState } from "react";
import { useLocation } from "wouter";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Check, Zap, ArrowRight, Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface UpgradePlanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentTier: string;
  resourceType: "organization" | "team";
  currentCount: number;
  limit: number;
}

export function UpgradePlanDialog({
  open,
  onOpenChange,
  currentTier,
  resourceType,
  currentCount,
  limit,
}: UpgradePlanDialogProps) {
  const [loading, setLoading] = useState(false);
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const handleUpgrade = async () => {
    setLoading(true);
    try {
      const res = await apiRequest("POST", "/api/subscription/select-plan", { tier: "pro" });
      const data = await res.json();
      if (data.checkoutUrl) {
        const stripeWindow = window.open(data.checkoutUrl, '_blank');
        if (!stripeWindow) {
          window.location.href = data.checkoutUrl;
        }
        setLoading(false);
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to start upgrade. Please try again.",
        variant: "destructive",
      });
      setLoading(false);
    }
  };

  const proFeatures = [
    "Unlimited teams",
    "Unlimited organizations",
    "AI Assistant",
    "Advanced scheduling",
    "Tournament management",
    "Priority support",
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-primary" />
            Upgrade Your Plan
          </DialogTitle>
          <DialogDescription>
            You've reached the limit of your {currentTier} plan ({currentCount}/{limit} {resourceType === "organization" ? "organizations" : "teams"}).
            Upgrade to Pro to unlock unlimited access.
          </DialogDescription>
        </DialogHeader>

        <div className="border rounded-lg p-4 mt-2">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-semibold text-lg">Pro Plan</h3>
              <p className="text-sm text-muted-foreground">For growing organizations</p>
            </div>
            <div className="text-right">
              <span className="text-2xl font-bold">$29</span>
              <span className="text-muted-foreground">/month</span>
            </div>
          </div>
          <ul className="space-y-2 mb-4">
            {proFeatures.map((feature) => (
              <li key={feature} className="flex items-center gap-2 text-sm">
                <Check className="h-4 w-4 text-primary shrink-0" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
          <Button
            className="w-full"
            size="lg"
            disabled={loading}
            onClick={handleUpgrade}
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                Upgrade to Pro
                <ArrowRight className="h-4 w-4 ml-2" />
              </>
            )}
          </Button>
        </div>

        <p className="text-xs text-muted-foreground text-center mt-1">
          14-day money-back guarantee. Cancel anytime.
        </p>
      </DialogContent>
    </Dialog>
  );
}
