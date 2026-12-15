import assert from "node:assert/strict";
import test from "node:test";
import { mergeAccess, maskRecord } from "./merge.js";

test("multiple roles keep the wider record scope", () => {
  const access = mergeAccess([
    {
      key: "insurance_agent",
      grants: [{ code: "leads.view", scope: "own", resource: "leads" }],
      fieldPolicies: [],
    },
    {
      key: "sales_manager",
      grants: [{ code: "leads.view", scope: "team", resource: "leads" }],
      fieldPolicies: [],
    },
  ]);
  assert.equal(access.grants.get("leads.view")?.scope, "team");
  assert.deepEqual(access.grants.get("leads.view")?.scopes.sort(), ["own", "team"]);
});

test("a role without a field policy removes the mask for that resource", () => {
  const access = mergeAccess([
    {
      key: "customer_support",
      grants: [{ code: "customers.view", scope: "organization", resource: "customers" }],
      fieldPolicies: [{ resource: "customers", field: "name" }],
    },
    {
      key: "org_admin",
      grants: [{ code: "customers.view", scope: "organization", resource: "customers" }],
      fieldPolicies: [],
    },
  ]);
  assert.equal(access.fieldAllowlists.customers, null);
});

test("field masks from a single limited role stay in place", () => {
  const access = mergeAccess([
    {
      key: "customer_support",
      grants: [{ code: "policies.view", scope: "organization", resource: "policies" }],
      fieldPolicies: [
        { resource: "policies", field: "policyNumber" },
        { resource: "policies", field: "status" },
      ],
    },
  ]);
  const masked = maskRecord(
    { id: "p1", policyNumber: "POL-1", status: "active", premiumPaise: 100 },
    access.fieldAllowlists.policies,
  );
  assert.deepEqual(masked, { id: "p1", policyNumber: "POL-1", status: "active" });
});
