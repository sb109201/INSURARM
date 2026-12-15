export const ACCESS_SCOPES = ["own", "assigned", "team", "organization", "platform"] as const;
export type AccessScopeName = (typeof ACCESS_SCOPES)[number];

export const SCOPE_RANK: Record<AccessScopeName, number> = {
  own: 1,
  assigned: 2,
  team: 3,
  organization: 4,
  platform: 5,
};

export type PermissionAudience = "platform" | "tenant" | "portal" | "break_glass";

export type PermissionDef = {
  code: string;
  resource: string;
  action: string;
  audience: PermissionAudience;
  description: string;
};

export type RoleGrant = {
  code: string;
  scope: AccessScopeName;
};

export type RoleTemplate = {
  key: string;
  name: string;
  description: string;
  grants: RoleGrant[];
  fieldAllowlists?: Record<string, readonly string[]>;
};

export const PERMISSIONS: readonly PermissionDef[] = [
  { code: "organizations.manage", resource: "organizations", action: "manage", audience: "platform", description: "Create organizations and review platform configuration" },
  { code: "subscriptions.manage", resource: "subscriptions", action: "manage", audience: "platform", description: "Configure organization subscription status and plan" },
  { code: "integrations.manage", resource: "integrations", action: "manage", audience: "platform", description: "Configure global integration references" },
  { code: "platform.health_view", resource: "platform", action: "health_view", audience: "platform", description: "View platform health and usage" },
  { code: "platform.audit_view", resource: "platform", action: "audit_view", audience: "platform", description: "View system-wide audit logs" },
  { code: "platform.users.manage", resource: "platform_users", action: "manage", audience: "platform", description: "Create organization administrator accounts" },
  { code: "documents.privileged_access", resource: "documents", action: "privileged_access", audience: "break_glass", description: "Audited break-glass access to sensitive insurance documents" },

  { code: "users.view", resource: "users", action: "view", audience: "tenant", description: "View employees" },
  { code: "users.manage", resource: "users", action: "manage", audience: "tenant", description: "Create employees and assign roles" },
  { code: "roles.view", resource: "roles", action: "view", audience: "tenant", description: "View roles and permissions" },
  { code: "roles.manage", resource: "roles", action: "manage", audience: "tenant", description: "Create roles and change their permissions" },
  { code: "teams.manage", resource: "teams", action: "manage", audience: "tenant", description: "Configure agent teams" },
  { code: "settings.manage", resource: "settings", action: "manage", audience: "tenant", description: "Manage organization settings" },
  { code: "products.manage", resource: "products", action: "manage", audience: "tenant", description: "Configure insurers and products" },
  { code: "audit.view", resource: "audit", action: "view", audience: "tenant", description: "View organization audit activity" },

  { code: "leads.view", resource: "leads", action: "view", audience: "tenant", description: "View leads" },
  { code: "leads.search", resource: "leads", action: "search", audience: "tenant", description: "Search leads by name, phone, or email" },
  { code: "leads.create", resource: "leads", action: "create", audience: "tenant", description: "Create leads" },
  { code: "leads.update", resource: "leads", action: "update", audience: "tenant", description: "Update leads" },
  { code: "leads.assign", resource: "leads", action: "assign", audience: "tenant", description: "Assign or reassign leads" },

  { code: "customers.view", resource: "customers", action: "view", audience: "tenant", description: "View customers" },
  { code: "customers.create", resource: "customers", action: "create", audience: "tenant", description: "Create customers" },
  { code: "customers.update", resource: "customers", action: "update", audience: "tenant", description: "Update customers" },
  { code: "customers.portal_invite", resource: "customers", action: "portal_invite", audience: "tenant", description: "Create a policyholder portal login" },

  { code: "quotations.view", resource: "quotations", action: "view", audience: "tenant", description: "View quotations" },
  { code: "quotations.create", resource: "quotations", action: "create", audience: "tenant", description: "Create quotations" },
  { code: "quotations.update", resource: "quotations", action: "update", audience: "tenant", description: "Update quotations" },

  { code: "proposals.view", resource: "proposals", action: "view", audience: "tenant", description: "View proposals" },
  { code: "proposals.create", resource: "proposals", action: "create", audience: "tenant", description: "Submit proposals" },
  { code: "proposals.update", resource: "proposals", action: "update", audience: "tenant", description: "Move proposals through insurer coordination" },

  { code: "policies.view", resource: "policies", action: "view", audience: "tenant", description: "View policies" },
  { code: "policies.update", resource: "policies", action: "update", audience: "tenant", description: "Update policy records" },
  { code: "policies.issue_record", resource: "policies", action: "issue_record", audience: "tenant", description: "Record an insurer-issued policy" },

  { code: "claims.view", resource: "claims", action: "view", audience: "tenant", description: "View claims" },
  { code: "claims.create", resource: "claims", action: "create", audience: "tenant", description: "Register claims" },
  { code: "claims.update", resource: "claims", action: "update", audience: "tenant", description: "Update claims and assignment" },
  { code: "claims.review", resource: "claims", action: "review", audience: "tenant", description: "Record the insurer claim decision" },

  { code: "payments.view", resource: "payments", action: "view", audience: "tenant", description: "View customer premium payments and refunds" },
  { code: "payments.record", resource: "payments", action: "record", audience: "tenant", description: "Record a customer premium payment" },
  { code: "payments.reconcile", resource: "payments", action: "reconcile", audience: "tenant", description: "Reconcile premium payments with gateway or insurer records" },
  { code: "payments.refund", resource: "payments", action: "refund", audience: "tenant", description: "Record a customer refund" },

  { code: "commissions.view", resource: "commissions", action: "view", audience: "tenant", description: "View agency commission" },
  { code: "commissions.manage", resource: "commissions", action: "manage", audience: "tenant", description: "Calculate and verify commission payable to the agency and agents" },

  { code: "tickets.view", resource: "tickets", action: "view", audience: "tenant", description: "View service tickets" },
  { code: "tickets.create", resource: "tickets", action: "create", audience: "tenant", description: "Create service tickets" },
  { code: "tickets.update", resource: "tickets", action: "update", audience: "tenant", description: "Update and close service tickets" },
  { code: "tickets.assign", resource: "tickets", action: "assign", audience: "tenant", description: "Assign a ticket to a department or person" },

  { code: "reports.sales_view", resource: "reports", action: "sales_view", audience: "tenant", description: "View sales reports" },
  { code: "reports.operational_view", resource: "reports", action: "operational_view", audience: "tenant", description: "View policy operations reports" },
  { code: "reports.claims_view", resource: "reports", action: "claims_view", audience: "tenant", description: "View claims reports" },
  { code: "reports.financial_view", resource: "reports", action: "financial_view", audience: "tenant", description: "View financial reports" },
  { code: "reports.service_view", resource: "reports", action: "service_view", audience: "tenant", description: "View service reports" },

  { code: "portal.policies.view", resource: "portal_policies", action: "view", audience: "portal", description: "View own policies" },
  { code: "portal.documents.view", resource: "portal_documents", action: "view", audience: "portal", description: "Download own policy documents" },
  { code: "portal.claims.view", resource: "portal_claims", action: "view", audience: "portal", description: "Track own claims" },
  { code: "portal.claims.create", resource: "portal_claims", action: "create", audience: "portal", description: "Raise a claim" },
  { code: "portal.tickets.view", resource: "portal_tickets", action: "view", audience: "portal", description: "View own service requests" },
  { code: "portal.tickets.create", resource: "portal_tickets", action: "create", audience: "portal", description: "Raise a service request" },
];

