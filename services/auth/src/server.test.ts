import { describe, expect, it } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import { app } from "./server";
import { isConfiguredSecret, isValidAdminPassword } from "./securityConfig";

dotenv.config({ path: ".env.admin.local" });
const adminEmail = process.env.ADMIN_EMAIL;
const adminPassword = process.env.ADMIN_PASSWORD;

describe("auth service", () => {
  it("rejects placeholder security configuration", () => {
    expect(isConfiguredSecret("REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS")).toBe(false);
    expect(isConfiguredSecret("x".repeat(32))).toBe(true);
    expect(isValidAdminPassword("SET_ME")).toBe(false);
  });

  it("returns JSON for unknown API routes", async () => {
    const response = await request(app).get("/api/not-a-route");
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("rejects invalid credentials", async () => {
    const response = await request(app).post("/api/auth/session").set("X-Forwarded-For", "198.51.100.1").send({ email: adminEmail, password: "WrongPassword123!" });
    expect(response.status).toBe(401);
  });

  it("rejects an unknown email", async () => {
    const response = await request(app).post("/api/auth/session").set("X-Forwarded-For", "198.51.100.2").send({ email: "unknown-user@menucloud.local", password: "NotThePassword123!" });
    expect(response.status).toBe(401);
  });

  it("rejects malformed login input", async () => {
    const response = await request(app).post("/api/auth/session").send({ email: "not-email", password: "x" });
    expect(response.status).toBe(400);
  });

  it("rejects malformed JSON and returns a request identifier", async () => {
    const response = await request(app)
      .post("/api/auth/session")
      .set("X-Forwarded-For", "198.51.100.3")
      .set("Content-Type", "application/json")
      .send('{"email":');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_JSON");
    expect(response.headers["x-request-id"]).toBeTruthy();
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("logs in the seeded administrator", async () => {
    expect(adminEmail).toBeTruthy();
    expect(adminPassword).toBeTruthy();
    const response = await request(app).post("/api/auth/session").set("X-Forwarded-For", "198.51.100.4").send({ email: adminEmail?.toUpperCase(), password: adminPassword });
    expect(response.status).toBe(200);
    expect(response.body.accessToken).toBeTypeOf("string");
    expect(response.body.admin.role).toBe("SUPER_ADMIN");
    const session = await request(app).get("/api/auth/session").set("Authorization", `Bearer ${response.body.accessToken}`);
    expect(session.status).toBe(200);
    expect(session.body.admin.email).toBe(adminEmail?.toLowerCase());
  });

  it("rejects invalid and expired tokens", async () => {
    const invalid = await request(app).get("/api/auth/session").set("Authorization", "Bearer invalid");
    const expiredToken = jwt.sign(
      { type: "admin", role: "SUPER_ADMIN" },
      process.env.JWT_SECRET!,
      { subject: "00000000-0000-4000-8000-000000000000", expiresIn: -1 },
    );
    const expired = await request(app).get("/api/auth/session").set("Authorization", `Bearer ${expiredToken}`);
    expect(invalid.status).toBe(401);
    expect(expired.status).toBe(401);
  });

  it("requires a Super Admin role for owner invitation management", async () => {
    const ownerToken = jwt.sign(
      { type: "admin", role: "OWNER", email: "owner@menucloud.local" },
      process.env.JWT_SECRET!,
      { subject: "00000000-0000-4000-8000-000000000001", expiresIn: "1m" },
    );
    const denied = await request(app)
      .post("/api/auth/owner-invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ email: adminEmail, tenantName: "Duplicate test" });
    expect(denied.status).toBe(403);
  });

  it("allows an authenticated Super Admin through the protected admin check", async () => {
    const login = await request(app).post("/api/auth/session").set("X-Forwarded-For", "198.51.100.5").send({ email: adminEmail, password: adminPassword });
    expect(login.status).toBe(200);
    const response = await request(app)
      .post("/api/auth/owner-invitations")
      .set("Authorization", `Bearer ${login.body.accessToken}`)
      .send({ email: adminEmail, tenantName: "Duplicate test" });
    expect(response.status).toBe(409);
  });

  it("requires a bearer token", async () => {
    const response = await request(app).get("/api/auth/session");
    expect(response.status).toBe(401);
  });

  it("rate-limits repeated login attempts", async () => {
    const responses = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      responses.push(await request(app)
        .post("/api/auth/session")
        .set("X-Forwarded-For", "198.51.100.6")
        .send({ email: adminEmail, password: "WrongPassword123!" }));
    }
    expect(responses.map((response) => response.status)).toContain(429);
    const limited = responses.find((response) => response.status === 429);
    expect(limited?.body.error.code).toBe("RATE_LIMITED");
  });
});
