import assert from "node:assert/strict";
import test from "node:test";
import { CLAIM_TRANSITIONS, PROPOSAL_TRANSITIONS, canTransition } from "./status.js";

test("proposal issuance follows insurer coordination statuses", () => {
  assert.equal(canTransition(PROPOSAL_TRANSITIONS, "submitted", "document_verification"), true);
  assert.equal(canTransition(PROPOSAL_TRANSITIONS, "submitted", "approved"), false);
  assert.equal(canTransition(PROPOSAL_TRANSITIONS, "approved", "policy_issued"), true);
  assert.equal(canTransition(PROPOSAL_TRANSITIONS, "rejected", "approved"), false);
});

test("claim settlement follows the insurer decision", () => {
  assert.equal(canTransition(CLAIM_TRANSITIONS, "initiated", "documents_pending"), true);
  assert.equal(canTransition(CLAIM_TRANSITIONS, "under_review", "approved"), true);
  assert.equal(canTransition(CLAIM_TRANSITIONS, "approved", "settled"), true);
  assert.equal(canTransition(CLAIM_TRANSITIONS, "initiated", "settled"), false);
});
