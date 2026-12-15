import { HttpError } from "../http.js";
import { prisma } from "../db.js";
import type { AccessScopeName } from "./catalog.js";
import type { AuthContext } from "./context.js";
import { mergeAccess } from "./merge.js";

export async function loadAuthContext(userId: string): Promise<AuthContext> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      userRoles: {
        include: {
          role: {
            include: {
              rolePermissions: { include: { permission: true } },
              fieldPolicies: true,
            },
          },
        },
      },
    },
  });

  if (!user || user.status !== "active") {
    throw new HttpError(401, "UNAUTHORIZED", "Login required.");
  }

  const [managedTeams, memberships] = await Promise.all([
    prisma.team.findMany({
      where: { managerId: user.id },
      select: { id: true, members: { select: { userId: true } } },
    }),
    prisma.teamMember.findMany({ where: { userId: user.id }, select: { teamId: true } }),
  ]);

  const access = mergeAccess(
    user.userRoles.map((membership) => ({
      key: membership.role.key,
      grants: membership.role.rolePermissions.map((grant) => ({
        code: grant.permission.code,
        scope: grant.scope as AccessScopeName,
        resource: grant.permission.resource,
      })),
      fieldPolicies: membership.role.fieldPolicies.map((policy) => ({
        resource: policy.resource,
        field: policy.field,
      })),
    })),
  );

  return {
    userId: user.id,
    organizationId: user.organizationId,
    customerId: user.customerId,
    email: user.email,
    name: user.name,
    roleKeys: access.roleKeys,
    grants: access.grants,
    fieldAllowlists: access.fieldAllowlists,
    managedTeamIds: managedTeams.map((team) => team.id),
    memberTeamIds: memberships.map((membership) => membership.teamId),
    teamMemberIds: [...new Set(managedTeams.flatMap((team) => team.members.map((member) => member.userId)))],
  };
}
