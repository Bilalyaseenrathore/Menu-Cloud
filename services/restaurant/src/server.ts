import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import jwt, { type JwtPayload } from "jsonwebtoken";
import crypto from "node:crypto";
import { z } from "zod";
import { PaymentStatus, PrismaClient, SubscriptionStatus, TenantMemberRole } from "../generated/client";
import { errorHandler, HttpError } from "./error";

export const app = express();
const prisma = new PrismaClient();
const jwtSecret = process.env.JWT_SECRET;
const internalToken = process.env.INTERNAL_SERVICE_TOKEN;
const placeholderSecretPattern = /(?:replace[-_ ]?with|change[-_ ]?me|set[-_ ]?me|placeholder)/i;
export function isConfiguredSecret(value: string | undefined): value is string {
  return Boolean(value && value.length >= 32 && !placeholderSecretPattern.test(value));
}
if (!isConfiguredSecret(jwtSecret)) throw new Error("JWT_SECRET must be a non-placeholder value of at least 32 characters");
if (!isConfiguredSecret(internalToken)) throw new Error("INTERNAL_SERVICE_TOKEN must be a non-placeholder value of at least 32 characters");
const jwtSecretValue = jwtSecret;
const internalTokenValue = internalToken;
const menuServiceUrl = process.env.MENU_SERVICE_URL ?? "http://localhost:3003";

app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",").map((s) => s.trim()) ?? "http://localhost:5173" }));
app.use(helmet());
app.use((_req, res, next) => {
  const requestId = crypto.randomUUID();
  res.locals.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
});
app.use(express.json({ limit: "32kb" }));

interface AuthRequest extends Request {
  admin?: { id: string; email: string; role: "SUPER_ADMIN" | "OWNER" | "TEAM_MEMBER" };
}

function authenticate(req: AuthRequest, _res: Response, next: NextFunction) {
  const token = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : null;
  if (!token) return next(new HttpError(401, "UNAUTHENTICATED", "A bearer token is required"));
  try {
    const payload = jwt.verify(token, jwtSecretValue, { algorithms: ["HS256"] }) as JwtPayload;
    if (payload.type !== "admin" || typeof payload.sub !== "string") throw new Error();
    if (payload.role !== "SUPER_ADMIN" && payload.role !== "OWNER" && payload.role !== "TEAM_MEMBER") throw new Error();
    const role = payload.role;
    req.admin = { id: payload.sub, email: typeof payload.email === "string" ? payload.email : "", role };
    next();
  } catch {
    next(new HttpError(401, "INVALID_TOKEN", "The access token is invalid or expired"));
  }
}

function requireInternal(req: Request, _res: Response, next: NextFunction) {
  if (req.headers["x-internal-token"] !== internalTokenValue) {
    return next(new HttpError(403, "FORBIDDEN", "Internal service authentication failed"));
  }
  next();
}

const slugSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and hyphens");
const restaurantSchema = z.object({
  name: z.string().trim().min(2).max(160),
  slug: slugSchema.optional(),
  contactEmail: z.string().email().max(254).nullable().optional(),
});
const restaurantUpdateSchema = restaurantSchema.partial().extend({
  status: z.enum(["ACTIVE", "SUSPENDED", "ARCHIVED"]).optional(),
});
const subscriptionSchema = z.object({
  planCode: z.string().trim().min(2).max(40),
  status: z.enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"]),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable().optional(),
}).superRefine((value, ctx) => {
  if (value.endsAt && value.endsAt <= value.startsAt) ctx.addIssue({ code: "custom", path: ["endsAt"], message: "endsAt must be after startsAt" });
});
const subscriptionUpdateSchema = z.object({
  planCode: z.string().trim().min(2).max(40).optional(),
  status: z.enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"]).optional(),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().nullable().optional(),
});
const idParam = z.object({ restaurantId: z.string().uuid() });
const slugParam = z.object({ slug: slugSchema });

function isPlatformAdmin(req: AuthRequest) {
  return req.admin?.role === "SUPER_ADMIN";
}

async function requireRestaurantMembership(req: AuthRequest, restaurantId: string, roles: TenantMemberRole[] = [TenantMemberRole.OWNER, TenantMemberRole.MANAGER, TenantMemberRole.EDITOR]) {
  if (isPlatformAdmin(req)) return null;
  const member = await prisma.tenantMember.findFirst({
    where: { userId: req.admin!.id, role: { in: roles }, tenantAccount: { restaurants: { some: { id: restaurantId } } } },
    select: { id: true, tenantAccountId: true, role: true },
  });
  if (!member) throw new HttpError(403, "FORBIDDEN", "You do not have access to this restaurant");
  return member;
}

async function currentTenant(req: AuthRequest) {
  const membership = await prisma.tenantMember.findFirst({
    where: { userId: req.admin!.id },
    include: { tenantAccount: true },
  });
  if (!membership) throw new HttpError(404, "TENANT_NOT_FOUND", "Your restaurant workspace has not been set up");
  return membership;
}

function eligibleTenantSubscription(subscription?: { status: SubscriptionStatus; periodStartsAt: Date; periodEndsAt: Date | null }) {
  const now = new Date();
  return Boolean(subscription &&
    (subscription.status === SubscriptionStatus.ACTIVE || subscription.status === SubscriptionStatus.TRIALING) &&
    subscription.periodStartsAt <= now &&
    (!subscription.periodEndsAt || subscription.periodEndsAt > now));
}

