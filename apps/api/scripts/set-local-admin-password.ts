import "dotenv/config";
import { closeLocalDatabase, prisma } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/auth.js";

const email = process.env.ROUTESPHERE_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ROUTESPHERE_ADMIN_PASSWORD;

if (!email || !password || password.length < 12) {
  throw new Error("Set ROUTESPHERE_ADMIN_EMAIL and ROUTESPHERE_ADMIN_PASSWORD (12+ chars).");
}

try {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.role !== "FLEET_ADMIN") throw new Error(`No fleet administrator account exists for ${email}.`);
  await prisma.user.update({ where: { email }, data: { passwordHash: await hashPassword(password) } });
  console.log(`Updated local password for ${email}.`);
} finally {
  await prisma.$disconnect();
  await closeLocalDatabase();
}
