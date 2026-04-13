import { useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Trophy, Check, Zap, Building2, ArrowRight, Loader2 } from "lucide-react";

const plans = [
  {
    id: "starter",
    name: "Starter",
    price: "Free",
    period: "",
    description: "Perfect for small clubs getting started",
    features: [
      "Up to 2 teams",
      "Basic scheduling",
      "Team messaging",
      "RSVP tracking",
    ],
    icon: Trophy,
    highlighted: false,
  },
  {
    id: "pro",
    name: "Pro",
    price: "$29",
    period: "/month",
    description: "For growing organizations with multiple teams",
    features: [
      "Unlimited teams",
      "AI Assistant",
      "Advanced scheduling",
      "Tournament management",
      "Role-based access control",
      "Priority support",
    ],
    icon: Zap,
    highlighted: true,
  },
  {
    id: "enterprise",
    name: "Enterprise",
    price: "Custom",
    period: "",
    description: "For leagues and large organizations",
    features: [
      "Everything in Pro",
      "Custom integrations",
      "Dedicated account manager",
      "Advanced analytics",
      "SSO authentication",
      "SLA guarantee",
    ],
    icon: Building2,
    highlighted: false,
  },
];

export default function SelectPlan() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [loading, setLoading] = useState<string | null>(null);

  const handleSelectPlan = async (tierId: string) => {
    setLoading(tierId);
    try {
      const res = await apiRequest("POST", "/api/subscription/select-plan", { tier: tierId });
      const data = await res.json();

      if (data.contactSales) {
        toast({
          title: "Enterprise Plan",
          description: "Please contact our sales team at sales@sportsync.com for custom pricing.",
        });
        setLoading(null);
        return;
      }

      if (data.checkoutUrl) {
        const stripeWindow = window.open(data.checkoutUrl, '_blank');
        if (!stripeWindow) {
          window.location.href = data.checkoutUrl;
        }
        setLoading(null);
        return;
      }

      if (data.success) {
        await queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
        toast({
          title: "Plan selected!",
          description: `You're now on the ${tierId.charAt(0).toUpperCase() + tierId.slice(1)} plan.`,
        });
        setLocation("/dashboard");
      }
    } catch (error: any) {
      toast({
        title: "Error",
        description: "Failed to select plan. Please try again.",
        variant: "destructive",
      });
      setLoading(null);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/30 flex flex-col items-center justify-center p-4">
      <div className="text-center mb-8">
        <div className="flex items-center justify-center gap-2 mb-4">
          <Trophy className="h-8 w-8 text-primary" />
          <span className="text-2xl font-bold">SportSync</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight mb-2">Choose Your Plan</h1>
        <p className="text-muted-foreground text-lg">
          Welcome{user?.firstName ? `, ${user.firstName}` : ""}! Select a plan to get started.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-3 max-w-5xl w-full">
        {plans.map((plan) => {
          const Icon = plan.icon;
          const isLoading = loading === plan.id;

          return (
            <Card
              key={plan.id}
              className={`relative flex flex-col transition-all hover:shadow-lg ${
                plan.highlighted
                  ? "border-primary shadow-md ring-2 ring-primary/20"
                  : "border-border"
              }`}
            >
              {plan.highlighted && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <Badge className="bg-primary text-primary-foreground px-3 py-1">
                    Most Popular
                  </Badge>
                </div>
              )}
              <CardHeader className="text-center pb-2">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                  <Icon className="h-6 w-6 text-primary" />
                </div>
                <CardTitle className="text-xl">{plan.name}</CardTitle>
                <CardDescription>{plan.description}</CardDescription>
                <div className="mt-4">
                  <span className="text-4xl font-bold">{plan.price}</span>
                  {plan.period && (
                    <span className="text-muted-foreground">{plan.period}</span>
                  )}
                </div>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col">
                <ul className="space-y-3 mb-6 flex-1">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2">
                      <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                      <span className="text-sm">{feature}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  className="w-full"
                  variant={plan.highlighted ? "default" : "outline"}
                  size="lg"
                  disabled={loading !== null}
                  onClick={() => handleSelectPlan(plan.id)}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      {plan.id === "starter" ? "Get Started Free" : plan.id === "pro" ? "Subscribe Now" : "Contact Sales"}
                      <ArrowRight className="h-4 w-4 ml-2" />
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <p className="text-sm text-muted-foreground mt-8 text-center max-w-md">
        You can change your plan anytime from your account settings. All paid plans include a 14-day money-back guarantee.
      </p>
    </div>
  );
}