function serializePlan<T extends { monthlyPriceMinor: bigint | null }>(plan: T) {
  return { ...plan, monthlyPriceMinor: plan.monthlyPriceMinor == null ? null : Number(plan.monthlyPriceMinor) };
}

function serializeTenantSubscription<T extends { plan: { monthlyPriceMinor: bigint | null } }>(subscription: T) {
  return { ...subscription, plan: serializePlan(subscription.plan) };
}

app.get("/health", (_req, res) => res.json({ status: "ok", service: "restaurant" }));

const planSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500),
  maxRestaurants: z.number().int().min(0).nullable(),
  maxMenusPerRestaurant: z.number().int().min(0).nullable(),
  maxMenuItemsPerRestaurant: z.number().int().min(0).nullable(),
  maxHistoryVersions: z.number().int().min(0).nullable(),
  trialDays: z.number().int().min(0).max(365),
  features: z.record(z.string(), z.boolean()),
  monthlyPriceMinor: z.number().int().min(0).nullable().optional(),
  currency: z.string().trim().toUpperCase().length(3).nullable().optional(),
  isActive: z.boolean().default(true),
});

app.get("/api/plans", authenticate, async (_req: AuthRequest, res, next) => {
  try {
    const items = await prisma.planDefinition.findMany({ where: { isActive: true }, orderBy: { monthlyPriceMinor: "asc" } });
    res.json({ items: items.map(serializePlan) });
  } catch (error) { next(error); }
});

app.post("/api/plans", authenticate, async (req: AuthRequest, res, next) => {
  if (!isPlatformAdmin(req)) return next(new HttpError(403, "FORBIDDEN", "Platform administrator access is required"));
  try {
    const input = planSchema.parse(req.body);
    const plan = await prisma.planDefinition.create({ data: { ...input, monthlyPriceMinor: input.monthlyPriceMinor == null ? null : BigInt(input.monthlyPriceMinor) } });
    res.status(201).json(serializePlan(plan));
  } catch (error) { next(error); }
});

app.patch("/api/plans/:planId", authenticate, async (req: AuthRequest, res, next) => {
  if (!isPlatformAdmin(req)) return next(new HttpError(403, "FORBIDDEN", "Platform administrator access is required"));
  try {
    const planId = z.string().uuid().parse(req.params.planId);
    const input = planSchema.partial().parse(req.body);
    const plan = await prisma.planDefinition.update({
      where: { id: planId },
      data: { ...input, ...(input.monthlyPriceMinor !== undefined ? { monthlyPriceMinor: input.monthlyPriceMinor == null ? null : BigInt(input.monthlyPriceMinor) } : {}) },
    });
    res.json(serializePlan(plan));
  } catch (error) { next(error); }
});

app.post("/api/tenant-account", authenticate, async (req: AuthRequest, res, next) => {
  if (req.admin?.role !== "OWNER") return next(new HttpError(403, "FORBIDDEN", "Restaurant owner access is required"));
  try {
    const input = z.object({ name: z.string().trim().min(2).max(160), planCode: z.string().trim().toUpperCase().default("FREE") }).parse(req.body);
    const existing = await prisma.tenantMember.findFirst({ where: { userId: req.admin!.id } });
    if (existing) throw new HttpError(409, "TENANT_ALREADY_CONFIGURED", "This account already belongs to a restaurant workspace");
    const plan = await prisma.planDefinition.findUnique({ where: { code: input.planCode } });
    if (!plan?.isActive) throw new HttpError(400, "PLAN_UNAVAILABLE", "The selected plan is unavailable");
    const now = new Date();
    const isFree = plan.code === "FREE";
    const trialEndsAt = !isFree && plan.trialDays > 0 ? new Date(now.getTime() + plan.trialDays * 86400000) : null;
    const account = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenantAccount.create({ data: { ownerUserId: req.admin!.id, name: input.name } });
      await tx.tenantMember.create({ data: { tenantAccountId: tenant.id, userId: req.admin!.id, role: TenantMemberRole.OWNER } });
      await tx.tenantSubscription.create({
        data: {
          tenantAccountId: tenant.id,
          planId: plan.id,
          status: trialEndsAt ? SubscriptionStatus.TRIALING : SubscriptionStatus.ACTIVE,
          paymentStatus: isFree ? PaymentStatus.NOT_REQUIRED : PaymentStatus.PENDING,
          periodStartsAt: now,
          periodEndsAt: trialEndsAt,
          trialEndsAt,
        },
      });
      return tenant;
    });
    res.status(201).json({ ...account, plan: serializePlan(plan), trialEndsAt });
  } catch (error) { next(error); }
});

app.get("/api/tenant-account", authenticate, async (req: AuthRequest, res, next) => {
  if (req.admin?.role !== "OWNER") return next(new HttpError(403, "FORBIDDEN", "Restaurant owner access is required"));
  try {
    const member = await currentTenant(req);
    const [restaurantCount, current] = await Promise.all([
      prisma.restaurant.count({ where: { tenantAccountId: member.tenantAccountId } }),
      prisma.tenantSubscription.findFirst({
        where: { tenantAccountId: member.tenantAccountId, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE] } },
        orderBy: { createdAt: "desc" },
        include: { plan: true },
      }),
    ]);
    const plan = current?.plan;
    res.json({
      tenant: member.tenantAccount,
      role: member.role,
      subscription: current ? serializeTenantSubscription(current) : null,
      usage: {
        restaurants: restaurantCount,
        restaurantsLimit: plan?.maxRestaurants ?? null,
        menusPerRestaurantLimit: plan?.maxMenusPerRestaurant ?? null,
        menuItemsPerRestaurantLimit: plan?.maxMenuItemsPerRestaurant ?? null,
        historyVersionsLimit: plan?.maxHistoryVersions ?? null,
      },
    });
  } catch (error) { next(error); }
});

