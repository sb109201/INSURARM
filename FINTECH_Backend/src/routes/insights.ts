import type { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import type { AccessScopeName } from "../authz/catalog.js";
import { actorFrom, type AuthContext } from "../authz/context.js";
import { getAuth, requireOrgGrant } from "../authz/guard.js";
import { claimWhere, commissionWhere, leadWhere, paymentWhere, policyWhere, proposalWhere, ticketWhere } from "../authz/where.js";
import { prisma } from "../db.js";
import { HttpError } from "../http.js";
import { endOfToday, renewalCutoff } from "../services/records.js";

export async function registerInsights(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/dashboard", async (request) => {
    const auth = getAuth(request);
    const sections: Record<string, unknown> = {};
    if (auth.grants.get("platform.health_view")?.scope === "platform") {
      sections.platform = await platformSection();
    }
    if (!auth.organizationId) return { sections };
    if (auth.grants.get("users.manage")?.scope === "organization") {
      sections.organization = await organizationSection(auth.organizationId);
    }
    const sales = auth.grants.get("reports.sales_view");
    if (sales && sales.scope !== "platform") sections.sales = await salesSection(auth, sales.scopes);
    const operations = auth.grants.get("reports.operational_view");
    if (operations && operations.scope !== "platform") sections.operations = await countByStatus("proposal", proposalWhere(actorFrom(auth), operations.scopes));
    const claims = auth.grants.get("reports.claims_view");
    if (claims && claims.scope !== "platform") sections.claims = await countByStatus("claim", claimWhere(actorFrom(auth), claims.scopes));
    const finance = auth.grants.get("reports.financial_view");
    if (finance && finance.scope !== "platform") sections.finance = await financeSection(auth, finance.scopes);
    const service = auth.grants.get("reports.service_view");
    if (service && service.scope !== "platform") sections.service = await countByStatus("ticket", ticketWhere(actorFrom(auth), service.scopes));
    return { sections };
  });

  app.get("/api/v1/reports/sales", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "reports.sales_view");
    return salesSection(auth, grant.scopes);
  });

  app.get("/api/v1/reports/operations", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "reports.operational_view");
    return countByStatus("proposal", proposalWhere(actorFrom(auth), grant.scopes));
  });

  app.get("/api/v1/reports/claims", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "reports.claims_view");
    return countByStatus("claim", claimWhere(actorFrom(auth), grant.scopes));
  });

  app.get("/api/v1/reports/financial", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "reports.financial_view");
    return financeSection(auth, grant.scopes);
  });

  app.get("/api/v1/reports/service", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "reports.service_view");
    return countByStatus("ticket", ticketWhere(actorFrom(auth), grant.scopes));
  });

  app.get("/api/v1/audit", async (request) => {
    const auth = getAuth(request);
    const grant = auth.grants.get("audit.view");
    if (!grant || grant.scope === "platform" || !auth.organizationId) {
      throw new HttpError(403, "FORBIDDEN", "Missing permission audit.view.");
    }
    const data = await prisma.auditLog.findMany({
      where: { organizationId: auth.organizationId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return { data };
  });
}

async function platformSection() {
  const [organizations, activeUsers, subscriptions, integrations] = await Promise.all([
    prisma.organization.count(),
    prisma.user.count({ where: { status: "active" } }),
    prisma.organization.groupBy({ by: ["subscriptionStatus"], _count: true }),
    prisma.integration.count({ where: { organizationId: null } }),
  ]);
  return { organizations, activeUsers, subscriptions, integrations };
}

async function organizationSection(organizationId: string) {
  const renewal = renewalCutoff();
  const [agents, customers, activePolicies, premium, pendingClaims, renewals] = await Promise.all([
    prisma.user.count({
      where: { organizationId, status: "active", customerId: null, userRoles: { some: { role: { key: "insurance_agent" } } } },
    }),
    prisma.customer.count({ where: { organizationId } }),
    prisma.policy.count({ where: { organizationId, status: "active" } }),
    prisma.payment.aggregate({
      where: { organizationId, kind: "premium", status: { in: ["collected", "reconciled"] } },
      _sum: { amountPaise: true },
    }),
    prisma.claim.count({ where: { organizationId, status: { notIn: ["settled", "closed", "rejected"] } } }),
    prisma.policy.count({ where: { organizationId, status: "active", endDate: { lte: renewal } } }),
  ]);
  return {
    agents,
    customers,
    activePolicies,
    premiumCollectedPaise: premium._sum.amountPaise ?? 0,
    pendingClaims,
    renewals,
  };
}

async function salesSection(auth: AuthContext, scope: readonly AccessScopeName[]) {
  const actor = actorFrom(auth);
  const leads = leadWhere(actor, scope);
  const policies = policyWhere(actor, scope);
  const personalOnly = !scope.includes("team") && !scope.includes("organization");
  const [byStatus, followUps, lost, renewals, commission, targets] = await Promise.all([
    prisma.lead.groupBy({ by: ["status"], where: leads, _count: true }),
    prisma.lead.count({
      where: { ...leads, followUpOn: { lte: endOfToday() }, status: { notIn: ["converted", "lost"] } },
    }),
    prisma.lead.count({ where: { ...leads, status: "lost" } }),
    prisma.policy.count({ where: { ...policies, status: "active", endDate: { lte: renewalCutoff() } } }),
    prisma.commission.aggregate({
      where: { ...commissionWhere(actor, scope), status: { in: ["eligible", "payable"] } },
      _sum: { amountPaise: true },
    }),
    personalOnly
      ? Promise.resolve([])
      : prisma.salesTarget.findMany({
          where: {
            organizationId: auth.organizationId!,
            ...(scope.includes("organization") ? {} : { teamId: { in: auth.managedTeamIds } }),
            periodStart: { gte: monthStart(), lt: nextMonth() },
          },
        }),
  ]);
  return {
    leadsByStatus: byStatus,
    followUpsPending: followUps,
    lostLeads: lost,
    upcomingRenewals: renewals,
    commissionEligiblePaise: commission._sum.amountPaise ?? 0,
    targets,
  };
}

async function financeSection(auth: AuthContext, scope: readonly AccessScopeName[]) {
  const payments = paymentWhere(actorFrom(auth), scope);
  const commissions = commissionWhere(actorFrom(auth), scope);
  const [premium, pending, failed, refunds, payable, received] = await Promise.all([
    prisma.payment.aggregate({ where: { ...payments, kind: "premium", status: { in: ["collected", "reconciled"] } }, _sum: { amountPaise: true } }),
    prisma.payment.aggregate({ where: { ...payments, kind: "premium", status: "pending" }, _sum: { amountPaise: true } }),
    prisma.payment.aggregate({ where: { ...payments, kind: "premium", status: "failed" }, _sum: { amountPaise: true } }),
    prisma.payment.aggregate({ where: { ...payments, kind: "refund" }, _sum: { amountPaise: true } }),
    prisma.commission.aggregate({ where: { ...commissions, status: "payable" }, _sum: { amountPaise: true } }),
    prisma.commission.aggregate({ where: { ...commissions, status: { in: ["received", "paid"] } }, _sum: { amountPaise: true } }),
  ]);
  return {
    premiumCollectedPaise: premium._sum.amountPaise ?? 0,
    pendingPaymentsPaise: pending._sum.amountPaise ?? 0,
    failedTransactionsPaise: failed._sum.amountPaise ?? 0,
    refundsPaise: refunds._sum.amountPaise ?? 0,
    commissionPayablePaise: payable._sum.amountPaise ?? 0,
    commissionReceivedPaise: received._sum.amountPaise ?? 0,
  };
}

async function countByStatus(model: "proposal" | "claim" | "ticket", where: Prisma.ProposalWhereInput | Prisma.ClaimWhereInput | Prisma.TicketWhereInput) {
  if (model === "proposal") return { byStatus: await prisma.proposal.groupBy({ by: ["status"], where: where as Prisma.ProposalWhereInput, _count: true }) };
  if (model === "claim") return { byStatus: await prisma.claim.groupBy({ by: ["status"], where: where as Prisma.ClaimWhereInput, _count: true }) };
  return { byStatus: await prisma.ticket.groupBy({ by: ["status"], where: where as Prisma.TicketWhereInput, _count: true }) };
}

function monthStart(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

function nextMonth(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}
