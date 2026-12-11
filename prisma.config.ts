import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Local: read .dev.vars. In CI and on servers the variable is already set,
// and dotenv never overrides an existing variable.
config({ path: ".dev.vars" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // The placeholder lets `prisma generate` run in CI without a database.
    // Commands that connect (migrate) always get the real URL.
    url:
      process.env.DATABASE_URL ??
      "postgresql://placeholder:placeholder@localhost:5432/placeholder",
  },
});
