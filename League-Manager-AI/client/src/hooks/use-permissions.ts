import { useQuery } from "@tanstack/react-query";
import type { OrgRole, TeamRole } from "@shared/schema";

interface UserPermissions {
  userId: string;
  isSuperAdmin: boolean;
  organizations: { [key: number]: { role: OrgRole | undefined; canWrite: boolean } };
  teams: { [key: number]: { role: TeamRole | undefined; canWrite: boolean } };
}

export function usePermissions() {
  return useQuery<UserPermissions>({
    queryKey: ["/api/user/permissions"],
  });
}

export function useIsSuperAdmin() {
  const { data: permissions, isLoading } = usePermissions();
  return { isSuperAdmin: permissions?.isSuperAdmin ?? false, isLoading };
}

export function useCanWriteOrg(orgId: number | undefined) {
  const { data: permissions, isLoading } = usePermissions();
  if (!orgId || isLoading || !permissions) return { canWrite: false, isLoading };
  return { 
    canWrite: permissions.isSuperAdmin || (permissions.organizations[orgId]?.canWrite ?? false), 
    role: permissions.organizations[orgId]?.role,
    isLoading 
  };
}

export function useCanWriteTeam(teamId: number | undefined) {
  const { data: permissions, isLoading } = usePermissions();
  if (!teamId || isLoading || !permissions) return { canWrite: false, isLoading };
  return { 
    canWrite: permissions.isSuperAdmin || (permissions.teams[teamId]?.canWrite ?? false), 
    role: permissions.teams[teamId]?.role,
    isLoading 
  };
}

export function useHasAnyAdminRole() {
  const { data: permissions, isLoading } = usePermissions();
  if (isLoading || !permissions) return { hasAdminRole: false, isLoading };
  if (permissions.isSuperAdmin) return { hasAdminRole: true, isLoading };
  const hasOrgWrite = Object.values(permissions.organizations).some(o => o.canWrite);
  const hasTeamWrite = Object.values(permissions.teams).some(t => t.canWrite);
  return { hasAdminRole: hasOrgWrite || hasTeamWrite, isLoading };
}

export function useOrgRole(orgId: number | undefined): OrgRole | undefined {
  const { data: permissions } = usePermissions();
  if (!orgId || !permissions) return undefined;
  return permissions.organizations[orgId]?.role;
}

export function useTeamRole(teamId: number | undefined): TeamRole | undefined {
  const { data: permissions } = usePermissions();
  if (!teamId || !permissions) return undefined;
  return permissions.teams[teamId]?.role;
}
