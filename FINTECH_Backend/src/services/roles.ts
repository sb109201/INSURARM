import { prisma } from "../db.js";
import { permissionDefinition, ROLE_TEMPLATE_BY_KEY, type AccessScopeName, type RoleTemplate } from "../authz/catalog.js";
import { HttpError } from "../http.js";

export async function cloneTemplateRoles(organizationId: string): Promise<void> {
  const templates = await prisma.role.findMany({
    where: { isTemplate: true, key: { not: "super_admin" } },
    include: { rolePermissions: true, fieldPolicies: true },
  });

  for (const template of templates) {
    const role = await prisma.role.create({
      data: {
        organizationId,
        key: template.key,
        name: template.name,
        description: template.description,
        isTemplate: false,
      },
    });
    if (template.rolePermissions.length > 0) {
      await prisma.rolePermission.createMany({
        data: template.rolePermissions.map((grant) => ({
          roleId: role.id,
          permissionId: grant.permissionId,
          scope: grant.scope,
        })),
      });
    }
    if (template.fieldPolicies.length > 0) {
      await prisma.fieldPolicy.createMany({
        data: template.fieldPolicies.map((policy) => ({
          roleId: role.id,
          resource: policy.resource,
          field: policy.field,
        })),
      });
    }
  }
}

export function assertGrantAllowed(roleKey: string, code: string, scope: AccessScopeName): void {
  const permission = permissionDefinition(code);
  if (!permission) throw new HttpError(400, "VALIDATION", `Unknown permission ${code}.`);
  if (permission.audience === "break_glass") {
    throw new HttpError(403, "FORBIDDEN", "Privileged document access cannot be granted from role settings.");
  }
  if (permission.audience === "platform" || scope === "platform") {
    throw new HttpError(403, "FORBIDDEN", "Platform permissions stay on the platform role.");
  }
  if (roleKey === "customer" && permission.audience !== "portal") {
    throw new HttpError(400, "VALIDATION", "The customer role can only receive portal permissions.");
  }
  if (roleKey !== "customer" && permission.audience === "portal") {
    throw new HttpError(400, "VALIDATION", "Portal permissions belong on the customer role.");
  }
}

export async function assertUsersManageRemains(organizationId: string, roleId: string, nextCodes: string[]): Promise<void> {
  if (nextCodes.includes("users.manage")) return;
  const roleStillNeeded = await prisma.rolePermission.findFirst({
    where: { roleId, permission: { code: "users.manage" } },
  });
  if (!roleStillNeeded) return;
  const otherAdmins = await prisma.userRole.count({
    where: {
      roleId: { not: roleId },
      user: { organizationId, status: "active" },
      role: {
        organizationId,
        rolePermissions: { some: { permission: { code: "users.manage" } } },
      },
    },
  });
  if (otherAdmins === 0) {
    throw new HttpError(409, "LOCKOUT", "The organization needs at least one active user who can manage users.");
  }
}

export function templateByKey(key: string): RoleTemplate {
  const template = ROLE_TEMPLATE_BY_KEY.get(key);
  if (!template) throw new HttpError(404, "NOT_FOUND", "Role template not found.");
  return template;
}
