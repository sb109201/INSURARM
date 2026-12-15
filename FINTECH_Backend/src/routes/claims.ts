import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { actorFrom } from "../authz/context.js";
import { getAuth, requireOrgGrant } from "../authz/guard.js";
import { maskRecord } from "../authz/merge.js";
import { claimWhere, policyWhere } from "../authz/where.js";
import { CLAIM_STATUSES, CLAIM_TRANSITIONS, canTransition, type ClaimStatusName } from "../domain/status.js";
import { prisma } from "../db.js";
import { HttpError, pageQuery, parseBody } from "../http.js";
import { claimDto } from "../serializers.js";
import { writeAudit } from "../services/audit.js";
import { notifyUsers } from "../services/notify.js";
import { referenceCode } from "../services/records.js";

const createSchema = z.object({
  policyId: z.string().uuid().optional(),
  policyNumber: z.string().min(3).optional(),
});

const updateSchema = z.object({
  assignedOfficerId: z.string().uuid().nullable().optional(),
});

const statusSchema = z.object({
  status: z.enum(CLAIM_STATUSES),
  settlementPaise: z.number().int().nonnegative().optional(),
  rejectionReason: z.string().min(2).optional(),
});

export async function registerClaims(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/claims", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "claims.view");
    const { page, pageSize } = pageQuery(request.query);
    const status = (request.query as { status?: string }).status;
    const where = { ...claimWhere(actorFrom(auth), grant.scopes), ...(status ? { status: status as ClaimStatusName } : {}) };
    const [data, total] = await Promise.all([
      prisma.claim.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { createdAt: "desc" } }),
      prisma.claim.count({ where }),
    ]);
    return { data: data.map((claim) => maskRecord(claimDto(claim), auth.fieldAllowlists.claims)), page, pageSize, total };
  });

  app.post("/api/v1/claims", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "claims.create");
    const body = parseBody(createSchema, request.body);
    if (!body.policyId && !body.policyNumber) throw new HttpError(400, "VALIDATION", "Provide a policy id or policy number.");
    const policy = grant.scopes.includes("organization")
      ? await prisma.policy.findFirst({
          where: {
            organizationId: auth.organizationId!,
            ...(body.policyId ? { id: body.policyId } : { policyNumber: body.policyNumber }),
          },
        })
      : await prisma.policy.findFirst({
          where: {
            ...(body.policyId ? { id: body.policyId } : { policyNumber: body.policyNumber }),
            ...policyWhere(actorFrom(auth), grant.scopes),
          },
        });
    if (!policy) throw new HttpError(404, "NOT_FOUND", "Policy not found.");
    const claim = await prisma.claim.create({
      data: {
        organizationId: auth.organizationId!,
        policyId: policy.id,
        customerId: policy.customerId,
        agentId: policy.agentId,
        teamId: policy.teamId,
        claimNumber: referenceCode("CLM"),
        status: "initiated",
        assignedOfficerId: grant.scopes.includes("organization") ? auth.userId : null,
      },
    });
    await notifyUsers({
      organizationId: auth.organizationId!,
      userIds: [policy.agentId],
      type: "claim.registered",
      title: "Claim registered",
      body: `Claim ${claim.claimNumber} was registered.`,
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "claim.create", resource: "claims", resourceId: claim.id });
    return maskRecord(claimDto(claim), auth.fieldAllowlists.claims);
  });

  app.patch("/api/v1/claims/:id", async (request) => {
    const auth = getAuth(request);
    const view = requireOrgGrant(auth, "claims.view");
    const update = requireOrgGrant(auth, "claims.update");
    const { id } = request.params as { id: string };
    const body = parseBody(updateSchema, request.body);
    const claim = await prisma.claim.findFirst({ where: { id, ...claimWhere(actorFrom(auth), view.scopes) } });
    if (!claim) throw new HttpError(404, "NOT_FOUND", "Claim not found.");
    const managesQueue = update.scopes.includes("organization") || update.scopes.includes("team");
    if (!managesQueue && body.assignedOfficerId && body.assignedOfficerId !== auth.userId) {
      throw new HttpError(403, "FORBIDDEN", "You can take a claim from the queue by assigning it to yourself.");
    }
    if (!managesQueue && claim.assignedOfficerId && claim.assignedOfficerId !== auth.userId) {
      throw new HttpError(403, "FORBIDDEN", "This claim is assigned to another officer.");
    }
    const updated = await prisma.claim.update({ where: { id }, data: { assignedOfficerId: body.assignedOfficerId } });
    await notifyUsers({
      organizationId: auth.organizationId!,
      userIds: [body.assignedOfficerId],
      type: "claim.assigned",
      title: "Claim assigned",
      body: `Claim ${updated.claimNumber} is assigned to you.`,
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "claim.assign", resource: "claims", resourceId: id });
    return maskRecord(claimDto(updated), auth.fieldAllowlists.claims);
  });

  app.post("/api/v1/claims/:id/status", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "claims.review");
    const { id } = request.params as { id: string };
    const body = parseBody(statusSchema, request.body);
    const where = { id, ...claimWhere(actorFrom(auth), grant.scopes) };
    const claim = await prisma.claim.findFirst({ where });
    if (!claim) throw new HttpError(404, "NOT_FOUND", "Claim not found.");
    if (!canTransition(CLAIM_TRANSITIONS, claim.status, body.status)) {
      throw new HttpError(409, "INVALID_STATUS", `A claim in status ${claim.status} cannot move to ${body.status}.`);
    }
    if (body.status === "settled" && body.settlementPaise == null) {
      throw new HttpError(400, "VALIDATION", "Settlement amount is required.");
    }
    if (body.status === "rejected" && !body.rejectionReason) {
      throw new HttpError(400, "VALIDATION", "A rejection reason is required.");
    }
    const updated = await prisma.claim.update({
      where: { id },
      data: {
        status: body.status,
        settlementPaise: body.settlementPaise ?? claim.settlementPaise,
        rejectionReason: body.rejectionReason ?? claim.rejectionReason,
      },
    });
    await notifyUsers({
      organizationId: auth.organizationId!,
      userIds: [claim.agentId],
      type: "claim.status",
      title: "Claim updated",
      body: `Claim ${claim.claimNumber} is now ${body.status}.`,
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "claim.status", resource: "claims", resourceId: id, metadata: { status: body.status } });
    return maskRecord(claimDto(updated), auth.fieldAllowlists.claims);
  });
}
