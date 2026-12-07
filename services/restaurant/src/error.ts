import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (error && typeof error === "object" && "type" in error && error.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "INVALID_JSON", message: "Request body contains invalid JSON", requestId: res.locals.requestId } });
  }
  if (error instanceof ZodError) {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid request", details: error.issues, requestId: res.locals.requestId } });
  }
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: { code: error.code, message: error.message, requestId: res.locals.requestId } });
  }
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  const status = code === "P1001" || code === "P1002" || code === "P1008" ? 503 : code === "P2002" ? 409 : code === "P2025" ? 404 : 500;
  const message = status === 503 ? "A required service is temporarily unavailable" : status === 409 ? "A record with these details already exists" : status === 404 ? "The requested record was not found" : "An unexpected error occurred";
  console.error(JSON.stringify({ level: "error", service: "restaurant", requestId: res.locals.requestId, error: error instanceof Error ? error.message : String(error) }));
  return res.status(status).json({ error: { code: status === 503 ? "SERVICE_UNAVAILABLE" : status === 409 ? "DUPLICATE_RESOURCE" : status === 404 ? "NOT_FOUND" : "INTERNAL_ERROR", message, requestId: res.locals.requestId } });
}
