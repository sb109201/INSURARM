import assert from "node:assert/strict";
import test from "node:test";
import type { ScopeActor } from "./context.js";
import { policyWhere } from "./where.js";

const actor: ScopeActor = {
  userId: "agent-1",
  organizationId: "org-1",
  managedTeamIds: ["team-1"],
  teamMemberIds: ["agent-2"],
};

test("policy visibility unions own records with assigned claims", () => {
  const where = policyWhere(actor, ["own", "assigned"]);
  assert.equal(where.organizationId, "org-1");
  assert.ok(Array.isArray(where.OR));
  assert.equal(where.OR?.length, 2);
});

test("organization scope does not narrow to a single owner", () => {
  const where = policyWhere(actor, ["own", "organization"]);
  assert.equal(where.organizationId, "org-1");
  assert.equal(where.OR, undefined);
  assert.equal("agentId" in where, false);
});
