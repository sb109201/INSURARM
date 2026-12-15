import type { MergedGrant } from "./merge.js";

export type AuthContext = {
  userId: string;
  organizationId: string | null;
  customerId: string | null;
  email: string;
  name: string;
  roleKeys: string[];
  grants: Map<string, MergedGrant>;
  fieldAllowlists: Record<string, string[] | null>;
  managedTeamIds: string[];
  memberTeamIds: string[];
  teamMemberIds: string[];
};

export type ScopeActor = {
  userId: string;
  organizationId: string | null;
  managedTeamIds: string[];
  teamMemberIds: string[];
};

export function actorFrom(auth: AuthContext): ScopeActor {
  return {
    userId: auth.userId,
    organizationId: auth.organizationId,
    managedTeamIds: auth.managedTeamIds,
    teamMemberIds: auth.teamMemberIds,
  };
}

export const EMPTY_ID = "00000000-0000-0000-0000-000000000000";
