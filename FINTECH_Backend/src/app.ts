import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import type { AuthContext } from "./authz/context.js";
import { loadAuthContext } from "./authz/load.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { HttpError, handleError } from "./http.js";
import { registerClaims } from "./routes/claims.js";
import { registerDirectory } from "./routes/directory.js";
import { registerFinance } from "./routes/finance.js";
import { registerInsights } from "./routes/insights.js";
import { registerLogin, registerSession } from "./routes/auth.js";
import { registerPipeline } from "./routes/pipeline.js";
import { registerPlatform } from "./routes/platform.js";
import { registerPortal } from "./routes/portal.js";
import { registerSales } from "./routes/sales.js";
import { registerService } from "./routes/service.js";

declare module "fastify" {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}

export async function buildApp() {
  const app = Fastify({ logger: true });
  await app.register(cors, { origin: config.corsOrigin });
  await app.register(jwt, { secret: config.jwtSecret });
  await app.register(rateLimit, { global: false });
  app.setErrorHandler(handleError);

  app.get("/health", async (_request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: "ok" };
    } catch {
      return reply.status(503).send({ status: "unavailable" });
    }
  });

  await registerLogin(app);

  await app.register(async (protectedApp) => {
    protectedApp.addHook("onRequest", async (request) => {
      try {
        const payload = await request.jwtVerify<{ sub: string }>();
        request.auth = await loadAuthContext(payload.sub);
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(401, "UNAUTHORIZED", "Login required.");
      }
    });
    await registerSession(protectedApp);
    await registerPlatform(protectedApp);
    await registerDirectory(protectedApp);
    await registerSales(protectedApp);
    await registerPipeline(protectedApp);
    await registerClaims(protectedApp);
    await registerFinance(protectedApp);
    await registerService(protectedApp);
    await registerInsights(protectedApp);
    await registerPortal(protectedApp);
  });

  return app;
}
