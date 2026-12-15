import type { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ACCESS_SCOPES, KNOWN_FIELDS, PERMISSIONS, type AccessScopeName } from "../authz/catalog.js";
import { actorFrom } from "../authz/context.js";
import { getAuth, requireOrgGrant } from "../authz/guard.js";
import { userWhere } from "../authz/where.js";
import { prisma } from "../db.js";
import { HttpError, pageQuery, parseBody } from "../http.js";
import { writeAudit } from "../services/audit.js";
import { hashPassword } from "../services/passwords.js";
import { assertGrantAllowed, assertUsersManageRemains } from "../services/roles.js";

const employeeSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  phone: z.string().min(8).optional(),
  roleKeys: z.array(z.string().min(2)).min(1),
  teamId: z.string().uuid().optional(),
});

const roleAssignSchema = z.object({
  roleKeys: z.array(z.string().min(2)).min(1),
});

const statusSchema = z.object({
  status: z.enum(["active", "disabled"]),
});

const roleSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]+$/),
  name: z.string().min(2),
  description: z.string().min(2),
});

const grantsSchema = z.object({
  grants: z.array(z.object({ code: z.string(), scope: z.enum(ACCESS_SCOPES) })).min(1),
  fieldAllowlists: z.record(z.array(z.string())).optional(),
});

const teamSchema = z.object({
  name: z.string().min(2),
  managerId: z.string().uuid().optional(),
  memberIds: z.array(z.string().uuid()).optional(),
});

const productSchema = z.object({
  insurerName: z.string().min(2),
  productName: z.string().min(2),
  category: z.string().min(2),
  active: z.boolean().optional(),
});

const settingsSchema = z.object({
  name: z.string().min(2).optional(),
  settings: z.record(z.unknown()).optional(),
});

const portalSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
});

async function rolesInOrg(organizationId: string, roleKeys: string[]) {
  if (roleKeys.includes("super_admin") || roleKeys.includes("customer")) {
    throw new HttpError(400, "VALIDATION", "Assign the customer role from portal access, and keep platform administration separate.");
  }
  const roles = await prisma.role.findMany({ where: { organizationId, key: { in: roleKeys } } });
  if (roles.length !== new Set(roleKeys).size) {
    throw new HttpError(400, "VALIDATION", "Choose roles that belong to this organization.");
  }
  return roles;
}

async function assertAdminCoverage(organizationId: string, userId: string, nextRoleIds: string[]): Promise<void> {
  const nextHasAdmin = await prisma.rolePermission.findFirst({
    where: { roleId: { in: nextRoleIds }, permission: { code: "users.manage" } },
  });
  if (nextHasAdmin) return;
  const currentlyAdmin = await prisma.userRole.findFirst({
    where: { userId, role: { rolePermissions: { some: { permission: { code: "users.manage" } } } } },
  });
  if (!currentlyAdmin) return;
  const others = await prisma.userRole.count({
    where: {
      userId: { not: userId },
      user: { organizationId, status: "active" },
      role: { rolePermissions: { some: { permission: { code: "users.manage" } } } },
    },
  });
  if (others === 0) {
    throw new HttpError(409, "LOCKOUT", "The organization needs at least one active user who can manage users.");
  }
}

