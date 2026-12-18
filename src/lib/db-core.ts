import { PrismaNeon } from "@prisma/adapter-neon";

import { PrismaClient } from "@/generated/prisma/client";

/**
 * One Prisma client for one request or one workflow step, never a shared singleton:
 * Cloudflare can't reuse a socket across requests. No React import here, so workflows can use it too.
 */
export function createDb(connectionString: string) {
  return new PrismaClient({ adapter: new PrismaNeon({ connectionString }) });
}

export type Db = ReturnType<typeof createDb>;
