import { prisma } from "../db.js";

export async function notifyUsers(input: {
  organizationId: string;
  userIds: Array<string | null | undefined>;
  type: string;
  title: string;
  body: string;
}): Promise<void> {
  const userIds = [...new Set(input.userIds.filter((id): id is string => Boolean(id)))];
  if (userIds.length === 0) return;
  await prisma.notification.createMany({
    data: userIds.map((userId) => ({
      organizationId: input.organizationId,
      userId,
      type: input.type,
      title: input.title,
      body: input.body,
    })),
  });
}

export async function userIdsByRoleKey(organizationId: string, roleKey: string): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: {
      organizationId,
      status: "active",
      userRoles: { some: { role: { key: roleKey, organizationId } } },
    },
    select: { id: true },
  });
  return users.map((user) => user.id);
}
