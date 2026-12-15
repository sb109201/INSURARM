import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { actorFrom } from "../authz/context.js";
import { canReadDocument, type DocumentVisibility } from "../authz/documents.js";
import { getAuth, requireGrant, requireOrgGrant } from "../authz/guard.js";
import { maskRecord } from "../authz/merge.js";
import { customerWhere, policyWhere, proposalWhere } from "../authz/where.js";
import { PROPOSAL_STATUSES, PROPOSAL_TRANSITIONS, canTransition, type ProposalStatusName } from "../domain/status.js";
import { prisma } from "../db.js";
import { HttpError, pageQuery, parseBody } from "../http.js";
import { policyDto } from "../serializers.js";
import { writeAudit } from "../services/audit.js";
import { notifyUsers, userIdsByRoleKey } from "../services/notify.js";
import { renewalCutoff } from "../services/records.js";

const proposalSchema = z.object({
  quotationId: z.string().uuid().optional(),
  customerId: z.string().uuid(),
  insurerName: z.string().min(2),
  productName: z.string().min(2),
  notes: z.string().optional(),
});

const proposalStatusSchema = z.object({
  status: z.enum(PROPOSAL_STATUSES),
  notes: z.string().optional(),
  assignedToId: z.string().uuid().optional(),
  policyNumber: z.string().min(3).optional(),
  premiumPaise: z.number().int().positive().optional(),
  sumInsuredPaise: z.number().int().positive().optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  storageKey: z.string().min(3).optional(),
  fileName: z.string().min(1).optional(),
});

const documentSchema = z.object({
  kind: z.enum(["kyc", "policy_schedule", "claim_support", "endorsement", "other"]),
  fileName: z.string().min(1),
  storageKey: z.string().min(3),
  customerId: z.string().uuid().optional(),
  policyId: z.string().uuid().optional(),
  claimId: z.string().uuid().optional(),
});

const privilegedSchema = z.object({
  reason: z.string().min(10),
});

function assertStorageKey(storageKey: string): void {
  if (storageKey.includes("..") || storageKey.includes("\\") || storageKey.startsWith("/")) {
    throw new HttpError(400, "VALIDATION", "Use an object-storage key, not a local file path.");
  }
}

