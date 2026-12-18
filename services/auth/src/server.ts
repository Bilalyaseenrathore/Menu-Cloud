import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import crypto from "node:crypto";
import bcrypt from "bcrypt";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { z } from "zod";
import { PrismaClient, UserRole } from "../generated/client";
import { errorHandler, HttpError } from "./error";
import { isConfiguredSecret } from "./securityConfig";

export const app = express();
const prisma = new PrismaClient();
app.set("trust proxy", process.env.TRUST_PROXY ?? "loopback");
const jwtSecret = process.env.JWT_SECRET;
if (!isConfiguredSecret(jwtSecret)) throw new Error("JWT_SECRET must be a non-placeholder value of at least 32 characters");
const jwtSecretValue = jwtSecret;
const jwtExpiresIn = process.env.JWT_EXPIRES_IN ?? "1h";
const expiry = /^([1-9]\d*)(s|m|h|d)$/.exec(jwtExpiresIn);
const durationSeconds = expiry ? Number(expiry[1]) * ({ s: 1, m: 60, h: 3600, d: 86400 }[expiry[2] as "s" | "m" | "h" | "d"]) : 0;
if (!expiry || !Number.isSafeInteger(durationSeconds) || durationSeconds > 86400) {
  throw new Error("JWT_EXPIRES_IN must be a positive duration no longer than 24h, such as 15m or 1h");
}

app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",").map((s) => s.trim()) ?? "http://localhost:5173", credentials: true }));
app.use(helmet());
app.use((_req, res, next) => {
  const requestId = crypto.randomUUID();
  res.locals.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
});
app.use(express.json({ limit: "32kb" }));

export interface AuthRequest extends Request {
  admin?: { id: string; email: string; role: UserRole };
}

export function authenticate(req: AuthRequest, _res: Response, next: NextFunction) {
  const token = req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.slice(7)
    : null;
  if (!token) return next(new HttpError(401, "UNAUTHENTICATED", "A bearer token is required"));
  try {
    const payload = jwt.verify(token, jwtSecretValue, { algorithms: ["HS256"] }) as JwtPayload;
    if (payload.type !== "admin" || typeof payload.sub !== "string") throw new Error();
    if (!Object.values(UserRole).includes(payload.role as UserRole)) throw new Error();
    const role = payload.role as UserRole;
    req.admin = { id: payload.sub, email: typeof payload.email === "string" ? payload.email : "", role };
    next();
  } catch {
    next(new HttpError(401, "INVALID_TOKEN", "The access token is invalid or expired"));
  }
}

app.get("/health", (_req, res) => res.json({ status: "ok", service: "auth" }));

function requirePlatformAdmin(req: AuthRequest, _res: Response, next: NextFunction) {
  if (req.admin?.role !== UserRole.SUPER_ADMIN) return next(new HttpError(403, "FORBIDDEN", "Super administrator access is required"));
  next();
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: {
    code: "RATE_LIMITED",
    message: "Too many sign-in attempts. Try again later.",
    requestId: res.locals.requestId,
  } }),
});

app.post("/api/auth/session", loginLimiter, async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const admin = await prisma.adminUser.findUnique({ where: { email: input.email } });
    if (!admin?.isActive || !(await bcrypt.compare(input.password, admin.passwordHash))) {
      throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
    }
    const token = jwt.sign(
      { type: "admin", role: admin.role, email: admin.email },
      jwtSecretValue,
      { subject: admin.id, expiresIn: jwtExpiresIn as jwt.SignOptions["expiresIn"] },
    );
    res.json({ accessToken: token, expiresIn: jwtExpiresIn, admin: { id: admin.id, email: admin.email, role: admin.role, displayName: admin.displayName } });
  } catch (error) {
    next(error);
  }
});

app.get("/api/auth/session", authenticate, async (req: AuthRequest, res, next) => {
  try {
    if (!req.admin) throw new HttpError(401, "UNAUTHENTICATED", "A bearer token is required");
    const admin = await prisma.adminUser.findUnique({ where: { id: req.admin.id } });
    if (!admin?.isActive) throw new HttpError(401, "INACTIVE_ADMIN", "Administrator account is inactive");
    res.json({ admin: { id: admin.id, email: admin.email, role: admin.role, displayName: admin.displayName } });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/auth/session", authenticate, (_req, res) => {
  res.status(204).end();
});

app.post("/api/auth/owner-invitations", authenticate, requirePlatformAdmin, async (req: AuthRequest, res, next) => {
  try {
    const input = z.object({
      email: z.string().trim().toLowerCase().email().max(254),
      tenantName: z.string().trim().min(2).max(160),
      expiresInHours: z.coerce.number().int().min(1).max(720).default(168),
    }).parse(req.body);
    if (await prisma.adminUser.findUnique({ where: { email: input.email } })) {
      throw new HttpError(409, "ACCOUNT_EXISTS", "An account already exists for this email address");
    }
    const rawToken = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const invitation = await prisma.ownerInvitation.create({
      data: {
        email: input.email,
        tenantName: input.tenantName,
        tokenHash,
        invitedByAdminId: req.admin!.id,
        expiresAt: new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000),
      },
    });
    res.status(201).json({ id: invitation.id, email: invitation.email, tenantName: invitation.tenantName, expiresAt: invitation.expiresAt, invitationToken: rawToken });
  } catch (error) { next(error); }
});

app.post("/api/auth/register-owner", async (req, res, next) => {
  try {
    const input = z.object({
      invitationToken: z.string().min(32).max(128),
      password: z.string().min(12).max(128),
      displayName: z.string().trim().min(2).max(160),
    }).parse(req.body);
    const tokenHash = crypto.createHash("sha256").update(input.invitationToken).digest("hex");
    const invitation = await prisma.ownerInvitation.findUnique({ where: { tokenHash } });
    if (!invitation || invitation.acceptedAt || invitation.expiresAt <= new Date()) {
      throw new HttpError(400, "INVITATION_INVALID", "This invitation is invalid, expired, or already used");
    }
    const user = await prisma.$transaction(async (tx) => {
      const current = await tx.ownerInvitation.findUnique({ where: { id: invitation.id } });
      if (!current || current.acceptedAt || current.expiresAt <= new Date()) {
        throw new HttpError(400, "INVITATION_INVALID", "This invitation is invalid, expired, or already used");
      }
      const created = await tx.adminUser.create({
        data: { email: invitation.email, passwordHash: await bcrypt.hash(input.password, 12), role: UserRole.OWNER, displayName: input.displayName },
      });
      await tx.ownerInvitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } });
      return created;
    });
    const accessToken = jwt.sign(
      { type: "admin", role: user.role, email: user.email },
      jwtSecretValue,
      { subject: user.id, expiresIn: jwtExpiresIn as jwt.SignOptions["expiresIn"] },
    );
    res.status(201).json({
      accessToken,
      expiresIn: jwtExpiresIn,
      admin: { id: user.id, email: user.email, role: user.role, displayName: user.displayName },
      tenantName: invitation.tenantName,
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return next(new HttpError(409, "ACCOUNT_EXISTS", "An account already exists for this email address"));
    }
    next(error);
  }
});

app.use((_req, _res, next) => next(new HttpError(404, "NOT_FOUND", "Route was not found")));
app.use(errorHandler);

const port = Number(process.env.AUTH_PORT ?? 3001);
export const server = process.env.NODE_ENV === "test" ? null : app.listen(port, () => console.log(`Auth service listening on ${port}`));
