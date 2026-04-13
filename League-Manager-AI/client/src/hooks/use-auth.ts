import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest, getQueryFn } from "@/lib/queryClient";
import type { User, OrgRole, TeamRole } from "@shared/schema";
import { useLocation } from "wouter";

interface AuthUser extends Omit<User, "password"> {
  orgRoles: { orgId: number; orgName: string; role: OrgRole | undefined }[];
  teamRoles: { teamId: number; teamName: string; role: TeamRole | undefined }[];
}

export function useAuth() {
  const [, setLocation] = useLocation();

  const { data: user, isLoading, error } = useQuery<AuthUser | null>({
    queryKey: ["/api/auth/me"],
    queryFn: getQueryFn({ on401: "returnNull" }),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const loginMutation = useMutation({
    mutationFn: async (data: { username: string; password: string }) => {
      const res = await apiRequest("POST", "/api/auth/login", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
    },
  });

  const registerMutation = useMutation({
    mutationFn: async (data: { 
      username: string; 
      password: string; 
      email: string; 
      firstName: string; 
      lastName: string; 
      phone?: string;
      dateOfBirth?: string;
    }) => {
      const res = await apiRequest("POST", "/api/auth/register", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
    },
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/auth/logout");
    },
    onSuccess: () => {
      queryClient.clear();
      setLocation("/");
    },
  });

  const primaryRole = (): string => {
    if (!user) return "";
    if (user.isSuperAdmin) return "Super Admin";
    if (user.orgRoles.length > 0) {
      const adminRole = user.orgRoles.find(r => r.role === "admin");
      if (adminRole) return "Admin";
      const headCoach = user.orgRoles.find(r => r.role === "head_coach");
      if (headCoach) return "Head Coach";
    }
    if (user.teamRoles.length > 0) {
      const roles = user.teamRoles.map(r => r.role).filter(Boolean);
      if (roles.includes("coach")) return "Coach";
      if (roles.includes("assistant_coach")) return "Asst. Coach";
      if (roles.includes("team_manager")) return "Team Manager";
      if (roles.includes("parent")) return "Parent";
      if (roles.includes("player")) return "Player";
    }
    return "Member";
  };

  return {
    user,
    isLoading,
    isAuthenticated: !!user,
    primaryRole: primaryRole(),
    login: loginMutation,
    register: registerMutation,
    logout: logoutMutation,
  };
}
