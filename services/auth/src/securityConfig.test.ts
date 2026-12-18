import { describe, expect, it } from "vitest";
import { isConfiguredSecret, isValidAdminPassword } from "./securityConfig";

describe("security configuration", () => {
  it("rejects known secret placeholders and accepts a sufficiently long configured secret", () => {
    expect(isConfiguredSecret("SET_ME")).toBe(false);
    expect(isConfiguredSecret("REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS")).toBe(false);
    expect(isConfiguredSecret("x".repeat(32))).toBe(true);
  });

  it("rejects placeholder bootstrap passwords", () => {
    expect(isValidAdminPassword("REPLACE_WITH_A_STRONG_INITIAL_PASSWORD")).toBe(false);
    expect(isValidAdminPassword("SET_ME")).toBe(false);
    expect(isValidAdminPassword("Strong-test-password-2026")).toBe(true);
  });
});
