import { SCOPE_RANK, type AccessScopeName } from "./catalog.js";

export type GrantInput = {
  code: string;
  scope: AccessScopeName;
  resource: string;
};

export type RoleAccessInput = {
  key: string;
  grants: readonly GrantInput[];
  fieldPolicies: readonly { resource: string; field: string }[];
};

export type MergedGrant = {
  code: string;
  scope: AccessScopeName;
  scopes: AccessScopeName[];
  resource: string;
};

export type MergedAccess = {
  roleKeys: string[];
  grants: Map<string, MergedGrant>;
  fieldAllowlists: Record<string, string[] | null>;
};

export function mergeAccess(roles: readonly RoleAccessInput[]): MergedAccess {
  const grants = new Map<string, MergedGrant>();

  for (const role of roles) {
    for (const grant of role.grants) {
      const current = grants.get(grant.code);
      if (!current) {
        grants.set(grant.code, { code: grant.code, scope: grant.scope, scopes: [grant.scope], resource: grant.resource });
        continue;
      }
      if (!current.scopes.includes(grant.scope)) current.scopes.push(grant.scope);
      if (SCOPE_RANK[grant.scope] > SCOPE_RANK[current.scope]) current.scope = grant.scope;
    }
  }

  const resources = new Set<string>();
  for (const grant of grants.values()) resources.add(grant.resource);

  const fieldAllowlists: Record<string, string[] | null> = {};
  for (const resource of resources) {
    let unrestricted = false;
    const fields = new Set<string>();
    for (const role of roles) {
      if (!role.grants.some((grant) => grant.resource === resource)) continue;
      const policies = role.fieldPolicies.filter((policy) => policy.resource === resource);
      if (policies.length === 0) unrestricted = true;
      else policies.forEach((policy) => fields.add(policy.field));
    }
    fieldAllowlists[resource] = unrestricted ? null : [...fields];
  }

  return {
    roleKeys: roles.map((role) => role.key),
    grants,
    fieldAllowlists,
  };
}

export function maskRecord<T extends Record<string, unknown>>(
  record: T,
  allowlist: readonly string[] | null | undefined,
): Partial<T> {
  if (!allowlist) return record;
  const keep = new Set(["id", ...allowlist]);
  const masked: Partial<T> = {};
  for (const key of Object.keys(record) as (keyof T)[]) {
    if (keep.has(String(key))) masked[key] = record[key];
  }
  return masked;
}
