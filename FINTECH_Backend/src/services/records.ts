import { prisma } from "../db.js";
import type { AuthContext } from "../authz/context.js";
import { HttpError } from "../http.js";

export function defaultTeamId(auth: AuthContext): string | null {
  return auth.memberTeamIds[0] ?? auth.managedTeamIds[0] ?? null;
}

export function referenceCode(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

export async function assertActiveProduct(organizationId: string, insurerName: string, productName: string): Promise<void> {
  const activeCount = await prisma.insuranceProduct.count({ where: { organizationId, active: true } });
  if (activeCount === 0) return;
  const match = await prisma.insuranceProduct.findFirst({
    where: { organizationId, insurerName, productName, active: true },
  });
  if (!match) {
    throw new HttpError(400, "VALIDATION", "Choose an active insurer product configured for this organization.");
  }
}

export function renewalCutoff(days = 45): Date {
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() + days);
  return cutoff;
}

export function endOfToday(): Date {
  const end = new Date();
  end.setUTCHours(23, 59, 59, 999);
  return end;
}
