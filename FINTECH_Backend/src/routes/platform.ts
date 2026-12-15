import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getAuth, requirePlatformGrant } from "../authz/guard.js";
import { prisma } from "../db.js";
import { HttpError, parseBody } from "../http.js";
import { writeAudit } from "../services/audit.js";
import { hashPassword } from "../services/passwords.js";
import { cloneTemplateRoles } from "../services/roles.js";

const organizationSchema = z.object({
  name: z.string().min(2),
  slug: z.string().regex(/^[a-z0-9-]+$/, "Use a lowercase slug."),
  subscriptionPlan: z.string().min(2).optional(),
});

const subscriptionSchema = z.object({
  subscriptionStatus: z.enum(["trialing", "active", "past_due", "canceled"]).optional(),
  subscriptionPlan: z.string().min(2).optional(),
  status: z.enum(["active", "suspended"]).optional(),
});

const adminSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
});

const integrationSchema = z.object({
  provider: z.string().min(2),
  status: z.string().min(2),
  configRef: z.string().min(2).optional(),
});

export async function registerPlatform(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/platform/health", async (request) => {
    const auth = getAuth(request);
    requirePlatformGrant(auth, "platform.health_view");
    await prisma.$queryRaw`SELECT 1`;
    return {
      database: "up",
      uptimeSeconds: Math.round(process.uptime()),
    };
  });

  app.get("/api/v1/organizations", async (request) => {
    const auth = getAuth(request);
    requirePlatformGrant(auth, "organizations.manage");
    const organizations = await prisma.organization.findMany({ orderBy: { createdAt: "desc" } });
    return { data: organizations };
  });

  app.post("/api/v1/organizations", async (request) => {
    const auth = getAuth(request);
    requirePlatformGrant(auth, "organizations.manage");
    const body = parseBody(organizationSchema, request.body);
    const organization = await prisma.organization.create({
      data: {
        name: body.name,
        slug: body.slug,
        subscriptionPlan: body.subscriptionPlan ?? "starter",
      },
    });
    await cloneTemplateRoles(organization.id);
    await writeAudit({
      actorId: auth.userId,
      action: "organization.create",
      resource: "organizations",
      resourceId: organization.id,
      metadata: { slug: organization.slug },
    });
    return organization;
  });

  app.patch("/api/v1/organizations/:id", async (request) => {
    const auth = getAuth(request);
    requirePlatformGrant(auth, "subscriptions.manage");
    const { id } = request.params as { id: string };
    const body = parseBody(subscriptionSchema, request.body);
    const existing = await prisma.organization.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "NOT_FOUND", "Organization not found.");
    const organization = await prisma.organization.update({ where: { id }, data: body });
    await writeAudit({
      actorId: auth.userId,
      organizationId: id,
      action: "organization.subscription_update",
      resource: "organizations",
      resourceId: id,
      metadata: body,
    });
    return organization;
  });

  app.post("/api/v1/organizations/:id/admins", async (request) => {
    const auth = getAuth(request);
    requirePlatformGrant(auth, "platform.users.manage");
    const { id } = request.params as { id: string };
    const body = parseBody(adminSchema, request.body);
    const role = await prisma.role.findFirst({ where: { organizationId: id, key: "org_admin" } });
    if (!role) throw new HttpError(404, "NOT_FOUND", "Organization not found.");
    const user = await prisma.user.create({
      data: {
        organizationId: id,
        name: body.name,
        email: body.email.toLowerCase(),
        passwordHash: await hashPassword(body.password),
        userRoles: { create: { roleId: role.id } },
      },
      select: { id: true, name: true, email: true, organizationId: true, status: true },
    });
    await writeAudit({
      actorId: auth.userId,
      organizationId: id,
      action: "user.create_org_admin",
      resource: "users",
      resourceId: user.id,
    });
    return user;
  });

  app.get("/api/v1/platform/integrations", async (request) => {
    const auth = getAuth(request);
    requirePlatformGrant(auth, "integrations.manage");
    const data = await prisma.integration.findMany({ where: { organizationId: null }, orderBy: { provider: "asc" } });
    return { data };
  });

  app.post("/api/v1/platform/integrations", async (request) => {
    const auth = getAuth(request);
    requirePlatformGrant(auth, "integrations.manage");
    const body = parseBody(integrationSchema, request.body);
    const integration = await prisma.integration.create({
      data: { provider: body.provider, status: body.status, configRef: body.configRef },
    });
    await writeAudit({
      actorId: auth.userId,
      action: "integration.configure",
      resource: "integrations",
      resourceId: integration.id,
      metadata: { provider: body.provider, status: body.status, configRef: body.configRef ?? null },
    });
    return integration;
  });

  app.get("/api/v1/platform/audit", async (request) => {
    const auth = getAuth(request);
    requirePlatformGrant(auth, "platform.audit_view");
    const data = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
    return { data };
  });
}
