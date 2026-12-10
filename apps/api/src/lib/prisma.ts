import { PrismaClient } from "@prisma/client";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";

const useLocalPGlite = process.env.DATABASE_ADAPTER === "pglite";

// PGlite keeps a PostgreSQL-compatible database on disk for local development.
// Deployments using a regular PostgreSQL URL continue to use Prisma's native client.
const localPGlite = useLocalPGlite
  ? new PGlite({ dataDir: process.env.DATABASE_DIR ?? ".pglite" })
  : undefined;
const adapter = localPGlite
  ? new PrismaPGlite(localPGlite)
  : undefined;

export const prisma = new PrismaClient((adapter ? { adapter } : {}) as any);

export async function closeLocalDatabase() {
  await localPGlite?.close();
}