export async function registerPipeline(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/proposals", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "proposals.view");
    const { page, pageSize } = pageQuery(request.query);
    const status = (request.query as { status?: string }).status;
    const where = { ...proposalWhere(actorFrom(auth), grant.scopes), ...(status ? { status: status as ProposalStatusName } : {}) };
    const [data, total] = await Promise.all([
      prisma.proposal.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { createdAt: "desc" } }),
      prisma.proposal.count({ where }),
    ]);
    return { data, page, pageSize, total };
  });

  app.post("/api/v1/proposals", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "proposals.create");
    const body = parseBody(proposalSchema, request.body);
    const customer = await prisma.customer.findFirst({
      where: { id: body.customerId, ...customerWhere(actorFrom(auth), auth.grants.get("customers.view")?.scopes ?? grant.scopes) },
    });
    if (!customer) throw new HttpError(404, "NOT_FOUND", "Customer not found.");
    const proposal = await prisma.proposal.create({
      data: {
        organizationId: auth.organizationId!,
        quotationId: body.quotationId,
        customerId: customer.id,
        agentId: customer.ownerId ?? auth.userId,
        teamId: customer.teamId,
        insurerName: body.insurerName,
        productName: body.productName,
        notes: body.notes,
        status: "submitted",
      },
    });
    await notifyUsers({
      organizationId: auth.organizationId!,
      userIds: await userIdsByRoleKey(auth.organizationId!, "policy_operations"),
      type: "proposal.submitted",
      title: "Proposal submitted",
      body: `${proposal.insurerName} ${proposal.productName} is ready for document verification.`,
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "proposal.create", resource: "proposals", resourceId: proposal.id });
    return proposal;
  });

  app.post("/api/v1/proposals/:id/status", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "proposals.update");
    const { id } = request.params as { id: string };
    const body = parseBody(proposalStatusSchema, request.body);
    const proposal = await prisma.proposal.findFirst({ where: { id, ...proposalWhere(actorFrom(auth), grant.scopes) } });
    if (!proposal) throw new HttpError(404, "NOT_FOUND", "Proposal not found.");
    if (!canTransition(PROPOSAL_TRANSITIONS, proposal.status, body.status)) {
      throw new HttpError(409, "INVALID_STATUS", `A proposal in status ${proposal.status} cannot move to ${body.status}.`);
    }
    if (body.status === "policy_issued") {
      requireOrgGrant(auth, "policies.issue_record");
      if (!body.policyNumber || !body.premiumPaise || !body.startDate || !body.endDate) {
        throw new HttpError(400, "VALIDATION", "Policy number, premium, start date, and end date are required to record issuance.");
      }
      if (body.storageKey) assertStorageKey(body.storageKey);
      const policy = await prisma.$transaction(async (tx) => {
        await tx.proposal.update({ where: { id }, data: { status: "policy_issued", notes: body.notes ?? proposal.notes, assignedToId: body.assignedToId ?? auth.userId } });
        const created = await tx.policy.create({
          data: {
            organizationId: auth.organizationId!,
            proposalId: proposal.id,
            customerId: proposal.customerId,
            agentId: proposal.agentId,
            teamId: proposal.teamId,
            policyNumber: body.policyNumber!,
            insurerName: proposal.insurerName,
            productName: proposal.productName,
            premiumPaise: body.premiumPaise!,
            sumInsuredPaise: body.sumInsuredPaise,
            startDate: body.startDate!,
            endDate: body.endDate!,
          },
        });
        if (body.storageKey && body.fileName) {
          await tx.document.create({
            data: {
              organizationId: auth.organizationId!,
              policyId: created.id,
              customerId: proposal.customerId,
              kind: "policy_schedule",
              fileName: body.fileName,
              storageKey: body.storageKey,
            },
          });
        }
        return created;
      });
      await notifyUsers({
        organizationId: auth.organizationId!,
        userIds: [proposal.agentId],
        type: "policy.issued",
        title: "Policy issued",
        body: `Policy ${policy.policyNumber} has been recorded.`,
      });
      await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "policy.issue_record", resource: "policies", resourceId: policy.id });
      return maskRecord(policyDto(policy), auth.fieldAllowlists.policies);
    }

    const updated = await prisma.proposal.update({
      where: { id },
      data: { status: body.status, notes: body.notes ?? proposal.notes, assignedToId: body.assignedToId ?? proposal.assignedToId ?? auth.userId },
    });
    await notifyUsers({
      organizationId: auth.organizationId!,
      userIds: [proposal.agentId],
      type: "proposal.status",
      title: "Proposal updated",
      body: `Proposal status is now ${body.status}.`,
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "proposal.status", resource: "proposals", resourceId: id, metadata: { status: body.status } });
    return updated;
  });

  app.get("/api/v1/policies", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "policies.view");
    const { page, pageSize } = pageQuery(request.query);
    const renewal = (request.query as { renewalWithinDays?: string }).renewalWithinDays;
    const where = {
      ...policyWhere(actorFrom(auth), grant.scopes),
      ...(renewal ? { endDate: { lte: renewalCutoff(Number(renewal) || 45) }, status: "active" as const } : {}),
    };
    const [data, total] = await Promise.all([
      prisma.policy.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { endDate: "asc" } }),
      prisma.policy.count({ where }),
    ]);
    return { data: data.map((policy) => maskRecord(policyDto(policy), auth.fieldAllowlists.policies)), page, pageSize, total };
  });

  app.get("/api/v1/documents/:id", async (request) => {
    const auth = getAuth(request);
    const { id } = request.params as { id: string };
    const document = await prisma.document.findFirst({ where: { id, organizationId: auth.organizationId ?? undefined } });
    if (!document || !auth.organizationId) throw new HttpError(404, "NOT_FOUND", "Document not found.");
    const visibility = await visibilityFor(auth, document);
    if (!canReadDocument(auth, document, visibility)) {
      await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "document.denied", resource: "documents", resourceId: document.id });
      throw new HttpError(404, "NOT_FOUND", "Document not found.");
    }
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "document.read", resource: "documents", resourceId: document.id, metadata: { kind: document.kind } });
    return { id: document.id, kind: document.kind, fileName: document.fileName, storageKey: document.storageKey };
  });

  app.post("/api/v1/documents", async (request) => {
    const auth = getAuth(request);
    if (!auth.organizationId) throw new HttpError(403, "TENANT_REQUIRED", "This action belongs to an organization.");
    const body = parseBody(documentSchema, request.body);
    assertStorageKey(body.storageKey);
    if (body.kind === "other") throw new HttpError(400, "VALIDATION", "Choose a document kind.");
    const placeholder = { organizationId: auth.organizationId, kind: body.kind };
    const visibility = await visibilityFor(auth, { customerId: body.customerId ?? null, policyId: body.policyId ?? null, claimId: body.claimId ?? null });
    const writeAllowed = canWriteDocument(auth, body.kind, visibility);
    if (!writeAllowed || !canReadDocument(auth, placeholder, visibility)) {
      throw new HttpError(403, "FORBIDDEN", "You cannot attach this document.");
    }
    const document = await prisma.document.create({
      data: {
        organizationId: auth.organizationId,
        kind: body.kind,
        fileName: body.fileName,
        storageKey: body.storageKey,
        customerId: body.customerId,
        policyId: body.policyId,
        claimId: body.claimId,
      },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "document.register", resource: "documents", resourceId: document.id, metadata: { kind: document.kind } });
    return { id: document.id, kind: document.kind, fileName: document.fileName };
  });

  app.post("/api/v1/documents/:id/privileged-access", async (request) => {
    const auth = getAuth(request);
    requireGrant(auth, "documents.privileged_access");
    const { id } = request.params as { id: string };
    const body = parseBody(privilegedSchema, request.body);
    const document = await prisma.document.findUnique({ where: { id } });
    if (!document) throw new HttpError(404, "NOT_FOUND", "Document not found.");
    await writeAudit({
      organizationId: document.organizationId,
      actorId: auth.userId,
      action: "document.privileged_access",
      resource: "documents",
      resourceId: document.id,
      metadata: { reason: body.reason, kind: document.kind },
    });
    return { id: document.id, kind: document.kind, fileName: document.fileName, storageKey: document.storageKey };
  });
}