app.get("/api/tenant-subscriptions", authenticate, async (req: AuthRequest, res, next) => {
  if (req.admin?.role !== "OWNER") return next(new HttpError(403, "FORBIDDEN", "Restaurant owner access is required"));
  try {
    const member = await currentTenant(req);
    const items = await prisma.tenantSubscription.findMany({
      where: { tenantAccountId: member.tenantAccountId },
      orderBy: { createdAt: "desc" },
      include: { plan: true },
    });
    res.json({ items: items.map(serializeTenantSubscription) });
  } catch (error) { next(error); }
});

app.get("/api/tenant-members", authenticate, async (req: AuthRequest, res, next) => {
  if (req.admin?.role !== "OWNER") return next(new HttpError(403, "FORBIDDEN", "Restaurant owner access is required"));
  try {
    const member = await currentTenant(req);
    if (member.role !== TenantMemberRole.OWNER && member.role !== TenantMemberRole.MANAGER) throw new HttpError(403, "FORBIDDEN", "Your restaurant role cannot manage team members");
    const items = await prisma.tenantMember.findMany({
      where: { tenantAccountId: member.tenantAccountId },
      orderBy: { createdAt: "asc" },
    });
    res.json({ items });
  } catch (error) { next(error); }
});

app.post("/api/tenant-invitations", authenticate, async (req: AuthRequest, res, next) => {
  if (req.admin?.role !== "OWNER") return next(new HttpError(403, "FORBIDDEN", "Restaurant owner access is required"));
  try {
    const input = z.object({
      email: z.string().trim().toLowerCase().email().max(254),
      role: z.enum(["MANAGER", "EDITOR"]),
    }).parse(req.body);
    const member = await currentTenant(req);
    if (member.role === TenantMemberRole.EDITOR || (member.role === TenantMemberRole.MANAGER && input.role !== "EDITOR")) {
      throw new HttpError(403, "FORBIDDEN", "Your restaurant role cannot invite this member");
    }
    if (input.email === req.admin!.email.toLowerCase()) throw new HttpError(409, "MEMBER_EXISTS", "You already belong to this workspace");
    const rawToken = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const invitation = await prisma.tenantInvitation.create({
      data: {
        tenantAccountId: member.tenantAccountId,
        email: input.email,
        role: input.role,
        tokenHash,
        invitedByUserId: req.admin!.id,
        expiresAt: new Date(Date.now() + 7 * 86400000),
      },
    });
    res.status(201).json({ id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt, invitationToken: rawToken });
  } catch (error) { next(error); }
});

app.post("/api/tenant-invitations/accept", authenticate, async (req: AuthRequest, res, next) => {
  if (req.admin?.role !== "OWNER" && req.admin?.role !== "TEAM_MEMBER") return next(new HttpError(403, "FORBIDDEN", "Restaurant user access is required"));
  try {
    const { invitationToken } = z.object({ invitationToken: z.string().min(32).max(128) }).parse(req.body);
    const tokenHash = crypto.createHash("sha256").update(invitationToken).digest("hex");
    const invitation = await prisma.tenantInvitation.findUnique({ where: { tokenHash } });
    if (!invitation || invitation.acceptedAt || invitation.expiresAt <= new Date() || invitation.email.toLowerCase() !== req.admin!.email.toLowerCase()) {
      throw new HttpError(400, "INVITATION_INVALID", "This team invitation is invalid, expired, or belongs to another account");
    }
    await prisma.$transaction(async (tx) => {
      const current = await tx.tenantInvitation.findUnique({ where: { id: invitation.id } });
      if (!current || current.acceptedAt || current.expiresAt <= new Date()) {
        throw new HttpError(400, "INVITATION_INVALID", "This team invitation is invalid, expired, or already used");
      }
      await tx.tenantMember.create({ data: { tenantAccountId: current.tenantAccountId, userId: req.admin!.id, role: current.role } });
      await tx.tenantInvitation.update({ where: { id: current.id }, data: { acceptedAt: new Date() } });
    });
    res.status(201).json({ accepted: true });
  } catch (error) { next(error); }
});

app.delete("/api/tenant-members/:memberId", authenticate, async (req: AuthRequest, res, next) => {
  if (req.admin?.role !== "OWNER") return next(new HttpError(403, "FORBIDDEN", "Restaurant owner access is required"));
  try {
    const memberId = z.string().uuid().parse(req.params.memberId);
    const current = await currentTenant(req);
    if (current.role !== TenantMemberRole.OWNER) throw new HttpError(403, "FORBIDDEN", "Only the workspace owner can remove team members");
    const target = await prisma.tenantMember.findFirst({ where: { id: memberId, tenantAccountId: current.tenantAccountId } });
    if (!target) throw new HttpError(404, "MEMBER_NOT_FOUND", "Team member was not found");
    if (target.role === TenantMemberRole.OWNER) throw new HttpError(409, "OWNER_REQUIRED", "Workspace ownership cannot be removed through this action");
    await prisma.tenantMember.delete({ where: { id: target.id } });
    res.status(204).end();
  } catch (error) { next(error); }
});