export async function registerDirectory(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/organization", async (request) => {
    const auth = getAuth(request);
    if (!auth.organizationId) throw new HttpError(403, "TENANT_REQUIRED", "This action belongs to an organization.");
    const organization = await prisma.organization.findUnique({ where: { id: auth.organizationId } });
    if (!organization) throw new HttpError(404, "NOT_FOUND", "Organization not found.");
    const canManage = auth.grants.get("settings.manage")?.scope === "organization";
    return {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      status: organization.status,
      ...(canManage ? { settings: organization.settings, subscriptionPlan: organization.subscriptionPlan, subscriptionStatus: organization.subscriptionStatus } : {}),
    };
  });

  app.patch("/api/v1/organization", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "settings.manage");
    const body = parseBody(settingsSchema, request.body);
    const organization = await prisma.organization.update({
      where: { id: auth.organizationId! },
      data: { name: body.name, settings: body.settings as Prisma.InputJsonValue | undefined },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "organization.update", resource: "organizations", resourceId: organization.id });
    return organization;
  });

  app.get("/api/v1/users", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "users.view");
    const { page, pageSize } = pageQuery(request.query);
    const where = userWhere(actorFrom(auth), grant.scopes);
    const [data, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          status: true,
          userRoles: { select: { role: { select: { key: true, name: true } } } },
        },
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { name: "asc" },
      }),
      prisma.user.count({ where }),
    ]);
    return {
      data: data.map((user) => ({ ...user, roles: user.userRoles.map((item) => item.role.key), userRoles: undefined })),
      page,
      pageSize,
      total,
    };
  });

  app.post("/api/v1/users", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "users.manage");
    const body = parseBody(employeeSchema, request.body);
    const roles = await rolesInOrg(auth.organizationId!, body.roleKeys);
    if (body.teamId) {
      const team = await prisma.team.findFirst({ where: { id: body.teamId, organizationId: auth.organizationId! } });
      if (!team) throw new HttpError(400, "VALIDATION", "Choose a team in this organization.");
    }
    const user = await prisma.user.create({
      data: {
        organizationId: auth.organizationId!,
        name: body.name,
        email: body.email.toLowerCase(),
        phone: body.phone,
        passwordHash: await hashPassword(body.password),
        userRoles: { create: roles.map((role) => ({ roleId: role.id })) },
        teamMemberships: body.teamId ? { create: { teamId: body.teamId } } : undefined,
      },
      select: { id: true, name: true, email: true, status: true },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "user.create", resource: "users", resourceId: user.id, metadata: { roleKeys: body.roleKeys } });
    return { ...user, roles: body.roleKeys };
  });

  app.put("/api/v1/users/:id/roles", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "users.manage");
    const { id } = request.params as { id: string };
    const body = parseBody(roleAssignSchema, request.body);
    const employee = await prisma.user.findFirst({ where: { id, organizationId: auth.organizationId!, customerId: null } });
    if (!employee) throw new HttpError(404, "NOT_FOUND", "Employee not found.");
    const roles = await rolesInOrg(auth.organizationId!, body.roleKeys);
    await assertAdminCoverage(auth.organizationId!, id, roles.map((role) => role.id));
    await prisma.$transaction([
      prisma.userRole.deleteMany({ where: { userId: id } }),
      prisma.userRole.createMany({ data: roles.map((role) => ({ userId: id, roleId: role.id })) }),
    ]);
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "user.roles_update", resource: "users", resourceId: id, metadata: { roleKeys: body.roleKeys } });
    return { id, roles: body.roleKeys };
  });

  app.patch("/api/v1/users/:id", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "users.manage");
    const { id } = request.params as { id: string };
    const body = parseBody(statusSchema, request.body);
    const employee = await prisma.user.findFirst({ where: { id, organizationId: auth.organizationId!, customerId: null } });
    if (!employee) throw new HttpError(404, "NOT_FOUND", "Employee not found.");
    if (body.status === "disabled") await assertAdminCoverage(auth.organizationId!, id, []);
    const user = await prisma.user.update({ where: { id }, data: { status: body.status }, select: { id: true, status: true } });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "user.status_update", resource: "users", resourceId: id, metadata: body });
    return user;
  });

  app.get("/api/v1/permissions", async (request) => {
    const auth = getAuth(request);
    if (!auth.grants.has("roles.view") && !auth.grants.has("roles.manage")) {
      throw new HttpError(403, "FORBIDDEN", "Missing permission roles.view.");
    }
    return { data: PERMISSIONS.filter((permission) => permission.audience === "tenant" || permission.audience === "portal") };
  });

  app.get("/api/v1/roles", async (request) => {
    const auth = getAuth(request);
    if (!auth.grants.has("roles.view") && !auth.grants.has("roles.manage")) {
      throw new HttpError(403, "FORBIDDEN", "Missing permission roles.view.");
    }
    if (!auth.organizationId) throw new HttpError(403, "TENANT_REQUIRED", "This action belongs to an organization.");
    const roles = await prisma.role.findMany({
      where: { organizationId: auth.organizationId },
      include: {
        rolePermissions: { include: { permission: true } },
        fieldPolicies: true,
      },
      orderBy: { name: "asc" },
    });
    return {
      data: roles.map((role) => ({
        id: role.id,
        key: role.key,
        name: role.name,
        description: role.description,
        grants: role.rolePermissions.map((grant) => ({ code: grant.permission.code, scope: grant.scope })),
        fieldAllowlists: groupFields(role.fieldPolicies),
      })),
    };
  });

  app.post("/api/v1/roles", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "roles.manage");
    const body = parseBody(roleSchema, request.body);
    if (body.key === "super_admin" || body.key === "customer") {
      throw new HttpError(400, "VALIDATION", "Choose a different role key.");
    }
    const role = await prisma.role.create({
      data: {
        organizationId: auth.organizationId!,
        key: body.key,
        name: body.name,
        description: body.description,
      },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "role.create", resource: "roles", resourceId: role.id, metadata: { key: role.key } });
    return role;
  });

  app.put("/api/v1/roles/:id/grants", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "roles.manage");
    const { id } = request.params as { id: string };
    const body = parseBody(grantsSchema, request.body);
    const role = await prisma.role.findFirst({ where: { id, organizationId: auth.organizationId! } });
    if (!role) throw new HttpError(404, "NOT_FOUND", "Role not found.");
    const permissions = await prisma.permission.findMany({ where: { code: { in: body.grants.map((grant) => grant.code) } } });
    const byCode = new Map(permissions.map((permission) => [permission.code, permission]));
    for (const grant of body.grants) {
      if (!byCode.has(grant.code)) throw new HttpError(400, "VALIDATION", `Unknown permission ${grant.code}.`);
      assertGrantAllowed(role.key, grant.code, grant.scope as AccessScopeName);
    }
    if (body.fieldAllowlists) {
      for (const [resource, fields] of Object.entries(body.fieldAllowlists)) {
        const known = KNOWN_FIELDS[resource];
        if (!known) throw new HttpError(400, "VALIDATION", `Unknown field resource ${resource}.`);
        for (const field of fields) {
          if (!known.includes(field)) throw new HttpError(400, "VALIDATION", `Unknown field ${resource}.${field}.`);
        }
      }
    }
    await assertUsersManageRemains(auth.organizationId!, role.id, body.grants.map((grant) => grant.code));
    await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      await tx.rolePermission.createMany({
        data: body.grants.map((grant) => ({
          roleId: role.id,
          permissionId: byCode.get(grant.code)!.id,
          scope: grant.scope,
        })),
      });
      if (body.fieldAllowlists) {
        await tx.fieldPolicy.deleteMany({ where: { roleId: role.id } });
        const rows = Object.entries(body.fieldAllowlists).flatMap(([resource, fields]) =>
          fields.map((field) => ({ roleId: role.id, resource, field })),
        );
        if (rows.length > 0) await tx.fieldPolicy.createMany({ data: rows });
      }
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "role.grants_update", resource: "roles", resourceId: role.id });
    return { id: role.id, grants: body.grants };
  });

  app.get("/api/v1/teams", async (request) => {
    const auth = getAuth(request);
    const manage = auth.grants.get("teams.manage");
    const view = auth.grants.get("users.view");
    const grant = manage ?? view;
    if (!grant || grant.scope === "platform" || !auth.organizationId) {
      throw new HttpError(403, "FORBIDDEN", "Missing permission users.view.");
    }
    const where: Prisma.TeamWhereInput = { organizationId: auth.organizationId };
    if (!grant.scopes.includes("organization") && grant.scopes.includes("team")) where.id = { in: auth.managedTeamIds };
    const data = await prisma.team.findMany({
      where,
      include: { members: { select: { userId: true } }, manager: { select: { id: true, name: true } } },
    });
    return { data };
  });

  app.post("/api/v1/teams", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "teams.manage");
    const body = parseBody(teamSchema, request.body);
    const team = await prisma.team.create({
      data: {
        organizationId: auth.organizationId!,
        name: body.name,
        managerId: body.managerId,
        members: body.memberIds ? { create: body.memberIds.map((userId) => ({ userId })) } : undefined,
      },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "team.create", resource: "teams", resourceId: team.id });
    return team;
  });

  app.get("/api/v1/products", async (request) => {
    const auth = getAuth(request);
    if (!auth.organizationId) throw new HttpError(403, "TENANT_REQUIRED", "This action belongs to an organization.");
    if (!auth.grants.has("products.manage") && !auth.grants.has("quotations.view") && !auth.grants.has("quotations.create")) {
      throw new HttpError(403, "FORBIDDEN", "Missing permission products.manage.");
    }
    const data = await prisma.insuranceProduct.findMany({ where: { organizationId: auth.organizationId }, orderBy: { insurerName: "asc" } });
    return { data };
  });

  app.post("/api/v1/products", async (request) => {
    const auth = getAuth(request);
    requireOrgGrant(auth, "products.manage");
    const body = parseBody(productSchema, request.body);
    const product = await prisma.insuranceProduct.create({
      data: { organizationId: auth.organizationId!, ...body, active: body.active ?? true },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "product.create", resource: "products", resourceId: product.id });
    return product;
  });

  app.post("/api/v1/customers/:id/portal-access", async (request) => {
    const auth = getAuth(request);
    const grant = requireOrgGrant(auth, "customers.portal_invite");
    const { id } = request.params as { id: string };
    const body = parseBody(portalSchema, request.body);
    const { customerWhere } = await import("../authz/where.js");
    const customer = await prisma.customer.findFirst({ where: { id, ...customerWhere(actorFrom(auth), grant.scopes) } });
    if (!customer) throw new HttpError(404, "NOT_FOUND", "Customer not found.");
    const existing = await prisma.user.findFirst({ where: { customerId: customer.id } });
    if (existing) throw new HttpError(409, "CONFLICT", "This customer already has portal access.");
    const role = await prisma.role.findFirst({ where: { organizationId: auth.organizationId!, key: "customer" } });
    if (!role) throw new HttpError(409, "CONFLICT", "The customer role is not configured for this organization.");
    const user = await prisma.user.create({
      data: {
        organizationId: auth.organizationId!,
        customerId: customer.id,
        name: body.name,
        email: body.email.toLowerCase(),
        passwordHash: await hashPassword(body.password),
        userRoles: { create: { roleId: role.id } },
      },
      select: { id: true, email: true, customerId: true },
    });
    await writeAudit({ organizationId: auth.organizationId, actorId: auth.userId, action: "customer.portal_invite", resource: "customers", resourceId: customer.id });
    return user;
  });
}

function groupFields(policies: { resource: string; field: string }[]): Record<string, string[]> {
  const grouped: Record<string, string[]> = {};
  for (const policy of policies) {
    grouped[policy.resource] ??= [];
    grouped[policy.resource].push(policy.field);
  }
  return grouped;
}
