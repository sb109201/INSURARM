import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getAuth } from "../authz/guard.js";
import { prisma } from "../db.js";
import { parseBody, HttpError } from "../http.js";
import { writeAudit } from "../services/audit.js";
import { verifyPassword } from "../services/passwords.js";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export async function registerLogin(app: FastifyInstance): Promise<void> {
  app.post("/api/v1/auth/login", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
    const body = parseBody(loginSchema, request.body);
    const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    const valid = user ? await verifyPassword(body.password, user.passwordHash) : false;
    if (!user || user.status !== "active" || !valid) {
      throw new HttpError(401, "UNAUTHORIZED", "Email or password is incorrect.");
    }
    const token = await reply.jwtSign({ sub: user.id }, { expiresIn: "8h" });
    await writeAudit({
      organizationId: user.organizationId,
      actorId: user.id,
      action: "auth.login",
      resource: "users",
      resourceId: user.id,
    });
    return { token, tokenType: "Bearer", expiresIn: "8h" };
  });
}

export async function registerSession(app: FastifyInstance): Promise<void> {
  app.get("/api/v1/auth/me", async (request) => {
    const auth = getAuth(request);
    return {
      user: {
        id: auth.userId,
        email: auth.email,
        name: auth.name,
        organizationId: auth.organizationId,
        customerId: auth.customerId,
      },
      roles: auth.roleKeys,
      grants: [...auth.grants.values()],
      fieldAllowlists: auth.fieldAllowlists,
    };
  });
}