async function visibilityFor(
  auth: ReturnType<typeof getAuth>,
  document: { customerId?: string | null; policyId?: string | null; claimId?: string | null },
): Promise<DocumentVisibility> {
  const actor = actorFrom(auth);
  const customerGrant = auth.grants.get("customers.view");
  const policyGrant = auth.grants.get("policies.view");
  const customerVisible = Boolean(
    document.customerId &&
      customerGrant &&
      customerGrant.scope !== "platform" &&
      (await prisma.customer.findFirst({ where: { id: document.customerId, ...customerWhere(actor, customerGrant.scopes) } })),
  );
  const policyVisible = Boolean(
    document.policyId &&
      policyGrant &&
      policyGrant.scope !== "platform" &&
      (await prisma.policy.findFirst({ where: { id: document.policyId, ...policyWhere(actor, policyGrant.scopes) } })),
  );
  const claim = document.claimId
    ? await prisma.claim.findFirst({ where: { id: document.claimId, organizationId: auth.organizationId ?? undefined } })
    : null;
  const claimInTeam = Boolean(
    claim &&
      ((claim.teamId && auth.managedTeamIds.includes(claim.teamId)) ||
        claim.agentId === auth.userId ||
        (claim.agentId && auth.teamMemberIds.includes(claim.agentId))),
  );
  return {
    customerVisible,
    policyVisible,
    claimInOrganization: Boolean(claim),
    claimAssignedToUser: claim?.assignedOfficerId === auth.userId,
    claimOwnedByAgent: claim?.agentId === auth.userId,
    claimInTeam,
  };
}

function canWriteDocument(auth: ReturnType<typeof getAuth>, kind: string, visibility: DocumentVisibility): boolean {
  if (kind === "kyc") return Boolean(auth.grants.get("customers.update")) && visibility.customerVisible;
  if (kind === "policy_schedule" || kind === "endorsement") {
    return Boolean(auth.grants.get("policies.issue_record") || auth.grants.get("policies.update")) && visibility.policyVisible;
  }
  if (kind === "claim_support") {
    const update = auth.grants.get("claims.update")?.scopes ?? [];
    const create = auth.grants.get("claims.create")?.scopes ?? [];
    if ((update.includes("organization") || create.includes("organization")) && visibility.claimInOrganization) return true;
    if (update.includes("assigned") && visibility.claimAssignedToUser) return true;
    if ((create.includes("own") || create.includes("team")) && (visibility.claimOwnedByAgent || visibility.claimInTeam)) return true;
  }
  return false;
}