app.post("/api/tenant-subscriptions", authenticate, async (req: AuthRequest, res, next) => {
  if (req.admin?.role !== "OWNER") return next(new HttpError(403, "FORBIDDEN", "Restaurant owner access is required"));
  try {
    const input = z.object({ planCode: z.string().trim().toUpperCase() }).parse(req.body);
    const member = await currentTenant(req);
    if (member.role !== TenantMemberRole.OWNER) throw new HttpError(403, "FORBIDDEN", "Only the workspace owner can change plans");
    const plan = await prisma.planDefinition.findUnique({ where: { code: input.planCode } });
    if (!plan?.isActive) throw new HttpError(400, "PLAN_UNAVAILABLE", "The selected plan is unavailable");
    const current = await prisma.tenantSubscription.findFirst({
      where: { tenantAccountId: member.tenantAccountId, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE] } },
      orderBy: { createdAt: "desc" },
      include: { plan: true },
    });
    if (current?.planId === plan.id) throw new HttpError(409, "PLAN_UNCHANGED", "This plan is already selected");
    const isFree = plan.code === "FREE";
    if (!isFree && current && current.status !== SubscriptionStatus.TRIALING) {
      throw new HttpError(503, "BILLING_UNCONFIGURED", "Paid plan changes require a configured payment provider; no billing change was made");
    }
    if (!isFree && !current && (await prisma.tenantSubscription.count({ where: { tenantAccountId: member.tenantAccountId, trialEndsAt: { not: null } } })) > 0) {
      throw new HttpError(409, "TRIAL_ALREADY_USED", "A trial has already been used for this workspace");
    }
    const now = new Date();
    const trialEndsAt = !isFree && plan.trialDays > 0 ? new Date(now.getTime() + plan.trialDays * 86400000) : null;
    const created = await prisma.$transaction(async (tx) => {
      if (current) await tx.tenantSubscription.update({ where: { id: current.id }, data: { status: SubscriptionStatus.CANCELED, periodEndsAt: now } });
      return tx.tenantSubscription.create({
        data: {
          tenantAccountId: member.tenantAccountId,
          planId: plan.id,
          status: trialEndsAt ? SubscriptionStatus.TRIALING : SubscriptionStatus.ACTIVE,
          paymentStatus: isFree ? PaymentStatus.NOT_REQUIRED : PaymentStatus.PENDING,
          periodStartsAt: now,
          periodEndsAt: trialEndsAt,
          trialEndsAt,
        },
        include: { plan: true },
      });
    });
    res.status(201).json(serializeTenantSubscription(created));
  } catch (error) { next(error); }
});

app.patch("/api/tenant-subscriptions/:subscriptionId/cancel", authenticate, async (req: AuthRequest, res, next) => {
  if (req.admin?.role !== "OWNER") return next(new HttpError(403, "FORBIDDEN", "Restaurant owner access is required"));
  try {
    const subscriptionId = z.string().uuid().parse(req.params.subscriptionId);
    const member = await currentTenant(req);
    if (member.role !== TenantMemberRole.OWNER) throw new HttpError(403, "FORBIDDEN", "Only the workspace owner can cancel the subscription");
    const current = await prisma.tenantSubscription.findFirst({ where: { id: subscriptionId, tenantAccountId: member.tenantAccountId } });
    if (!current) throw new HttpError(404, "SUBSCRIPTION_NOT_FOUND", "Subscription was not found");
    if (current.status === SubscriptionStatus.CANCELED || current.status === SubscriptionStatus.EXPIRED) {
      throw new HttpError(409, "SUBSCRIPTION_NOT_ACTIVE", "This subscription is already inactive");
    }
    const updated = await prisma.tenantSubscription.update({
      where: { id: current.id },
      data: { status: SubscriptionStatus.CANCELED, periodEndsAt: new Date(), cancelAtPeriodEnd: false },
    });
    res.json(updated);
  } catch (error) { next(error); }
});

