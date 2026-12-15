import assert from "node:assert/strict";
import test from "node:test";
import type { AuthContext } from "./context.js";
import { canReadDocument } from "./documents.js";
import type { MergedGrant } from "./merge.js";

function user(
  grants: Array<Omit<MergedGrant, "scopes"> & { scopes?: MergedGrant["scopes"] }>,
  fieldAllowlists: AuthContext["fieldAllowlists"] = {},
): AuthContext {
  return {
    userId: "officer-1",
    organizationId: "org-1",
    customerId: null,
    email: "officer@example.com",
    name: "Officer",
    roleKeys: [],
    grants: new Map(grants.map((grant) => [grant.code, { ...grant, scopes: grant.scopes ?? [grant.scope] }])),
    fieldAllowlists,
    managedTeamIds: [],
    memberTeamIds: [],
    teamMemberIds: [],
  };
}

const hidden = {
  customerVisible: false,
  policyVisible: false,
  claimInOrganization: true,
  claimAssignedToUser: false,
  claimOwnedByAgent: false,
  claimInTeam: false,
};

test("claims officer can open a policy file only for an assigned claim", () => {
  const officer = user([
    { code: "policies.view", scope: "assigned", resource: "policies" },
    { code: "claims.view", scope: "organization", resource: "claims" },
    { code: "claims.update", scope: "assigned", resource: "claims" },
  ]);
  assert.equal(
    canReadDocument(officer, { organizationId: "org-1", kind: "policy_schedule" }, { ...hidden, policyVisible: false }),
    false,
  );
  assert.equal(
    canReadDocument(officer, { organizationId: "org-1", kind: "policy_schedule" }, { ...hidden, policyVisible: true }),
    true,
  );
  assert.equal(
    canReadDocument(
      officer,
      { organizationId: "org-1", kind: "claim_support" },
      { ...hidden, claimAssignedToUser: false },
    ),
    false,
  );
  assert.equal(
    canReadDocument(
      officer,
      { organizationId: "org-1", kind: "claim_support" },
      { ...hidden, claimAssignedToUser: true },
    ),
    true,
  );
});

test("support and finance field masks block document keys", () => {
  const support = user(
    [
      { code: "policies.view", scope: "organization", resource: "policies" },
      { code: "customers.view", scope: "organization", resource: "customers" },
      { code: "claims.view", scope: "organization", resource: "claims" },
    ],
    {
      policies: ["policyNumber", "status"],
      customers: ["name"],
      claims: ["claimNumber", "status"],
    },
  );
  assert.equal(
    canReadDocument(support, { organizationId: "org-1", kind: "policy_schedule" }, { ...hidden, policyVisible: true }),
    false,
  );
  assert.equal(
    canReadDocument(support, { organizationId: "org-1", kind: "kyc" }, { ...hidden, customerVisible: true }),
    false,
  );
  assert.equal(
    canReadDocument(support, { organizationId: "org-1", kind: "claim_support" }, { ...hidden, claimAssignedToUser: true }),
    false,
  );
});

test("platform context cannot read tenant documents through this check", () => {
  const admin = user([{ code: "organizations.manage", scope: "platform", resource: "organizations" }]);
  admin.organizationId = null;
  assert.equal(
    canReadDocument(admin, { organizationId: "org-1", kind: "policy_schedule" }, { ...hidden, policyVisible: true }),
    false,
  );
});
