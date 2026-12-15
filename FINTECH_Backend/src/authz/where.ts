import type { Prisma } from "@prisma/client";
import type { AccessScopeName } from "./catalog.js";
import { EMPTY_ID, type ScopeActor } from "./context.js";

type ScopeInput = AccessScopeName | readonly AccessScopeName[];

function scopesOf(scope: ScopeInput): AccessScopeName[] {
  return typeof scope === "string" ? [scope] : [...scope];
}

function org(actor: ScopeActor): { organizationId: string } {
  return { organizationId: actor.organizationId ?? EMPTY_ID };
}

function deny(): { id: string } {
  return { id: EMPTY_ID };
}

function combine<T extends Record<string, unknown>>(actor: ScopeActor, scope: ScopeInput, parts: T[]): { organizationId: string } | { id: string } | ({ organizationId: string } & T) | { organizationId: string; OR: T[] } {
  const scopes = scopesOf(scope);
  if (!actor.organizationId || (scopes.includes("platform") && scopes.length === 1)) return deny();
  if (scopes.includes("organization")) return org(actor);
  if (parts.length === 0) return deny();
  if (parts.length === 1) return { ...org(actor), ...parts[0] };
  return { ...org(actor), OR: parts };
}

export function leadWhere(actor: ScopeActor, scope: ScopeInput): Prisma.LeadWhereInput {
  const scopes = scopesOf(scope);
  const parts: Prisma.LeadWhereInput[] = [];
  if (scopes.includes("team")) {
    parts.push({
      OR: [
        { teamId: { in: actor.managedTeamIds } },
        { assignedToId: { in: actor.teamMemberIds } },
        { assignedToId: actor.userId },
        { createdById: actor.userId },
      ],
    });
  }
  if (scopes.includes("own") || scopes.includes("assigned")) {
    parts.push({ OR: [{ assignedToId: actor.userId }, { createdById: actor.userId }] });
  }
  return combine(actor, scope, parts);
}

export function userWhere(actor: ScopeActor, scope: ScopeInput): Prisma.UserWhereInput {
  const scopes = scopesOf(scope);
  if (!actor.organizationId || scopes.includes("platform") && !scopes.includes("organization") && !scopes.includes("team") && !scopes.includes("own")) {
    return deny();
  }
  const base = { ...org(actor), customerId: null };
  if (scopes.includes("organization")) return base;
  if (scopes.includes("team")) return { ...base, id: { in: [...new Set([actor.userId, ...actor.teamMemberIds])] } };
  return { ...base, id: actor.userId };
}

export function customerWhere(actor: ScopeActor, scope: ScopeInput): Prisma.CustomerWhereInput {
  const scopes = scopesOf(scope);
  const parts: Prisma.CustomerWhereInput[] = [];
  if (scopes.includes("team")) {
    parts.push({
      OR: [
        { teamId: { in: actor.managedTeamIds } },
        { ownerId: actor.userId },
        { ownerId: { in: actor.teamMemberIds } },
      ],
    });
  }
  if (scopes.includes("assigned")) {
    parts.push({
      OR: [
        { ownerId: actor.userId },
        { proposals: { some: { assignedToId: actor.userId } } },
        { claims: { some: { assignedOfficerId: actor.userId } } },
        { tickets: { some: { assigneeId: actor.userId } } },
      ],
    });
  }
  if (scopes.includes("own")) parts.push({ ownerId: actor.userId });
  return combine(actor, scope, parts);
}

export function quotationWhere(actor: ScopeActor, scope: ScopeInput): Prisma.QuotationWhereInput {
  return peopleWhere(actor, scope, "agentId");
}

export function proposalWhere(actor: ScopeActor, scope: ScopeInput): Prisma.ProposalWhereInput {
  const scopes = scopesOf(scope);
  const parts: Prisma.ProposalWhereInput[] = [];
  if (scopes.includes("team")) {
    parts.push({
      OR: [{ teamId: { in: actor.managedTeamIds } }, { agentId: actor.userId }, { agentId: { in: actor.teamMemberIds } }],
    });
  }
  if (scopes.includes("assigned")) parts.push({ assignedToId: actor.userId });
  if (scopes.includes("own")) parts.push({ agentId: actor.userId });
  return combine(actor, scope, parts);
}

export function policyWhere(actor: ScopeActor, scope: ScopeInput): Prisma.PolicyWhereInput {
  const scopes = scopesOf(scope);
  const parts: Prisma.PolicyWhereInput[] = [];
  if (scopes.includes("team")) {
    parts.push({
      OR: [
        { teamId: { in: actor.managedTeamIds } },
        { agentId: actor.userId },
        { agentId: { in: actor.teamMemberIds } },
      ],
    });
  }
  if (scopes.includes("assigned")) parts.push({ claims: { some: { assignedOfficerId: actor.userId } } });
  if (scopes.includes("own")) parts.push({ agentId: actor.userId });
  return combine(actor, scope, parts);
}

export function claimWhere(actor: ScopeActor, scope: ScopeInput): Prisma.ClaimWhereInput {
  const scopes = scopesOf(scope);
  const parts: Prisma.ClaimWhereInput[] = [];
  if (scopes.includes("team")) {
    parts.push({
      OR: [{ teamId: { in: actor.managedTeamIds } }, { agentId: actor.userId }, { agentId: { in: actor.teamMemberIds } }],
    });
  }
  if (scopes.includes("assigned")) parts.push({ assignedOfficerId: actor.userId });
  if (scopes.includes("own")) parts.push({ agentId: actor.userId });
  return combine(actor, scope, parts);
}

export function paymentWhere(actor: ScopeActor, scope: ScopeInput): Prisma.PaymentWhereInput {
  return peopleWhere(actor, scope, "agentId") as Prisma.PaymentWhereInput;
}

export function commissionWhere(actor: ScopeActor, scope: ScopeInput): Prisma.CommissionWhereInput {
  return peopleWhere(actor, scope, "agentId") as Prisma.CommissionWhereInput;
}

export function ticketWhere(actor: ScopeActor, scope: ScopeInput): Prisma.TicketWhereInput {
  const scopes = scopesOf(scope);
  const parts: Prisma.TicketWhereInput[] = [];
  if (scopes.includes("team")) {
    parts.push({
      OR: [
        { teamId: { in: actor.managedTeamIds } },
        { agentId: actor.userId },
        { assigneeId: actor.userId },
        { agentId: { in: actor.teamMemberIds } },
      ],
    });
  }
  if (scopes.includes("assigned")) parts.push({ assigneeId: actor.userId });
  if (scopes.includes("own")) {
    parts.push({ OR: [{ agentId: actor.userId }, { assigneeId: actor.userId }, { openedById: actor.userId }] });
  }
  return combine(actor, scope, parts);
}

function peopleWhere(actor: ScopeActor, scope: ScopeInput, agentField: "agentId"): Prisma.QuotationWhereInput {
  const scopes = scopesOf(scope);
  const parts: Prisma.QuotationWhereInput[] = [];
  if (scopes.includes("team")) {
    parts.push({
      OR: [{ teamId: { in: actor.managedTeamIds } }, { [agentField]: actor.userId }, { [agentField]: { in: actor.teamMemberIds } }],
    });
  }
  if (scopes.includes("own") || scopes.includes("assigned")) parts.push({ [agentField]: actor.userId });
  return combine(actor, scope, parts);
}
