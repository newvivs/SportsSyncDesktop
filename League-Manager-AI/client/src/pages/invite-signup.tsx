import { useState, useRef } from "react";
import { useParams, useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Separator } from "@/components/ui/separator";
import { Users, Camera, AlertTriangle, CheckCircle, Ruler } from "lucide-react";

interface InviteDetails {
  id: number;
  email: string;
  role: string;
  teamName: string;
  teamSport?: string;
  organizationId?: number;
  inviterName: string;
  expiresAt: string;
}

const inviteSignupSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  username: z.string().min(3, "Username must be at least 3 characters"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  confirmPassword: z.string().min(1, "Please confirm your password"),
  phone: z.string().optional(),
  dateOfBirth: z.string().optional(),
  playerFirstName: z.string().optional(),
  playerLastName: z.string().optional(),
  playerDateOfBirth: z.string().optional(),
  playerHeight: z.string().optional(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
});

type InviteSignupForm = z.infer<typeof inviteSignupSchema>;

function formatRoleName(role: string) {
  switch (role) {
    case "team_manager": return "Team Manager";
    case "assistant_coach": return "Assistant Coach";
    default: return role.charAt(0).toUpperCase() + role.slice(1);
  }
}

export default function InviteSignup() {
  const params = useParams();
  const token = params.token;
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [isUnder18, setIsUnder18] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: invite, isLoading, error } = useQuery<InviteDetails>({
    queryKey: ["/api/invites", token],
    enabled: !!token,
    retry: false,
  });

  const form = useForm<InviteSignupForm>({
    resolver: zodResolver(inviteSignupSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      username: "",
      password: "",
      confirmPassword: "",
      phone: "",
      dateOfBirth: "",
      playerFirstName: "",
      playerLastName: "",
      playerDateOfBirth: "",
      playerHeight: "",
    },
  });

  const registerMutation = useMutation({
    mutationFn: async (data: InviteSignupForm) => {
      const formData = new FormData();
      formData.append("token", token || "");
      formData.append("username", data.username);
      formData.append("password", data.password);
      formData.append("firstName", data.firstName);
      formData.append("lastName", data.lastName);
      if (data.phone) formData.append("phone", data.phone);
      if (data.dateOfBirth) formData.append("dateOfBirth", data.dateOfBirth);
      if (data.playerFirstName) formData.append("playerFirstName", data.playerFirstName);
      if (data.playerLastName) formData.append("playerLastName", data.playerLastName);
      if (data.playerDateOfBirth) formData.append("playerDateOfBirth", data.playerDateOfBirth);
      if (data.playerHeight) formData.append("playerHeight", data.playerHeight);
      if (avatarFile) formData.append("avatar", avatarFile);

      const res = await fetch("/api/auth/register-invite", {
        method: "POST",
        body: formData,
        credentials: "include",
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Registration failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      toast({
        title: "Welcome to the team!",
        description: "Your account has been created and you've been added to the team.",
      });
      setLocation("/dashboard");
    },
    onError: (error: Error) => {
      toast({
        title: "Registration failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        toast({
          title: "File too large",
          description: "Please select an image under 5MB.",
          variant: "destructive",
        });
        return;
      }
      setAvatarFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setAvatarPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleDobChange = (value: string) => {
    if (value) {
      const dob = new Date(value);
      const today = new Date();
      let age = today.getFullYear() - dob.getFullYear();
      const monthDiff = today.getMonth() - dob.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
        age--;
      }
      setIsUnder18(age < 18);
    } else {
      setIsUnder18(false);
    }
  };

  const onSubmit = (data: InviteSignupForm) => {
    registerMutation.mutate(data);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <Card className="w-full max-w-lg">
          <CardContent className="p-8">
            <Skeleton className="h-8 w-48 mb-4" />
            <Skeleton className="h-4 w-full mb-2" />
            <Skeleton className="h-4 w-3/4 mb-6" />
            <Skeleton className="h-10 w-full mb-4" />
            <Skeleton className="h-10 w-full mb-4" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error || !invite) {
    const errorMessage = (error as any)?.message || "This invitation is no longer valid.";
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md">
          <CardContent className="flex flex-col items-center justify-center py-12 px-6">
            <AlertTriangle className="h-16 w-16 text-destructive/50" />
            <h2 className="mt-4 text-xl font-semibold">Invalid Invitation</h2>
            <p className="mt-2 text-center text-muted-foreground">
              {errorMessage}
            </p>
            <Button className="mt-6" onClick={() => setLocation("/login")} data-testid="button-go-to-login">
              Go to Login
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-lg">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="rounded-full bg-primary/10 p-4">
              <Users className="h-8 w-8 text-primary" />
            </div>
          </div>
          <CardTitle className="text-2xl" data-testid="text-invite-title">
            Join {invite.teamName}
          </CardTitle>
          <CardDescription className="space-y-2">
            <p data-testid="text-invite-description">
              {invite.inviterName} has invited you to join as{" "}
              <Badge variant="secondary" className="ml-1">
                {formatRoleName(invite.role)}
              </Badge>
            </p>
            {invite.teamSport && (
              <p className="text-xs">Sport: {invite.teamSport}</p>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="flex flex-col items-center mb-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarChange}
                  data-testid="input-avatar-file"
                />
                <button
                  type="button"
                  className="relative group"
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="button-upload-avatar"
                >
                  <Avatar className="h-20 w-20">
                    {avatarPreview ? (
                      <AvatarImage src={avatarPreview} alt="Profile picture" />
                    ) : null}
                    <AvatarFallback className="bg-muted text-muted-foreground">
                      <Camera className="h-8 w-8" />
                    </AvatarFallback>
                  </Avatar>
                  <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Camera className="h-6 w-6 text-white" />
                  </div>
                </button>
                <p className="text-xs text-muted-foreground mt-2">
                  {avatarFile ? avatarFile.name : "Click to upload profile picture (optional)"}
                </p>
              </div>

              <div className="rounded-md border bg-muted/50 p-3 mb-2">
                <p className="text-sm">
                  <span className="text-muted-foreground">Email: </span>
                  <span className="font-medium" data-testid="text-invite-email">{invite.email}</span>
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="firstName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>First Name</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="John"
                          data-testid="input-invite-first-name"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="lastName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Last Name</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Doe"
                          data-testid="input-invite-last-name"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="username"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Username</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Choose a username"
                        data-testid="input-invite-username"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="dateOfBirth"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Date of Birth</FormLabel>
                    <FormControl>
                      <Input
                        type="date"
                        data-testid="input-invite-dob"
                        {...field}
                        onChange={(e) => {
                          field.onChange(e);
                          handleDobChange(e.target.value);
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {isUnder18 && (
                <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3" data-testid="warning-under-18-invite">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-destructive" />
                    <p className="text-sm text-destructive font-medium">
                      Players under 18 cannot create accounts. A parent or guardian must register and manage the player's profile.
                    </p>
                  </div>
                </div>
              )}

              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Password</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        placeholder="Create a password"
                        data-testid="input-invite-password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="confirmPassword"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Confirm Password</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        placeholder="Confirm your password"
                        data-testid="input-invite-confirm-password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Phone (optional)</FormLabel>
                    <FormControl>
                      <Input
                        type="tel"
                        placeholder="(555) 123-4567"
                        data-testid="input-invite-phone"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Separator className="my-2" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">Player Information (optional)</h3>
                <p className="text-xs text-muted-foreground">
                  Provide details about the player being added to the team.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="playerFirstName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Player First Name</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Player's first name"
                          data-testid="input-player-first-name"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="playerLastName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Player Last Name</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Player's last name"
                          data-testid="input-player-last-name"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="playerDateOfBirth"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Player Date of Birth</FormLabel>
                      <FormControl>
                        <Input
                          type="date"
                          data-testid="input-player-dob"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="playerHeight"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Player Height</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={"e.g. 5'8\" or 173cm"}
                          data-testid="input-player-height"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={registerMutation.isPending || isUnder18}
                data-testid="button-join-team"
              >
                {registerMutation.isPending ? "Creating Account..." : "Create Account & Join Team"}
              </Button>

              <p className="text-center text-sm text-muted-foreground">
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => setLocation("/login")}
                  className="text-primary underline-offset-4 hover:underline"
                  data-testid="link-login-from-invite"
                >
                  Sign in
                </button>
              </p>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
