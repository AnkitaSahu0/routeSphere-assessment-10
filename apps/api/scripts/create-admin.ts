import "dotenv/config";
import { randomUUID } from "node:crypto";
import { closeLocalDatabase, prisma } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/auth.js";

const email = process.env.ROUTESPHERE_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ROUTESPHERE_ADMIN_PASSWORD;
const organization = process.env.ROUTESPHERE_ADMIN_ORGANIZATION?.trim();

if (!email || !password || !organization || password.length < 12) {
  throw new Error("Set ROUTESPHERE_ADMIN_EMAIL, ROUTESPHERE_ADMIN_PASSWORD (12+ chars), and ROUTESPHERE_ADMIN_ORGANIZATION.");
}

try {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new Error(`A RouteSphere account already exists for ${email}.`);

  const slugBase = organization.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "workspace";
  await prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({ data: { name: organization, slug: `${slugBase}-${randomUUID().slice(0, 6)}` } });
    const user = await tx.user.create({ data: { tenantId: tenant.id, email, name: "Fleet Administrator", role: "FLEET_ADMIN", passwordHash: await hashPassword(password) } });
    await tx.auditEvent.create({ data: { tenantId: tenant.id, userId: user.id, action: "workspace.created", entity: "tenant", entityId: tenant.id } });
  });
  console.log(`Created fleet administrator account: ${email}`);
} finally {
  await prisma.$disconnect();
  await closeLocalDatabase();
}
