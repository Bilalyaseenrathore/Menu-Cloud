import "dotenv/config";
import dotenv from "dotenv";
import { PrismaClient } from "../generated/client";
import bcrypt from "bcrypt";

const prisma = new PrismaClient();

async function main() {
  dotenv.config({ path: ".env.admin.local" });
  const emailValue = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!emailValue || !password) throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be set in the environment");
  const email = emailValue.trim().toLowerCase();
  if (password.length < 8 || password.length > 128) throw new Error("ADMIN_PASSWORD must be between 8 and 128 characters");
  const passwordHash = await bcrypt.hash(password, 12);

  const admin = await prisma.adminUser.upsert({
    where: { email },
    update: { passwordHash, isActive: true, role: "SUPER_ADMIN", displayName: "MenuCloud Development Admin" },
    create: { email, passwordHash, isActive: true, role: "SUPER_ADMIN", displayName: "MenuCloud Development Admin" },
  });
  if (!admin.isActive || admin.role !== "SUPER_ADMIN" || !(await bcrypt.compare(password, admin.passwordHash))) {
    throw new Error("Development administrator verification failed");
  }
  console.log("Development administrator is ready.");
}

main().finally(() => prisma.$disconnect());
