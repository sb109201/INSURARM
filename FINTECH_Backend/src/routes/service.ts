import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { actorFrom } from "../authz/context.js";
import { getAuth, requireOrgGrant } from "../authz/guard.js";
import { customerWhere, ticketWhere } from "../authz/where.js";
import { prisma } from "../db.js";
import { HttpError, pageQuery, parseBody } from "../http.js";
import { writeAudit } from "../services/audit.js";
import { notifyUsers } from "../services/notify.js";

const ticketStatuses = ["open", "assigned", "in_progress", "resolved", "closed"] as const;

const ticketSchema = z.object({
  customerId: z.string().uuid(),
  policyId: z.string().uuid().optional(),
  department: z.string().min(2),
  subject: z.string().min(2),
  description: z.string().min(2),
});

const ticketPatchSchema = z.object({
  status: z.enum(ticketStatuses).optional(),
  assigneeId: z.string().uuid().optional(),
  department: z.string().min(2).optional(),
});

export async function registerService(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/tickets", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "tickets.view");
    const { page, pageSize } = pageQuery(request.query);
    const where = ticketWhere(actorFrom(auth), grant.scopes);
    const [data, total] = await Promise.all([
      prisma.ticket.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { createdAt: "desc" } }),
      prisma.ticket.count({ where }),
    ]);
    return { data, page, pageSize, total };
  });

  app.post("/api/v1/tickets", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "tickets.create");
    const body = parseBody(ticketSchema, request.body);
    const customerScopes = auth.grants.get("customers.view")?.scopes ?? grant.scopes;
    const customer = await prisma.customer.findFirst({
      where: { id: body.customerId, ...customerWhere(actorFrom(auth), customerScopes) },
    });
    if (!customer) throw new HttpError(404, "NOT_FOUND", "Customer not found.");
    const ticket = await prisma.ticket.create({
      data: {
        organizationId: auth.organizationId!,
        customerId: customer.id,
        policyId: body.policyId,
        openedById: auth.userId,
        agentId: customer.ownerId,
        teamId: customer.teamId,
        department: body.department,
        subject: body.subject,
        description: body.description,
      },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "ticket.create", resource: "tickets", resourceId: ticket.id });
    return ticket;
  });

  app.patch("/api/v1/tickets/:id", async (request) => {
    const auth = getAuth(request);
    const { id } = request.params as { id: string };
    const body = parseBody(ticketPatchSchema, request.body);
    const view = requireOrgGrant(auth, "tickets.view");
    const ticket = await prisma.ticket.findFirst({ where: { id, ...ticketWhere(actorFrom(auth), view.scopes) } });
    if (!ticket) throw new HttpError(404, "NOT_FOUND", "Ticket not found.");
    if (body.assigneeId) requireOrgGrant(auth, "tickets.assign");
    if (body.status || body.department) requireOrgGrant(auth, "tickets.update");
    const updated = await prisma.ticket.update({
      where: { id },
      data: {
        status: body.assigneeId && !body.status ? "assigned" : body.status,
        assigneeId: body.assigneeId,
        department: body.department,
      },
    });
    await notifyUsers({
      organizationId: auth.organizationId!,
      userIds: [body.assigneeId, updated.status === "closed" || updated.status === "resolved" ? ticket.openedById : null],
      type: "ticket.updated",
      title: "Service ticket updated",
      body: `${updated.subject} is now ${updated.status}.`,
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "ticket.update", resource: "tickets", resourceId: id, metadata: { status: updated.status } });
    return updated;
  });

  app.get("/api/v1/notifications", async (request) => {
    const auth = getAuth(request);
    const data = await prisma.notification.findMany({
      where: { userId: auth.userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return { data };
  });

  app.post("/api/v1/notifications/:id/read", async (request) => {
    const auth = getAuth(request);
    const { id } = request.params as { id: string };
    const notification = await prisma.notification.findFirst({ where: { id, userId: auth.userId } });
    if (!notification) throw new HttpError(404, "NOT_FOUND", "Notification not found.");
    return prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
  });
}