app.get("/api/restaurants/summary", authenticate, async (req: AuthRequest, res, next) => {
  try {
    if (!isPlatformAdmin(req)) {
      if (req.admin?.role !== "OWNER") throw new HttpError(403, "FORBIDDEN", "Restaurant owner access is required");
      const member = await currentTenant(req);
      const [total, active, subscriptions, expired] = await Promise.all([
        prisma.restaurant.count({ where: { tenantAccountId: member.tenantAccountId } }),
        prisma.restaurant.count({ where: { tenantAccountId: member.tenantAccountId, status: "ACTIVE" } }),
        prisma.tenantSubscription.count({ where: { tenantAccountId: member.tenantAccountId } }),
        prisma.tenantSubscription.count({ where: { tenantAccountId: member.tenantAccountId, OR: [{ status: "EXPIRED" }, { periodEndsAt: { lte: new Date() } }] } }),
      ]);
      const current = await prisma.tenantSubscription.findFirst({
        where: { tenantAccountId: member.tenantAccountId, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE] } },
        orderBy: { createdAt: "desc" },
      });
      return res.json({
        restaurants: { total, active, inactive: total - active },
        subscriptions: { total: subscriptions, active: current && eligibleTenantSubscription(current) ? 1 : 0, expired, inactive: Math.max(0, subscriptions - expired - (current && eligibleTenantSubscription(current) ? 1 : 0)) },
        recentRestaurants: await prisma.restaurant.findMany({ where: { tenantAccountId: member.tenantAccountId }, take: 5, orderBy: { updatedAt: "desc" } }),
      });
    }
    const now = new Date();
    const eligibleWhere = {
      status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] },
      startsAt: { lte: now },
      OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      restaurant: { is: { status: "ACTIVE" as const } },
    };
    const [totalRestaurants, activeRestaurants, totalSubscriptions, activeSubscriptions, expiredSubscriptions, recentRestaurants] = await Promise.all([
      prisma.restaurant.count(),
      prisma.restaurant.count({ where: { status: "ACTIVE" } }),
      prisma.subscription.count(),
      prisma.subscription.count({ where: eligibleWhere }),
      prisma.subscription.count({ where: { OR: [{ status: "EXPIRED" }, { endsAt: { lte: now } }] } }),
      prisma.restaurant.findMany({ take: 5, orderBy: { updatedAt: "desc" }, include: { subscriptions: { orderBy: { createdAt: "desc" }, take: 1 } } }),
    ]);
    res.json({
      restaurants: { total: totalRestaurants, active: activeRestaurants, inactive: totalRestaurants - activeRestaurants },
      subscriptions: {
        total: totalSubscriptions,
        active: activeSubscriptions,
        expired: expiredSubscriptions,
        inactive: Math.max(0, totalSubscriptions - activeSubscriptions - expiredSubscriptions),
      },
      recentRestaurants,
    });
  } catch (error) { next(error); }
});

app.get("/api/tenant-dashboard/summary", authenticate, async (req: AuthRequest, res, next) => {
  if (req.admin?.role !== "OWNER") return next(new HttpError(403, "FORBIDDEN", "Restaurant owner access is required"));
  try {
    const member = await currentTenant(req);
    const [restaurants, subscription] = await Promise.all([
      prisma.restaurant.findMany({ where: { tenantAccountId: member.tenantAccountId }, orderBy: { updatedAt: "desc" }, include: { subscriptions: { orderBy: { createdAt: "desc" }, take: 1 } } }),
      prisma.tenantSubscription.findFirst({
        where: { tenantAccountId: member.tenantAccountId },
        orderBy: { createdAt: "desc" },
        include: { plan: true },
      }),
    ]);
    res.json({
      restaurants: { total: restaurants.length, active: restaurants.filter((restaurant) => restaurant.status === "ACTIVE").length },
      menus: { total: null, categories: null, items: null },
      analytics: { views: null, qrScans: null, popularItems: null },
      subscription: subscription ? { ...subscription, plan: { ...subscription.plan, monthlyPriceMinor: subscription.plan.monthlyPriceMinor == null ? null : Number(subscription.plan.monthlyPriceMinor) } } : null,
      recentRestaurants: restaurants.slice(0, 5),
    });
  } catch (error) { next(error); }
});

app.get("/api/restaurants/activity", authenticate, async (req: AuthRequest, res, next) => {
  try {
    const tenantId = isPlatformAdmin(req) ? undefined : (await currentTenant(req)).tenantAccountId;
    const restaurantIds = tenantId ? (await prisma.restaurant.findMany({ where: { tenantAccountId: tenantId }, select: { id: true } })).map((restaurant) => restaurant.id) : undefined;
    const items = await prisma.adminActivityLog.findMany({
      where: restaurantIds ? { entityId: { in: restaurantIds } } : {},
      take: 20,
      orderBy: { createdAt: "desc" },
    });
    res.json({ items });
  } catch (error) { next(error); }
});

app.get("/api/restaurants/slug-availability", authenticate, async (req, res, next) => {
  try {
    const slug = slugSchema.parse(req.query.slug);
    const excludeId = req.query.excludeId ? z.string().uuid().parse(req.query.excludeId) : undefined;
    const existing = await prisma.restaurant.findUnique({ where: { slug }, select: { id: true } });
    res.json({ slug, available: !existing || existing.id === excludeId });
  } catch (error) { next(error); }
});

