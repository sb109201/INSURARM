import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { actorFrom } from "../authz/context.js";
import { getAuth, requireOrgGrant } from "../authz/guard.js";
import { maskRecord } from "../authz/merge.js";
import { commissionWhere, paymentWhere, policyWhere } from "../authz/where.js";
import { prisma } from "../db.js";
import { HttpError, pageQuery, parseBody } from "../http.js";
import { paymentDto } from "../serializers.js";
import { writeAudit } from "../services/audit.js";

const paymentSchema = z.object({
  policyId: z.string().uuid(),
  amountPaise: z.number().int().positive(),
  reference: z.string().min(2).optional(),
  paidAt: z.coerce.date().optional(),
});

const refundSchema = paymentSchema.extend({
  failureReason: z.string().min(2).optional(),
});

const commissionSchema = z.object({
  policyId: z.string().uuid(),
  amountPaise: z.number().int().positive(),
  status: z.enum(["eligible", "payable", "received", "paid"]).optional(),
});

const commissionStatusSchema = z.object({
  status: z.enum(["eligible", "payable", "received", "paid"]),
});

export async function registerFinance(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/payments", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "payments.view");
    const { page, pageSize } = pageQuery(request.query);
    const where = paymentWhere(actorFrom(auth), grant.scopes);
    const [data, total] = await Promise.all([
      prisma.payment.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { createdAt: "desc" } }),
      prisma.payment.count({ where }),
    ]);
    return { data: data.map((payment) => maskRecord(paymentDto(payment), auth.fieldAllowlists.payments)), page, pageSize, total };
  });

  app.post("/api/v1/payments", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "payments.record");
    const body = parseBody(paymentSchema, request.body);
    const policy = await prisma.policy.findFirst({ where: { id: body.policyId, organizationId: auth.organizationId! } });
    if (!policy) throw new HttpError(404, "NOT_FOUND", "Policy not found.");
    const payment = await prisma.payment.create({
      data: {
        organizationId: auth.organizationId!,
        policyId: policy.id,
        customerId: policy.customerId,
        agentId: policy.agentId,
        teamId: policy.teamId,
        kind: "premium",
        status: "collected",
        amountPaise: body.amountPaise,
        reference: body.reference,
        paidAt: body.paidAt ?? new Date(),
      },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "payment.record", resource: "payments", resourceId: payment.id, metadata: { kind: "premium" } });
    return paymentDto(payment);
  });

  app.post("/api/v1/refunds", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "payments.refund");
    const body = parseBody(refundSchema, request.body);
    const policy = await prisma.policy.findFirst({ where: { id: body.policyId, organizationId: auth.organizationId! } });
    if (!policy) throw new HttpError(404, "NOT_FOUND", "Policy not found.");
    const payment = await prisma.payment.create({
      data: {
        organizationId: auth.organizationId!,
        policyId: policy.id,
        customerId: policy.customerId,
        agentId: policy.agentId,
        teamId: policy.teamId,
        kind: "refund",
        status: "refunded",
        amountPaise: body.amountPaise,
        reference: body.reference,
        failureReason: body.failureReason,
        paidAt: body.paidAt ?? new Date(),
      },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "payment.refund", resource: "payments", resourceId: payment.id, metadata: { kind: "refund" } });
    return paymentDto(payment);
  });

  app.post("/api/v1/payments/:id/reconcile", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "payments.reconcile");
    const { id } = request.params as { id: string };
    const payment = await prisma.payment.findFirst({ where: { id, ...paymentWhere(actorFrom(auth), grant.scopes) } });
    if (!payment) throw new HttpError(404, "NOT_FOUND", "Payment not found.");
    if (payment.kind !== "premium") throw new HttpError(409, "CONFLICT", "Reconcile customer premium payments. Commission is a separate record.");
    const updated = await prisma.payment.update({ where: { id }, data: { status: "reconciled", reconciledAt: new Date() } });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "payment.reconcile", resource: "payments", resourceId: id });
    return paymentDto(updated);
  });

  app.get("/api/v1/commissions", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "commissions.view");
    const { page, pageSize } = pageQuery(request.query);
    const where = commissionWhere(actorFrom(auth), grant.scopes);
    const [data, total] = await Promise.all([
      prisma.commission.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { createdAt: "desc" } }),
      prisma.commission.count({ where }),
    ]);
    return { data, page, pageSize, total };
  });

  app.post("/api/v1/commissions", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "commissions.manage");
    const body = parseBody(commissionSchema, request.body);
    const policy = await prisma.policy.findFirst({ where: { id: body.policyId, ...policyWhere(actorFrom(auth), "organization") } });
    if (!policy) throw new HttpError(404, "NOT_FOUND", "Policy not found.");
    const commission = await prisma.commission.create({
      data: {
        organizationId: auth.organizationId!,
        policyId: policy.id,
        agentId: policy.agentId,
        teamId: policy.teamId,
        amountPaise: body.amountPaise,
        status: body.status ?? "eligible",
      },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "commission.create", resource: "commissions", resourceId: commission.id });
    return commission;
  });

  app.patch("/api/v1/commissions/:id", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "commissions.manage");
    const { id } = request.params as { id: string };
    const body = parseBody(commissionStatusSchema, request.body);
    const existing = await prisma.commission.findFirst({ where: { id, ...commissionWhere(actorFrom(auth), grant.scopes) } });
    if (!existing) throw new HttpError(404, "NOT_FOUND", "Commission not found.");
    const commission = await prisma.commission.update({ where: { id }, data: { status: body.status } });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "commission.status", resource: "commissions", resourceId: id, metadata: body });
    return commission;
  });
}
