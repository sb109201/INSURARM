import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getAuth, requirePortalGrant } from "../authz/guard.js";
import { prisma } from "../db.js";
import { HttpError, parseBody } from "../http.js";
import { iso } from "../serializers.js";
import { writeAudit } from "../services/audit.js";
import { notifyUsers, userIdsByRoleKey } from "../services/notify.js";
import { referenceCode } from "../services/records.js";

const claimSchema = z.object({
  policyId: z.string().uuid(),
  description: z.string().min(2).optional(),
});

const ticketSchema = z.object({
  policyId: z.string().uuid().optional(),
  subject: z.string().min(2),
  description: z.string().min(2),
});

export async function registerPortal(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/portal/policies", async (request) => {
    const auth = getAuth(request);
    requirePortalGrant(auth, "portal.policies.view");
    const policies = await prisma.policy.findMany({
      where: { organizationId: auth.organizationId!, customerId: auth.customerId! },
      orderBy: { endDate: "asc" },
    });
    return {
      data: policies.map((policy) => ({
        id: policy.id,
        policyNumber: policy.policyNumber,
        status: policy.status,
        insurerName: policy.insurerName,
        productName: policy.productName,
        premiumPaise: policy.premiumPaise,
        startDate: iso(policy.startDate),
        endDate: iso(policy.endDate),
      })),
    };
  });

  app.get("/api/v1/portal/documents", async (request) => {
    const auth = getAuth(request);
    requirePortalGrant(auth, "portal.documents.view");
    const documents = await prisma.document.findMany({
      where: {
        organizationId: auth.organizationId!,
        customerId: auth.customerId!,
        kind: { in: ["policy_schedule", "kyc"] },
      },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "portal.documents.list", resource: "documents" });
    return { data: documents.map((document) => ({ id: document.id, kind: document.kind, fileName: document.fileName, storageKey: document.storageKey })) };
  });

  app.get("/api/v1/portal/claims", async (request) => {
    const auth = getAuth(request);
    requirePortalGrant(auth, "portal.claims.view");
    const claims = await prisma.claim.findMany({ where: { organizationId: auth.organizationId!, customerId: auth.customerId! }, orderBy: { createdAt: "desc" } });
    return {
      data: claims.map((claim) => ({
        id: claim.id,
        claimNumber: claim.claimNumber,
        status: claim.status,
        policyId: claim.policyId,
        settlementPaise: claim.settlementPaise,
        createdAt: iso(claim.createdAt),
      })),
    };
  });

  app.post("/api/v1/portal/claims", async (request) => {
    const auth = getAuth(request);
    requirePortalGrant(auth, "portal.claims.create");
    const body = parseBody(claimSchema, request.body);
    const policy = await prisma.policy.findFirst({ where: { id: body.policyId, organizationId: auth.organizationId!, customerId: auth.customerId! } });
    if (!policy) throw new HttpError(404, "NOT_FOUND", "Policy not found.");
    const claim = await prisma.claim.create({
      data: {
        organizationId: auth.organizationId!,
        policyId: policy.id,
        customerId: auth.customerId!,
        agentId: policy.agentId,
        teamId: policy.teamId,
        claimNumber: referenceCode("CLM"),
        status: "initiated",
      },
    });
    await notifyUsers({
      organizationId: auth.organizationId!,
      userIds: [...(await userIdsByRoleKey(auth.organizationId!, "claims_officer")), policy.agentId],
      type: "claim.registered",
      title: "Claim raised",
      body: `Claim ${claim.claimNumber} was raised from the customer portal.`,
    });
    return { id: claim.id, claimNumber: claim.claimNumber, status: claim.status };
  });

  app.get("/api/v1/portal/tickets", async (request) => {
    const auth = getAuth(request);
    requirePortalGrant(auth, "portal.tickets.view");
    const tickets = await prisma.ticket.findMany({ where: { organizationId: auth.organizationId!, customerId: auth.customerId! }, orderBy: { createdAt: "desc" } });
    return { data: tickets.map((ticket) => ({ id: ticket.id, subject: ticket.subject, status: ticket.status, department: ticket.department, createdAt: iso(ticket.createdAt) })) };
  });

  app.post("/api/v1/portal/tickets", async (request) => {
    const auth = getAuth(request);
    requirePortalGrant(auth, "portal.tickets.create");
    const body = parseBody(ticketSchema, request.body);
    const customer = await prisma.customer.findFirst({ where: { id: auth.customerId!, organizationId: auth.organizationId! } });
    if (!customer) throw new HttpError(404, "NOT_FOUND", "Customer not found.");
    const ticket = await prisma.ticket.create({
      data: {
        organizationId: auth.organizationId!,
        customerId: customer.id,
        policyId: body.policyId,
        openedById: auth.userId,
        agentId: customer.ownerId,
        teamId: customer.teamId,
        department: "customer_support",
        subject: body.subject,
        description: body.description,
      },
    });
    await notifyUsers({
      organizationId: auth.organizationId!,
      userIds: await userIdsByRoleKey(auth.organizationId!, "customer_support"),
      type: "ticket.created",
      title: "Service request",
      body: body.subject,
    });
    return { id: ticket.id, status: ticket.status };
  });
}