app.post("/api/restaurants", authenticate, async (req: AuthRequest, res, next) => {
  try {
    const input = restaurantSchema.parse(req.body);
    const slug = input.slug ?? input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!slug) throw new HttpError(400, "VALIDATION_ERROR", "A valid restaurant slug is required");
    let tenantAccountId: string | null = null;
    let restaurantLimit: number | null = null;
    if (!isPlatformAdmin(req)) {
      if (req.admin?.role !== "OWNER") throw new HttpError(403, "FORBIDDEN", "Restaurant owner access is required");
      const member = await currentTenant(req);
      if (member.role !== TenantMemberRole.OWNER && member.role !== TenantMemberRole.MANAGER) {
        throw new HttpError(403, "FORBIDDEN", "Your restaurant role cannot create restaurants");
      }
      const current = await prisma.tenantSubscription.findFirst({
        where: { tenantAccountId: member.tenantAccountId, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] } },
        orderBy: { createdAt: "desc" },
        include: { plan: true },
      });
      if (!current || !eligibleTenantSubscription(current)) throw new HttpError(403, "SUBSCRIPTION_INACTIVE", "An active subscription is required");
      tenantAccountId = member.tenantAccountId;
      restaurantLimit = current.plan.maxRestaurants;
    }
    const restaurant = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('menucloud.restaurant-code'))::text AS lock_acquired`;
      if (tenantAccountId && restaurantLimit != null) {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${tenantAccountId}, 1))::text AS lock_acquired`;
        const usage = await tx.restaurant.count({ where: { tenantAccountId } });
        if (usage >= restaurantLimit) throw new HttpError(403, "PLAN_LIMIT_REACHED", "Your plan has reached its restaurant limit");
      }
      const [sequence] = await tx.$queryRaw<Array<{ next_code: bigint }>>`
        SELECT COALESCE(MAX(SUBSTRING(restaurant_code FROM 5)::BIGINT), 0) + 1 AS next_code
        FROM restaurant_schema.restaurants
        WHERE restaurant_code ~ '^REST[0-9]+$'
      `;
      const numericCode = Number(sequence.next_code);
      if (!Number.isSafeInteger(numericCode)) throw new HttpError(500, "RESTAURANT_CODE_EXHAUSTED", "Unable to allocate a restaurant identifier");
      const created = await tx.restaurant.create({
        data: { restaurantCode: `REST${String(numericCode).padStart(3, "0")}`, name: input.name, slug, contactEmail: input.contactEmail ?? null, tenantAccountId },
      });
      await tx.adminActivityLog.create({
        data: { actorAdminId: req.admin!.id, action: "restaurant.created", entityType: "restaurant", entityId: created.id, details: { name: created.name, slug: created.slug } },
      });
      return created;
    });
    res.status(201).json(restaurant);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return next(new HttpError(409, "DUPLICATE_RESTAURANT", "Restaurant code or slug already exists"));
    }
    next(error);
  }
});

app.get("/api/restaurants", authenticate, async (req, res, next) => {
  try {
    const tenantId = isPlatformAdmin(req as AuthRequest) ? undefined : (await currentTenant(req as AuthRequest)).tenantAccountId;
    const query = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(160).optional(),
      status: z.enum(["ACTIVE", "SUSPENDED", "ARCHIVED"]).optional(),
      sortBy: z.enum(["name", "restaurantCode", "createdAt", "updatedAt"]).default("createdAt"),
      sortOrder: z.enum(["asc", "desc"]).default("desc"),
    }).parse(req.query);
    const where = {
      ...(tenantId ? { tenantAccountId: tenantId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? { OR: [
        { name: { contains: query.search, mode: "insensitive" as const } },
        { slug: { contains: query.search, mode: "insensitive" as const } },
        { restaurantCode: { contains: query.search, mode: "insensitive" as const } },
      ] } : {}),
    };
    const orderBy = { [query.sortBy]: query.sortOrder };
    const [items, total] = await Promise.all([
      prisma.restaurant.findMany({ where, skip: (query.page - 1) * query.limit, take: query.limit, orderBy, include: { subscriptions: { orderBy: { createdAt: "desc" }, take: 1 } } }),
      prisma.restaurant.count({ where }),
    ]);
    res.json({ items, page: query.page, limit: query.limit, total });
  } catch (error) { next(error); }
});

app.get("/api/restaurants/:restaurantId", authenticate, async (req, res, next) => {
  try {
    const { restaurantId } = idParam.parse(req.params);
    await requireRestaurantMembership(req as AuthRequest, restaurantId);
    const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId }, include: { subscriptions: { orderBy: { createdAt: "desc" } } } });
    if (!restaurant) throw new HttpError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found");
    res.json(restaurant);
  } catch (error) { next(error); }
});

app.patch("/api/restaurants/:restaurantId", authenticate, async (req: AuthRequest, res, next) => {
  try {
    const { restaurantId } = idParam.parse(req.params);
    await requireRestaurantMembership(req, restaurantId, [TenantMemberRole.OWNER, TenantMemberRole.MANAGER]);
    const input = restaurantUpdateSchema.parse(req.body);
    const restaurant = await prisma.$transaction(async (tx) => {
      const updated = await tx.restaurant.update({ where: { id: restaurantId }, data: input });
      await tx.adminActivityLog.create({
        data: { actorAdminId: req.admin!.id, action: "restaurant.updated", entityType: "restaurant", entityId: updated.id, details: { fields: Object.keys(input) } },
      });
      return updated;
    });
    res.json(restaurant);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2025") return next(new HttpError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found"));
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return next(new HttpError(409, "DUPLICATE_SLUG", "That restaurant slug is already in use"));
    next(error);
  }
});