export const KNOWN_FIELDS: Record<string, readonly string[]> = {
  leads: ["name", "phone", "email", "status", "source", "productInterest", "followUpOn"],
  customers: ["customerCode", "name", "phone", "email", "address", "nomineeName", "kycStatus", "kycDocuments"],
  policies: ["policyNumber", "status", "insurerName", "productName", "premiumPaise", "sumInsuredPaise", "startDate", "endDate", "documents"],
  claims: ["claimNumber", "status", "policyId", "settlementPaise", "documents"],
  payments: ["kind", "status", "amountPaise", "paidAt", "policyId", "reference"],
};

const permissionByCode = new Map(PERMISSIONS.map((permission) => [permission.code, permission]));

export function permissionDefinition(code: string): PermissionDef | undefined {
  return permissionByCode.get(code);
}

function grant(codes: readonly string[], scope: AccessScopeName): RoleGrant[] {
  return codes.map((code) => ({ code, scope }));
}

const tenantGrants: RoleGrant[] = PERMISSIONS.filter((permission) => permission.audience === "tenant").map(
  (permission) => ({ code: permission.code, scope: "organization" }),
);

export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  {
    key: "super_admin",
    name: "Super Admin",
    description: "Platform owner. Manages organizations, subscriptions, integrations, and system health. Does not receive customer document access.",
    grants: grant(
      [
        "organizations.manage",
        "subscriptions.manage",
        "integrations.manage",
        "platform.health_view",
        "platform.audit_view",
        "platform.users.manage",
      ],
      "platform",
    ),
  },
  {
    key: "org_admin",
    name: "Organization Admin",
    description: "Insurance agency administrator. Manages employees, permissions, products, and organization reports.",
    grants: tenantGrants,
  },
  {
    key: "sales_manager",
    name: "Sales Manager",
    description: "Assigns leads, monitors the team, and reviews conversions and targets.",
    grants: [
      ...grant(["users.view"], "team"),
      ...grant(["roles.view"], "organization"),
      ...grant(["leads.view", "leads.create", "leads.update", "leads.assign"], "team"),
      ...grant(["customers.view", "customers.create", "customers.update"], "team"),
      ...grant(["quotations.view", "quotations.create", "quotations.update"], "team"),
      ...grant(["proposals.view", "policies.view", "claims.view", "payments.view", "commissions.view", "tickets.view"], "team"),
      ...grant(["reports.sales_view"], "team"),
    ],
  },
  {
    key: "insurance_agent",
    name: "Insurance Agent",
    description: "Acquires customers, prepares quotations, and follows renewals for assigned records.",
    grants: [
      ...grant(["leads.view", "leads.create", "leads.update"], "own"),
      ...grant(["customers.view", "customers.create", "customers.update"], "own"),
      ...grant(["quotations.view", "quotations.create", "quotations.update"], "own"),
      ...grant(["proposals.view", "proposals.create"], "own"),
      ...grant(["policies.view", "claims.view", "claims.create", "payments.view", "commissions.view"], "own"),
      ...grant(["tickets.view", "tickets.create"], "own"),
      ...grant(["reports.sales_view"], "own"),
    ],
  },
  {
    key: "policy_operations",
    name: "Policy Operations",
    description: "Coordinates document checks and insurer issuance. Records the insurer decision and does not underwrite the risk.",
    grants: [
      ...grant(["customers.view"], "assigned"),
      ...grant(["quotations.view", "proposals.view", "proposals.update"], "organization"),
      ...grant(["policies.view", "policies.update", "policies.issue_record", "payments.view", "claims.view"], "organization"),
      ...grant(["reports.operational_view"], "organization"),
    ],
    fieldAllowlists: {
      claims: ["claimNumber", "status", "policyId", "settlementPaise"],
    },
  },
  {
    key: "claims_officer",
    name: "Claims Officer",
    description: "Registers and tracks claims. Policy and claim documents open only for claims assigned to this officer.",
    grants: [
      ...grant(["customers.view", "policies.view"], "assigned"),
      ...grant(["claims.view", "claims.create"], "organization"),
      ...grant(["claims.update", "claims.review"], "assigned"),
      ...grant(["reports.claims_view"], "organization"),
    ],
  },
  {
    key: "finance_executive",
    name: "Finance Executive",
    description: "Reconciles customer premium and refunds separately from agency commission.",
    grants: [
      ...grant(["customers.view", "policies.view", "claims.view"], "organization"),
      ...grant(["payments.view", "payments.record", "payments.reconcile", "payments.refund"], "organization"),
      ...grant(["commissions.view", "commissions.manage"], "organization"),
      ...grant(["reports.financial_view"], "organization"),
    ],
    fieldAllowlists: {
      customers: ["customerCode", "name", "phone"],
      policies: ["policyNumber", "status", "insurerName", "productName", "premiumPaise", "startDate", "endDate"],
      claims: ["claimNumber", "status", "policyId", "settlementPaise"],
    },
  },
  {
    key: "customer_support",
    name: "Customer Support",
    description: "Searches customers and handles service requests with a limited view of policy, claim, and payment fields.",
    grants: [
      ...grant(["leads.search"], "organization"),
      ...grant(["customers.view", "policies.view", "claims.view", "payments.view"], "organization"),
      ...grant(["tickets.view", "tickets.create", "tickets.update", "tickets.assign"], "organization"),
      ...grant(["reports.service_view"], "organization"),
    ],
    fieldAllowlists: {
      leads: ["name", "phone", "email", "status"],
      customers: ["customerCode", "name", "phone", "email", "address", "nomineeName"],
      policies: ["policyNumber", "status", "insurerName", "productName", "startDate", "endDate", "premiumPaise"],
      claims: ["claimNumber", "status", "policyId"],
      payments: ["kind", "status", "amountPaise", "paidAt", "policyId"],
    },
  },
  {
    key: "customer",
    name: "Customer",
    description: "External policyholder. Can view own policies, documents, claims, and service requests.",
    grants: grant(
      [
        "portal.policies.view",
        "portal.documents.view",
        "portal.claims.view",
        "portal.claims.create",
        "portal.tickets.view",
        "portal.tickets.create",
      ],
      "own",
    ),
  },
];

export const ROLE_TEMPLATE_BY_KEY = new Map(ROLE_TEMPLATES.map((role) => [role.key, role]));
