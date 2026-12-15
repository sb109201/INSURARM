import { Prisma } from "@prisma/client";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ZodType } from "zod";

export class HttpError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? "Invalid request.";
    throw new HttpError(400, "VALIDATION", message);
  }
  return result.data;
}

export function pageQuery(query: unknown): { page: number; pageSize: number } {
  const source = (query ?? {}) as { page?: string; pageSize?: string };
  const page = Math.max(1, Number(source.page ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(source.pageSize ?? 25) || 25));
  return { page, pageSize };
}

export function handleError(error: unknown, request: FastifyRequest, reply: FastifyReply): FastifyReply {
  if (error instanceof HttpError) {
    return reply.status(error.statusCode).send({ error: { code: error.code, message: error.message } });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return reply.status(409).send({ error: { code: "CONFLICT", message: "A record with that value already exists." } });
  }
  request.log.error(error);
  return reply.status(500).send({ error: { code: "INTERNAL", message: "Something went wrong." } });
}
