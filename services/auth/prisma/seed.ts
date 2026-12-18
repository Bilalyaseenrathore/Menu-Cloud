import "dotenv/config";
import dotenv from "dotenv";
import { PrismaClient, UserRole } from "../generated/client";
import bcrypt from "bcrypt";
import { isValidAdminPassword } from "../src/securityConfig";

const prisma = new PrismaClient();

async function main() {
  dotenv.config({ path: ".env.admin.local" });
  const emailValue = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!emailValue || !password) throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be set in the environment");
  const email = emailValue.trim().toLowerCase();
  if (!isValidAdminPassword(password)) throw new Error("ADMIN_PASSWORD must be a non-placeholder value between 8 and 128 characters");

  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing) {
    if (!existing.isActive || existing.role !== UserRole.SUPER_ADMIN ||
        !(await bcrypt.compare(password, existing.passwordHash))) {
      throw new Error("The configured administrator already exists but does not match the bootstrap credentials; no changes were made");
    }
    console.log("Development administrator already exists and was verified.");
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.adminUser.create({
    data: { email, passwordHash, isActive: true, role: UserRole.SUPER_ADMIN, displayName: "MenuCloud Development Admin" },
  });
  console.log("Development administrator is ready.");
}

main().finally(() => prisma.$disconnect());
