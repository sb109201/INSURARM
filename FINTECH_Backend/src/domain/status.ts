export const PROPOSAL_STATUSES = [
  "submitted",
  "document_verification",
  "insurer_review",
  "additional_information_required",
  "approved",
  "rejected",
  "policy_issued",
] as const;

export type ProposalStatusName = (typeof PROPOSAL_STATUSES)[number];

export const PROPOSAL_TRANSITIONS: Record<ProposalStatusName, readonly ProposalStatusName[]> = {
  submitted: ["document_verification"],
  document_verification: ["insurer_review", "additional_information_required"],
  insurer_review: ["additional_information_required", "approved", "rejected"],
  additional_information_required: ["document_verification"],
  approved: ["policy_issued"],
  rejected: [],
  policy_issued: [],
};

export const CLAIM_STATUSES = [
  "initiated",
  "documents_pending",
  "submitted_to_insurer",
  "under_review",
  "approved",
  "rejected",
  "settled",
  "closed",
] as const;

export type ClaimStatusName = (typeof CLAIM_STATUSES)[number];

export const CLAIM_TRANSITIONS: Record<ClaimStatusName, readonly ClaimStatusName[]> = {
  initiated: ["documents_pending", "submitted_to_insurer"],
  documents_pending: ["submitted_to_insurer"],
  submitted_to_insurer: ["under_review"],
  under_review: ["approved", "rejected", "documents_pending"],
  approved: ["settled"],
  rejected: ["closed"],
  settled: ["closed"],
  closed: [],
};

export function canTransition<T extends string>(map: Record<T, readonly T[]>, from: T, to: T): boolean {
  return (map[from] ?? []).includes(to);
}
