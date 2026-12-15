import type { AuthContext } from "./context.js";

export type DocumentAccessKind = "kyc" | "policy_schedule" | "claim_support" | "endorsement" | "other";

export type DocumentRecord = {
  organizationId: string;
  kind: DocumentAccessKind;
};

export type DocumentVisibility = {
  customerVisible: boolean;
  policyVisible: boolean;
  claimInOrganization: boolean;
  claimAssignedToUser: boolean;
  claimOwnedByAgent: boolean;
  claimInTeam: boolean;
};

function allowlistPermits(auth: AuthContext, resource: string, field: string): boolean {
  const allowlist = auth.fieldAllowlists[resource];
  if (!allowlist) return true;
  return allowlist.includes(field);
}

/**
 * Storage keys are returned only after this check. Scope visibility is computed
 * from the same where-clauses as record APIs. Organization-wide claim viewing
 * does not open claim files; update/review assignment does.
 * Break-glass is a separate audited route and is rejected here.
 */
export function canReadDocument(
  auth: AuthContext,
  document: DocumentRecord,
  visibility: DocumentVisibility,
): boolean {
  if (!auth.organizationId || document.organizationId !== auth.organizationId) return false;

  if (document.kind === "kyc") {
    const scopes = auth.grants.get("customers.view")?.scopes ?? [];
    if (scopes.length === 0 || scopes.every((scope) => scope === "platform") || !visibility.customerVisible) return false;
    return allowlistPermits(auth, "customers", "kycDocuments");
  }

  if (document.kind === "policy_schedule" || document.kind === "endorsement") {
    const scopes = auth.grants.get("policies.view")?.scopes ?? [];
    if (scopes.length === 0 || scopes.every((scope) => scope === "platform") || !visibility.policyVisible) return false;
    return allowlistPermits(auth, "policies", "documents");
  }

  if (document.kind === "claim_support") {
    if (!allowlistPermits(auth, "claims", "documents")) return false;
    const update = auth.grants.get("claims.update")?.scopes ?? [];
    const review = auth.grants.get("claims.review")?.scopes ?? [];
    const view = auth.grants.get("claims.view")?.scopes ?? [];
    if ((update.includes("organization") || review.includes("organization")) && visibility.claimInOrganization) return true;
    if ((update.includes("assigned") || review.includes("assigned")) && visibility.claimAssignedToUser) return true;
    if (view.includes("own") && visibility.claimOwnedByAgent) return true;
    if (view.includes("team") && visibility.claimInTeam) return true;
    return false;
  }

  return false;
}
