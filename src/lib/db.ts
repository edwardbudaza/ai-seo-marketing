import { cache } from "react";
import { PrismaNeon } from "@prisma/adapter-neon";

import { PrismaClient } from "@/generated/prisma/client";

/**
 * One Prisma client per request, never a module-level singleton.
 * Cloudflare Workers can't reuse a socket across requests, so a shared client
 * fails with "Cannot perform I/O on behalf of a different request".
 * React's cache() de-duplicates calls within a single render.
 */
export const getDb = cache(() => {
  const adapter = new PrismaNeon({
    connectionString: process.env.DATABASE_URL!,
  });
  return new PrismaClient({ adapter });
});
