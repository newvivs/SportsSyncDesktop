import { useEffect } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  Trophy,
  Users,
  Calendar,
  MessageSquare,
  Bot,
  Shield,
  BarChart3,
  Globe,
  CheckCircle2,
  ArrowRight,
  Zap,
  Clock,
  DollarSign,
} from "lucide-react";
import heroImage from "@/assets/images/hero-sports.png";

const features = [
  {
    icon: Users,
    title: "Team & Roster Management",
    description:
      "Organize players, coaches, parents, and staff with role-based access. Manage multiple teams across different sports and age groups from one place.",
  },
  {
    icon: Calendar,
    title: "Smart Scheduling",
    description:
      "Schedule practices, games, and tournaments with an interactive calendar. Automatic conflict detection and RSVP tracking keep everyone on the same page.",
  },
  {
    icon: MessageSquare,
    title: "Team Communication",
    description:
      "Built-in messaging keeps coaches, players, and parents connected. Send updates, share game plans, and coordinate logistics instantly.",
  },
  {
    icon: Bot,
    title: "AI-Powered Assistant",
    description:
      "Get intelligent guidance for scheduling, strategy, and organization management. Our AI assistant understands sports and helps you make better decisions.",
  },
  {
    icon: Shield,
    title: "Role-Based Access Control",
    description:
      "Granular permissions for admins, coaches, players, and parents. Each role sees exactly what they need with organization and team-level security.",
  },
  {
    icon: BarChart3,
    title: "Tournament & Score Tracking",
    description:
      "Create and manage tournaments, track game scores, and monitor standings. Keep a complete record of your organization's competitive history.",
  },
];

const benefits = [
  {
    icon: Clock,
    title: "Save 10+ Hours Per Week",
    description:
      "Automate scheduling, communication, and administrative tasks that currently eat into your coaching time.",
  },
  {
    icon: DollarSign,
    title: "Reduce Costs by 60%",
    description:
      "Replace expensive, fragmented tools with one unified platform. No more paying for separate scheduling, messaging, and management apps.",
  },
  {
    icon: Zap,
    title: "AI Does the Heavy Lifting",
    description:
      "Our AI assistant handles the complexity of multi-team scheduling, generates reports, and provides data-driven recommendations.",
  },
];

const sports = [
  "Soccer",
  "Basketball",
  "Baseball",
  "Football",
  "Swimming",
  "Tennis",
  "Volleyball",
  "Hockey",
  "Track & Field",
  "Lacrosse",
  "Softball",
  "Rugby",
];

const pricingTiers = [
  {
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
    cta: "Get Started Free",
    highlighted: false,
  },
  {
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
    cta: "Start Free Trial",
    highlighted: true,
  },
  {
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
    cta: "Contact Sales",
    highlighted: false,
  },
];

