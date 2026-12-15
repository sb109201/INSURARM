import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { actorFrom } from "../authz/context.js";
import { getAuth, requireOrgGrant } from "../authz/guard.js";
import { maskRecord } from "../authz/merge.js";
import { customerWhere, leadWhere, quotationWhere, userWhere } from "../authz/where.js";
import { prisma } from "../db.js";
import { HttpError, pageQuery, parseBody } from "../http.js";
import { customerDto, leadDto } from "../serializers.js";
import { writeAudit } from "../services/audit.js";
import { notifyUsers } from "../services/notify.js";
import { assertActiveProduct, defaultTeamId, referenceCode } from "../services/records.js";

const leadStatuses = ["new_lead", "contacted", "requirement_captured", "quotation_sent", "proposal_submitted", "converted", "lost"] as const;

const leadSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(8).optional(),
  email: z.string().email().optional(),
  source: z.string().min(2).optional(),
  productInterest: z.string().min(2).optional(),
  followUpOn: z.coerce.date().optional(),
});

const leadPatchSchema = leadSchema.partial().extend({
  status: z.enum(leadStatuses).optional(),
  lostReason: z.string().min(2).optional(),
});

const assignSchema = z.object({ assignedToId: z.string().uuid() });

const customerSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(8).optional(),
  email: z.string().email().optional(),
  address: z.string().min(2).optional(),
  nomineeName: z.string().min(2).optional(),
  leadId: z.string().uuid().optional(),
});

const quotationSchema = z.object({
  customerId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  insurerName: z.string().min(2),
  productName: z.string().min(2),
  premiumPaise: z.number().int().positive(),
  agentId: z.string().uuid().optional(),
});