app.delete("/api/restaurants/:restaurantId", authenticate, async (req: AuthRequest, res, next) => {
  try {
    const { restaurantId } = idParam.parse(req.params);
    if (!isPlatformAdmin(req)) {
      if (req.admin?.role !== "OWNER") throw new HttpError(403, "FORBIDDEN", "Only a platform administrator or restaurant owner can delete a restaurant");
      await requireRestaurantMembership(req, restaurantId, [TenantMemberRole.OWNER]);
    }

    const result = await prisma.$transaction(async (tx) => {
      const [locked] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM restaurant_schema.restaurants WHERE id = ${restaurantId}::uuid FOR UPDATE
      `;
      if (!locked) throw new HttpError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found");
      const restaurant = await tx.restaurant.findUniqueOrThrow({ where: { id: restaurantId } });
      const { count: subscriptionsRetained } = await tx.subscription.updateMany({
        where: { restaurantId },
        data: { restaurantId: null },
      });

      const internalToken = process.env.INTERNAL_SERVICE_TOKEN;
      if (!internalToken) throw new HttpError(503, "MENU_SERVICE_UNAVAILABLE", "Menu cleanup is not configured");
      const menuResponse = await fetch(`${menuServiceUrl}/internal/restaurants/${restaurantId}/menu`, {
        method: "DELETE",
        headers: {
          "x-internal-token": internalToken,
          "x-user-id": req.admin!.id,
          "x-user-role": req.admin!.role,
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!menuResponse.ok) {
        throw new HttpError(503, "MENU_CLEANUP_FAILED", "The restaurant menu could not be safely removed; restaurant deletion was canceled");
      }
      const menuCleanup = await menuResponse.json() as { versionsDeleted: number; filesDeleted: number };
      const deleted = await tx.restaurant.delete({ where: { id: restaurantId } });
      await tx.adminActivityLog.create({
        data: {
          actorAdminId: req.admin!.id,
          action: "restaurant.deleted",
          entityType: "restaurant",
          entityId: restaurantId,
          details: {
            restaurantCode: deleted.restaurantCode,
            restaurantName: restaurant.name,
            restaurantSlug: restaurant.slug,
            menuVersionsDeleted: menuCleanup.versionsDeleted,
            subscriptionsRetained,
          },
        },
      });
      return { id: restaurantId, menuCleanup, subscriptionsRetained };
    });
    res.json({ deleted: true, ...result });
  } catch (error) {
    if (error instanceof HttpError) return next(error);
    if (error && typeof error === "object" && "name" in error && error.name === "TimeoutError") {
      return next(new HttpError(503, "MENU_CLEANUP_FAILED", "The menu service did not respond; restaurant deletion was canceled"));
    }
    if (error && typeof error === "object" && "code" in error && error.code === "P2003") {
      return next(new HttpError(409, "RESTAURANT_HAS_DEPENDENCIES", "This restaurant has related records and cannot be deleted"));
    }
    next(error);
  }
});

app.get("/api/restaurants/:restaurantId/subscriptions", authenticate, async (req, res, next) => {
  try {
    if (!isPlatformAdmin(req as AuthRequest)) throw new HttpError(403, "FORBIDDEN", "Legacy subscription history is managed by platform administrators");
    const { restaurantId } = idParam.parse(req.params);
    if (!(await prisma.restaurant.findUnique({ where: { id: restaurantId } }))) throw new HttpError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found");
    res.json(await prisma.subscription.findMany({ where: { restaurantId }, orderBy: { createdAt: "desc" } }));
  } catch (error) { next(error); }
});

app.post("/api/restaurants/:restaurantId/subscriptions", authenticate, async (req: AuthRequest, res, next) => {
  try {
    if (!isPlatformAdmin(req)) throw new HttpError(403, "FORBIDDEN", "Use tenant subscription management for this account");
    const { restaurantId } = idParam.parse(req.params);
    const input = subscriptionSchema.parse(req.body);
    if (!(await prisma.restaurant.findUnique({ where: { id: restaurantId } }))) throw new HttpError(404, "RESTAURANT_NOT_FOUND", "Restaurant was not found");
    const subscription = await prisma.$transaction(async (tx) => {
      const created = await tx.subscription.create({ data: { restaurantId, planCode: input.planCode, status: input.status as SubscriptionStatus, startsAt: input.startsAt, endsAt: input.endsAt ?? null } });
      await tx.adminActivityLog.create({
        data: { actorAdminId: req.admin!.id, action: "subscription.created", entityType: "subscription", entityId: created.id, details: { restaurantId, planCode: created.planCode, status: created.status } },
      });
      return created;
    });
    res.status(201).json(subscription);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return next(new HttpError(409, "ACTIVE_SUBSCRIPTION_EXISTS", "An eligible subscription already exists"));
    next(error);
  }
});

app.patch("/api/restaurants/:restaurantId/subscriptions/:subscriptionId", authenticate, async (req: AuthRequest, res, next) => {
  try {
    if (!isPlatformAdmin(req)) throw new HttpError(403, "FORBIDDEN", "Use tenant subscription management for this account");
    const { restaurantId } = idParam.parse(req.params);
    const subscriptionId = z.string().uuid().parse(req.params.subscriptionId);
    const input = subscriptionUpdateSchema.parse(req.body);
    const existing = await prisma.subscription.findFirst({ where: { id: subscriptionId, restaurantId } });
    if (!existing) throw new HttpError(404, "SUBSCRIPTION_NOT_FOUND", "Subscription was not found");
    const effectiveStart = input.startsAt ?? existing.startsAt;
    const effectiveEnd = input.endsAt === undefined ? existing.endsAt : input.endsAt;
    if (effectiveEnd && effectiveEnd <= effectiveStart) throw new HttpError(400, "VALIDATION_ERROR", "endsAt must be after startsAt");
    const subscription = await prisma.$transaction(async (tx) => {
      const updated = await tx.subscription.update({ where: { id: subscriptionId }, data: input });
      await tx.adminActivityLog.create({
        data: { actorAdminId: req.admin!.id, action: "subscription.updated", entityType: "subscription", entityId: updated.id, details: { restaurantId, status: updated.status, planCode: updated.planCode } },
      });
      return updated;
    });
    res.json(subscription);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return next(new HttpError(409, "ACTIVE_SUBSCRIPTION_EXISTS", "An eligible subscription already exists"));
    next(error);
  }
});

async function eligibility(restaurantId?: string, slug?: string) {
  const restaurant = restaurantId
    ? await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      include: { subscriptions: true, tenantAccount: { include: { subscriptions: { orderBy: { createdAt: "desc" }, take: 1, include: { plan: true } } } } },
    })
    : await prisma.restaurant.findUnique({
      where: { slug },
      include: { subscriptions: true, tenantAccount: { include: { subscriptions: { orderBy: { createdAt: "desc" }, take: 1, include: { plan: true } } } } },
    });
  if (!restaurant) return { eligible: false, reason: "RESTAURANT_NOT_FOUND" };
  if (restaurant.status !== "ACTIVE") return { eligible: false, reason: "RESTAURANT_INACTIVE", restaurantId: restaurant.id, slug: restaurant.slug, name: restaurant.name };
  if (restaurant.tenantAccount) {
    const subscription = restaurant.tenantAccount.subscriptions[0];
    const eligible = Boolean(subscription && eligibleTenantSubscription({
      status: subscription.status,
      periodStartsAt: subscription.periodStartsAt,
      periodEndsAt: subscription.periodEndsAt,
    }) && subscription.paymentStatus !== PaymentStatus.FAILED);
    return {
      eligible,
      reason: eligible ? null : "SUBSCRIPTION_INACTIVE",
      restaurantId: restaurant.id,
      slug: restaurant.slug,
      name: restaurant.name,
      tenantAccountId: restaurant.tenantAccountId,
      plan: subscription ? {
        code: subscription.plan.code,
        maxRestaurants: subscription.plan.maxRestaurants,
        maxMenusPerRestaurant: subscription.plan.maxMenusPerRestaurant,
        maxMenuItemsPerRestaurant: subscription.plan.maxMenuItemsPerRestaurant,
        maxHistoryVersions: subscription.plan.maxHistoryVersions,
        features: subscription.plan.features,
      } : null,
    };
  }
  const now = new Date();
  const eligible = restaurant.subscriptions.some((subscription) =>
    (subscription.status === "ACTIVE" || subscription.status === "TRIALING") &&
    subscription.startsAt <= now && (!subscription.endsAt || subscription.endsAt > now));
  return {
    eligible,
    reason: eligible ? null : "SUBSCRIPTION_INACTIVE",
    restaurantId: restaurant.id,
    slug: restaurant.slug,
    name: restaurant.name,
    tenantAccountId: null,
    plan: eligible ? { code: "LEGACY", maxRestaurants: null, maxMenusPerRestaurant: null, maxMenuItemsPerRestaurant: null, maxHistoryVersions: null, features: {} } : null,
  };
}

async function authorizeInternalActor(req: Request, restaurantId: string) {
  const userId = req.header("x-user-id");
  if (!userId) return;
  const userRole = req.header("x-user-role");
  if (userRole === "SUPER_ADMIN") return;
  if ((userRole !== "OWNER" && userRole !== "TEAM_MEMBER") || !z.string().uuid().safeParse(userId).success) {
    throw new HttpError(403, "FORBIDDEN", "The service caller has no valid restaurant identity");
  }
  const requestedRoles = (req.header("x-allowed-roles") || "OWNER,MANAGER,EDITOR").split(",") as TenantMemberRole[];
  const membership = await prisma.tenantMember.findFirst({
    where: {
      userId,
      role: { in: requestedRoles },
      tenantAccount: { restaurants: { some: { id: restaurantId } } },
    },
    select: { id: true },
  });
  if (!membership) throw new HttpError(403, "FORBIDDEN", "You do not have permission to access this restaurant");
}

app.get("/internal/restaurants/:restaurantId/menu-eligibility", requireInternal, async (req, res, next) => {
  try {
    const restaurantId = z.string().uuid().parse(req.params.restaurantId);
    await authorizeInternalActor(req, restaurantId);
    res.json(await eligibility(restaurantId));
  } catch (error) { next(error); }
});
app.get("/internal/restaurants/by-slug/:slug/menu-eligibility", requireInternal, async (req, res, next) => {
  try { res.json(await eligibility(undefined, slugParam.parse(req.params).slug)); } catch (error) { next(error); }
});
app.get("/internal/users/:userId/restaurants", requireInternal, async (req, res, next) => {
  try {
    const userId = z.string().uuid().parse(req.params.userId);
    if (req.header("x-user-id") !== userId) throw new HttpError(403, "FORBIDDEN", "Internal user identity does not match");
    if (req.header("x-user-role") === "SUPER_ADMIN") return res.json({ restaurantIds: null });
    const memberships = await prisma.tenantMember.findMany({
      where: { userId },
      select: { tenantAccountId: true, tenantAccount: { select: { restaurants: { select: { id: true } } } } },
    });
    if (!memberships.length) throw new HttpError(403, "FORBIDDEN", "Restaurant workspace membership is required");
    res.json({
      tenantAccountId: memberships[0].tenantAccountId,
      restaurantIds: memberships.flatMap((membership) => membership.tenantAccount.restaurants.map((restaurant) => restaurant.id)),
    });
  } catch (error) { next(error); }
});

app.use((_req, _res, next) => next(new HttpError(404, "NOT_FOUND", "Route was not found")));
app.use(errorHandler);
const port = Number(process.env.RESTAURANT_PORT ?? 3002);
export const server = process.env.NODE_ENV === "test" ? null : app.listen(port, () => console.log(`Restaurant service listening on ${port}`));