export default function Home() {
  useEffect(() => {
    document.title = "SportSync - Sports Team Management Platform";
    const setMeta = (name: string, content: string) => {
      let el = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement("meta");
        el.name = name;
        document.head.appendChild(el);
      }
      el.content = content;
    };
    const setOg = (property: string, content: string) => {
      let el = document.querySelector(`meta[property="${property}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute("property", property);
        document.head.appendChild(el);
      }
      el.content = content;
    };
    setMeta("description", "SportSync is the all-in-one sports management platform for teams, leagues, and clubs. Streamline scheduling, communication, and administration with AI-powered tools built for every sport.");
    setOg("og:title", "SportSync - Sports Team Management Platform");
    setOg("og:description", "Manage your sports organization smarter with AI-powered scheduling, team communication, and role-based access control.");
    setOg("og:type", "website");
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <nav className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 py-3">
          <Link href="/" className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary">
              <Trophy className="h-5 w-5 text-primary-foreground" />
            </div>
            <span className="text-xl font-bold hidden sm:inline" data-testid="text-brand">SportSync</span>
          </Link>
          <div className="hidden md:flex items-center gap-6">
            <a href="#features" className="text-sm text-muted-foreground hover:text-foreground transition-colors" data-testid="nav-features">Features</a>
            <a href="#benefits" className="text-sm text-muted-foreground hover:text-foreground transition-colors" data-testid="nav-benefits">Benefits</a>
            <a href="#pricing" className="text-sm text-muted-foreground hover:text-foreground transition-colors" data-testid="nav-pricing">Pricing</a>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <Link href="/login">
              <Button variant="outline" size="sm" data-testid="button-sign-in">
                Sign In
              </Button>
            </Link>
            <Link href="/register" className="hidden sm:inline-flex">
              <Button size="sm" data-testid="button-get-started-nav">
                Get Started
              </Button>
            </Link>
          </div>
        </div>
      </nav>

      <section className="relative overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={heroImage}
            alt="Sports complex"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/60 to-black/80" />
        </div>
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 py-16 sm:py-24 md:py-36">
          <div className="max-w-3xl">
            <Badge variant="outline" className="mb-6 border-white/30 text-white bg-white/10 backdrop-blur-sm">
              Trusted by 500+ sports organizations
            </Badge>
            <h1 className="text-3xl sm:text-4xl md:text-6xl font-bold text-white leading-tight mb-6">
              Manage Your Sports Organization{" "}
              <span className="text-primary">Smarter</span>
            </h1>
            <p className="text-lg md:text-xl text-white/80 mb-8 max-w-2xl">
              The all-in-one platform for teams, leagues, and clubs. Streamline
              scheduling, communication, and administration with AI-powered
              tools built for every sport.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/register">
                <Button size="lg" data-testid="button-get-started-hero">
                  Get Started Free
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </Link>
              <a href="#features">
                <Button
                  variant="outline"
                  size="lg"
                  className="border-white/30 text-white bg-white/10 backdrop-blur-sm"
                  data-testid="button-learn-more"
                >
                  Learn More
                </Button>
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="py-12 border-b bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <p className="text-center text-sm text-muted-foreground mb-6">
            Built for every sport
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {sports.map((sport) => (
              <Badge
                key={sport}
                variant="secondary"
                className="text-sm"
                data-testid={`badge-sport-${sport.toLowerCase().replace(/\s+/g, "-")}`}
              >
                {sport}
              </Badge>
            ))}
          </div>
        </div>
      </section>

      <section id="features" className="py-12 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center mb-16">
            <Badge variant="outline" className="mb-4">Features</Badge>
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Everything You Need to Run Your Organization
            </h2>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              From roster management to AI-powered scheduling, SportSync gives
              you the tools to focus on what matters most: your athletes.
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <Card key={feature.title} className="hover-elevate">
                <CardContent className="p-6">
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-md bg-primary/10">
                    <feature.icon className="h-6 w-6 text-primary" />
                  </div>
                  <h3 className="text-lg font-semibold mb-2">{feature.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {feature.description}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section id="benefits" className="py-12 sm:py-20 bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center mb-16">
            <Badge variant="outline" className="mb-4">Why SportSync</Badge>
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              The AI Advantage for Sports Management
            </h2>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              Stop juggling spreadsheets, group chats, and separate apps.
              SportSync brings everything together and lets AI handle the
              complexity.
            </p>
          </div>
          <div className="grid gap-8 md:grid-cols-3">
            {benefits.map((benefit) => (
              <div key={benefit.title} className="text-center">
                <div className="mb-4 mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                  <benefit.icon className="h-8 w-8 text-primary" />
                </div>
                <h3 className="text-xl font-semibold mb-2">{benefit.title}</h3>
                <p className="text-muted-foreground">{benefit.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-12 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid gap-8 md:grid-cols-2 items-center">
            <div>
              <Badge variant="outline" className="mb-4">AI-Powered</Badge>
              <h2 className="text-3xl md:text-4xl font-bold mb-6">
                Your Personal Sports Management Assistant
              </h2>
              <p className="text-lg text-muted-foreground mb-8">
                Ask questions, get scheduling recommendations, and receive
                strategic guidance powered by GPT-5.1. Our AI understands the
                unique challenges of managing sports organizations.
              </p>
              <ul className="space-y-4">
                {[
                  "Intelligent practice and game scheduling",
                  "Tournament bracket optimization",
                  "Player development recommendations",
                  "Automated administrative workflows",
                  "Natural language queries about your data",
                ].map((item) => (
                  <li key={item} className="flex items-center gap-3">
                    <CheckCircle2 className="h-5 w-5 text-primary flex-shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <Card className="overflow-visible">
              <CardContent className="p-6">
                <div className="rounded-md bg-muted p-4 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary/10">
                      <Users className="h-4 w-4 text-primary" />
                    </div>
                    <div className="rounded-md bg-background p-3">
                      <p className="text-sm">
                        Schedule practices for 3 teams this week avoiding conflicts with the gym renovation.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary">
                      <Bot className="h-4 w-4 text-primary-foreground" />
                    </div>
                    <div className="rounded-md bg-primary/10 p-3">
                      <p className="text-sm">
                        I've created an optimized schedule: Thunder Hawks on Mon/Wed at Field 3,
                        Lightning Bolts on Tue/Thu at the outdoor courts, and River Sharks
                        on Wed/Fri at the pool. No conflicts with the gym renovation.
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      <section id="pricing" className="py-12 sm:py-20 bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center mb-16">
            <Badge variant="outline" className="mb-4">Pricing</Badge>
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Plans That Grow With Your Organization
            </h2>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              Start free and upgrade as your organization grows. No hidden fees, no
              long-term contracts.
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-3 max-w-5xl mx-auto">
            {pricingTiers.map((tier) => (
              <Card
                key={tier.name}
                className={
                  tier.highlighted
                    ? "border-primary relative"
                    : ""
                }
              >
                {tier.highlighted && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <Badge>Most Popular</Badge>
                  </div>
                )}
                <CardContent className="p-6">
                  <h3 className="text-xl font-semibold mb-1">{tier.name}</h3>
                  <p className="text-sm text-muted-foreground mb-4">
                    {tier.description}
                  </p>
                  <div className="mb-6">
                    <span className="text-4xl font-bold">{tier.price}</span>
                    {tier.period && (
                      <span className="text-muted-foreground">{tier.period}</span>
                    )}
                  </div>
                  <ul className="space-y-3 mb-6">
                    {tier.features.map((feature) => (
                      <li key={feature} className="flex items-center gap-2 text-sm">
                        <CheckCircle2 className="h-4 w-4 text-primary flex-shrink-0" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <Link href="/register">
                    <Button
                      className="w-full"
                      variant={tier.highlighted ? "default" : "outline"}
                      data-testid={`button-pricing-${tier.name.toLowerCase()}`}
                    >
                      {tier.cta}
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="py-12 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="relative overflow-hidden rounded-md bg-primary p-6 sm:p-12 md:p-16 text-center">
            <div className="relative z-10">
              <Globe className="h-12 w-12 text-primary-foreground mx-auto mb-6" />
              <h2 className="text-3xl md:text-4xl font-bold text-primary-foreground mb-4">
                Ready to Transform Your Organization?
              </h2>
              <p className="text-lg text-primary-foreground/80 max-w-2xl mx-auto mb-8">
                Join hundreds of sports organizations already using SportSync to save
                time, reduce costs, and focus on what they love: the game.
              </p>
              <Link href="/register">
                <Button
                  size="lg"
                  variant="secondary"
                  data-testid="button-get-started-cta"
                >
                  Get Started Free Today
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary">
                <Trophy className="h-4 w-4 text-primary-foreground" />
              </div>
              <span className="font-semibold">SportSync</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Built for sports organizations of all sizes.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
