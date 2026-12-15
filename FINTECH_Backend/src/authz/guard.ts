import type { FastifyReply, FastifyRequest } from "fastify";
import { HttpError } from "../http.js";
import type { AccessScopeName } from "./catalog.js";
import type { AuthContext } from "./context.js";
import type { MergedGrant } from "./merge.js";

export function getAuth(request: FastifyRequest): AuthContext {
  if (!request.auth) throw new HttpError(401, "UNAUTHORIZED", "Login required.");
  return request.auth;
}

export function requireGrant(auth: AuthContext, code: string): MergedGrant {
  const grant = auth.grants.get(code);
  if (!grant) throw new HttpError(403, "FORBIDDEN", `Missing permission ${code}.`);
  return grant;
}

export function requireOrgGrant(auth: AuthContext, code: string): MergedGrant & { scope: Exclude<AccessScopeName, "platform"> } {
  const grant = requireGrant(auth, code);
  if (!auth.organizationId) {
    throw new HttpError(403, "TENANT_REQUIRED", "This action belongs to an organization.");
  }
  if (grant.scope === "platform") {
    throw new HttpError(403, "FORBIDDEN", "Platform access does not include organization records.");
  }
  return grant as MergedGrant & { scope: Exclude<AccessScopeName, "platform"> };
}

export function requirePlatformGrant(auth: AuthContext, code: string): MergedGrant {
  const grant = requireGrant(auth, code);
  if (grant.scope !== "platform") {
    throw new HttpError(403, "FORBIDDEN", "This action is limited to platform administration.");
  }
  return grant;
}

export function requirePortalGrant(auth: AuthContext, code: string): void {
  requireGrant(auth, code);
  if (!auth.customerId || !auth.organizationId) {
    throw new HttpError(403, "PORTAL_ONLY", "This action is for a policyholder account.");
  }
}

export function sendError(error: unknown, reply: FastifyReply): FastifyReply {
  if (error instanceof HttpError) {
    return reply.status(error.statusCode).send({ error: { code: error.code, message: error.message } });
  }
  throw error;
}