export async function registerSales(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/leads", async (request) => {
    const auth = getAuth(request);
    const view = auth.grants.get("leads.view");
    const search = auth.grants.get("leads.search");
    if ((!view || view.scope === "platform") && (!search || search.scope === "platform")) {
      throw new HttpError(403, "FORBIDDEN", "Missing permission leads.view.");
    }
    const { page, pageSize } = pageQuery(request.query);
    const query = request.query as { q?: string };
    const actor = actorFrom(auth);
    if (!view) {
      if (!query.q || query.q.trim().length < 3) {
        throw new HttpError(400, "VALIDATION", "Enter at least 3 characters to search leads.");
      }
      const q = query.q.trim();
      const data = await prisma.lead.findMany({
        where: {
          organizationId: auth.organizationId!,
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { phone: { contains: q } },
            { email: { contains: q, mode: "insensitive" } },
          ],
        },
        take: 20,
      });
      return { data: data.map((lead) => maskRecord(leadDto(lead), auth.fieldAllowlists.leads)), page: 1, pageSize: 20, total: data.length };
    }
    const where = leadWhere(actor, view.scopes);
    const [data, total] = await Promise.all([
      prisma.lead.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { createdAt: "desc" } }),
      prisma.lead.count({ where }),
    ]);
    return { data: data.map((lead) => maskRecord(leadDto(lead), auth.fieldAllowlists.leads)), page, pageSize, total };
  });

  app.post("/api/v1/leads", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "leads.create");
    const body = parseBody(leadSchema, request.body);
    const lead = await prisma.lead.create({
      data: {
        organizationId: auth.organizationId!,
        name: body.name,
        phone: body.phone,
        email: body.email?.toLowerCase(),
        source: body.source,
        productInterest: body.productInterest,
        followUpOn: body.followUpOn,
        createdById: auth.userId,
        assignedToId: grant.scope === "own" ? auth.userId : auth.userId,
        teamId: defaultTeamId(auth),
      },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "lead.create", resource: "leads", resourceId: lead.id });
    return maskRecord(leadDto(lead), auth.fieldAllowlists.leads);
  });

  app.patch("/api/v1/leads/:id", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "leads.update");
    const { id } = request.params as { id: string };
    const body = parseBody(leadPatchSchema, request.body);
    const existing = await prisma.lead.findFirst({ where: { id, ...leadWhere(actorFrom(auth), grant.scopes) } });
    if (!existing) throw new HttpError(404, "NOT_FOUND", "Lead not found.");
    const lead = await prisma.lead.update({
      where: { id },
      data: {
        name: body.name,
        phone: body.phone,
        email: body.email?.toLowerCase(),
        source: body.source,
        productInterest: body.productInterest,
        followUpOn: body.followUpOn,
        status: body.status,
        lostReason: body.lostReason,
      },
    });
    return maskRecord(leadDto(lead), auth.fieldAllowlists.leads);
  });

  app.post("/api/v1/leads/:id/assign", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "leads.assign");
    const { id } = request.params as { id: string };
    const body = parseBody(assignSchema, request.body);
    const existing = await prisma.lead.findFirst({ where: { id, ...leadWhere(actorFrom(auth), grant.scopes) } });
    if (!existing) throw new HttpError(404, "NOT_FOUND", "Lead not found.");
    const assigneeWhere = userWhere(actorFrom(auth), grant.scope === "team" ? "team" : "organization");
    const assignee = await prisma.user.findFirst({ where: { id: body.assignedToId, status: "active", ...assigneeWhere } });
    if (!assignee) throw new HttpError(400, "VALIDATION", "Choose an active employee in your scope.");
    const membership = await prisma.teamMember.findFirst({ where: { userId: assignee.id, team: { organizationId: auth.organizationId! } } });
    const lead = await prisma.lead.update({
      where: { id },
      data: { assignedToId: assignee.id, teamId: membership?.teamId ?? existing.teamId },
    });
    await notifyUsers({
      organizationId: auth.organizationId!,
      userIds: [assignee.id],
      type: "lead.assigned",
      title: "Lead assigned",
      body: `${lead.name} is now assigned to you.`,
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "lead.assign", resource: "leads", resourceId: lead.id, metadata: { assignedToId: assignee.id } });
    return maskRecord(leadDto(lead), auth.fieldAllowlists.leads);
  });

  app.get("/api/v1/customers", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "customers.view");
    const { page, pageSize } = pageQuery(request.query);
    const q = (request.query as { q?: string }).q?.trim();
    const scoped = customerWhere(actorFrom(auth), grant.scopes);
    const where = q
      ? {
          AND: [
            scoped,
            {
              OR: [
                { name: { contains: q, mode: "insensitive" as const } },
                { phone: { contains: q } },
                { email: { contains: q, mode: "insensitive" as const } },
                { customerCode: { contains: q, mode: "insensitive" as const } },
              ],
            },
          ],
        }
      : scoped;
    const [data, total] = await Promise.all([
      prisma.customer.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { createdAt: "desc" } }),
      prisma.customer.count({ where }),
    ]);
    return { data: data.map((customer) => maskRecord(customerDto(customer), auth.fieldAllowlists.customers)), page, pageSize, total };
  });

  app.post("/api/v1/customers", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "customers.create");
    const body = parseBody(customerSchema, request.body);
    let ownerId = auth.userId;
    let teamId = defaultTeamId(auth);
    if (body.leadId) {
      const leadGrant = requireOrgGrant(auth, "leads.update");
      const lead = await prisma.lead.findFirst({ where: { id: body.leadId, ...leadWhere(actorFrom(auth), leadGrant.scopes) } });
      if (!lead) throw new HttpError(404, "NOT_FOUND", "Lead not found.");
      ownerId = lead.assignedToId ?? auth.userId;
      teamId = lead.teamId ?? teamId;
      await prisma.lead.update({ where: { id: lead.id }, data: { status: "converted" } });
    }
    const customer = await prisma.customer.create({
      data: {
        organizationId: auth.organizationId!,
        customerCode: referenceCode("CUS"),
        name: body.name,
        phone: body.phone,
        email: body.email?.toLowerCase(),
        address: body.address,
        nomineeName: body.nomineeName,
        ownerId,
        teamId,
      },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "customer.create", resource: "customers", resourceId: customer.id });
    return maskRecord(customerDto(customer), auth.fieldAllowlists.customers);
  });

  app.get("/api/v1/quotations", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "quotations.view");
    const { page, pageSize } = pageQuery(request.query);
    const where = quotationWhere(actorFrom(auth), grant.scopes);
    const [data, total] = await Promise.all([
      prisma.quotation.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { createdAt: "desc" } }),
      prisma.quotation.count({ where }),
    ]);
    return { data, page, pageSize, total };
  });

  app.post("/api/v1/quotations", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "quotations.create");
    const body = parseBody(quotationSchema, request.body);
    await assertActiveProduct(auth.organizationId!, body.insurerName, body.productName);
    let agentId = auth.userId;
    if (body.agentId && body.agentId !== auth.userId) {
      if (grant.scope === "own") throw new HttpError(403, "FORBIDDEN", "You can create quotations for your own customers.");
      const assignee = await prisma.user.findFirst({
        where: { id: body.agentId, status: "active", ...userWhere(actorFrom(auth), grant.scope === "team" ? "team" : "organization") },
      });
      if (!assignee) throw new HttpError(400, "VALIDATION", "Choose an active employee in your scope.");
      agentId = assignee.id;
    }
    if (body.customerId) {
      const customer = await prisma.customer.findFirst({
        where: { id: body.customerId, ...customerWhere(actorFrom(auth), auth.grants.get("customers.view")?.scopes ?? grant.scopes) },
      });
      if (!customer) throw new HttpError(404, "NOT_FOUND", "Customer not found.");
    }
    if (body.leadId) {
      const lead = await prisma.lead.findFirst({ where: { id: body.leadId, ...leadWhere(actorFrom(auth), auth.grants.get("leads.view")?.scopes ?? ["own"]) } });
      if (!lead) throw new HttpError(404, "NOT_FOUND", "Lead not found.");
      await prisma.lead.update({ where: { id: lead.id }, data: { status: "quotation_sent" } });
    }
    const quotation = await prisma.quotation.create({
      data: {
        organizationId: auth.organizationId!,
        customerId: body.customerId,
        leadId: body.leadId,
        agentId,
        teamId: defaultTeamId(auth),
        insurerName: body.insurerName,
        productName: body.productName,
        premiumPaise: body.premiumPaise,
      },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "quotation.create", resource: "quotations", resourceId: quotation.id });
    return quotation;
  });
}
