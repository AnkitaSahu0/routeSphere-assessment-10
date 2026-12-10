import { defineConfig } from "prisma/config";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import "dotenv/config";

const adapter = async () =>
  new PrismaPGlite(new PGlite({ dataDir: process.env.DATABASE_DIR ?? ".pglite" }));

export default defineConfig({
  experimental: { adapter: true, studio: true },
  engine: "js",
  schema: "prisma/schema.prisma",
  adapter,
  studio: { adapter },
});
