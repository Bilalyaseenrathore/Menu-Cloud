import { describe, expect, it } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { PrismaClient } from "../generated/client";
import { app, isConfiguredSecret } from "./server";

const prisma = new PrismaClient();

describe("restaurant service", () => {
  it("rejects placeholder service secrets", () => {
    expect(isConfiguredSecret("REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS")).toBe(false);
    expect(isConfiguredSecret("x".repeat(32))).toBe(true);
  });

  it("returns JSON for unknown API routes", async () => {
    const response = await request(app).get("/api/not-a-route");
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("requires authentication", async () => {
    const response = await request(app).get("/api/restaurants");
    expect(response.status).toBe(401);
  });

  it("rejects an invalid restaurant UUID", async () => {
    const response = await request(app).get("/api/restaurants/not-a-uuid").set("Authorization", "Bearer invalid");
    expect(response.status).toBe(401);
  });

  it("rejects unauthenticated creation", async () => {
    const response = await request(app).post("/api/restaurants").send({ name: "Test Kitchen", slug: "test-kitchen" });
    expect(response.status).toBe(401);
  });

  it("rejects unauthenticated internal calls", async () => {
    const response = await request(app).get("/internal/restaurants/00000000-0000-4000-8000-000000000000/menu-eligibility");
    expect(response.status).toBe(403);
  });

  it("creates a restaurant with a generated code and cleans up its own test record", async () => {
    const slug = `restaurant-create-${crypto.randomUUID()}`;
    const token = jwt.sign({ type: "admin", email: "test@menucloud.local", role: "SUPER_ADMIN" }, process.env.JWT_SECRET!, {
      subject: crypto.randomUUID(),
      expiresIn: "1m",
    });
    let restaurantId: string | undefined;
    try {
      const response = await request(app)
        .post("/api/restaurants")
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Create Flow Test", slug });
      expect(response.status).toBe(201);
      expect(response.body.restaurantCode).toMatch(/^REST\d+$/);
      restaurantId = response.body.id as string;
      const deleted = await request(app)
        .delete(`/api/restaurants/${restaurantId}`)
        .set("Authorization", `Bearer ${token}`);
      expect(deleted.status).toBe(200);
      expect(deleted.body.deleted).toBe(true);
      expect(deleted.body.subscriptionsRetained).toBe(0);
      expect(await prisma.restaurant.findUnique({ where: { id: restaurantId } })).toBeNull();
    } finally {
      if (restaurantId) {
        await prisma.adminActivityLog.deleteMany({ where: { entityId: restaurantId } });
        await prisma.restaurant.deleteMany({ where: { id: restaurantId } });
      }
    }
  });

  it("deletes a restaurant while retaining and unlinking its subscription history", async () => {
    const slug = `restaurant-subscription-delete-${crypto.randomUUID()}`;
    const token = jwt.sign({ type: "admin", email: "test@menucloud.local", role: "SUPER_ADMIN" }, process.env.JWT_SECRET!, {
      subject: crypto.randomUUID(),
      expiresIn: "1m",
    });
    let restaurantId: string | undefined;
    let subscriptionId: string | undefined;
    try {
      const created = await request(app)
        .post("/api/restaurants")
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Subscription Delete Test", slug });
      expect(created.status).toBe(201);
      restaurantId = created.body.id as string;

      const now = Date.now();
      const subscription = await request(app)
        .post(`/api/restaurants/${restaurantId}/subscriptions`)
        .set("Authorization", `Bearer ${token}`)
        .send({
          planCode: "TEST",
          status: "CANCELED",
          startsAt: new Date(now - 120000).toISOString(),
          endsAt: new Date(now - 60000).toISOString(),
        });
      expect(subscription.status).toBe(201);
      subscriptionId = subscription.body.id as string;

      const deleted = await request(app)
        .delete(`/api/restaurants/${restaurantId}`)
        .set("Authorization", `Bearer ${token}`);
      expect(deleted.status).toBe(200);
      expect(deleted.body.subscriptionsRetained).toBe(1);
      expect(await prisma.restaurant.findUnique({ where: { id: restaurantId } })).toBeNull();
      expect(await prisma.subscription.findUnique({ where: { id: subscriptionId }, select: { restaurantId: true } }))
        .toEqual({ restaurantId: null });
      expect(await prisma.adminActivityLog.findFirst({
        where: { action: "restaurant.deleted", entityId: restaurantId },
      })).not.toBeNull();
    } finally {
      if (subscriptionId) await prisma.subscription.deleteMany({ where: { id: subscriptionId } });
      if (restaurantId) {
        await prisma.adminActivityLog.deleteMany({ where: { entityId: restaurantId } });
        await prisma.restaurant.deleteMany({ where: { id: restaurantId } });
      }
    }
  });
});
