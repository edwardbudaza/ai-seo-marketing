import { cache } from "react";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";

import { getDb } from "@/lib/db";

/**
 * Created per request (see lib/db.ts for why). baseURL is resolved from the
 * request host against an allowlist, so the same code serves localhost, the
 * dev Worker, every PR preview URL and prod without a per-URL config.
 */
export const getAuth = cache(() =>
  betterAuth({
    appName: "ai-seo-marketing",
    secret: process.env.BETTER_AUTH_SECRET,
    database: prismaAdapter(getDb(), { provider: "postgresql" }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    baseURL: {
      allowedHosts: (process.env.AUTH_ALLOWED_HOSTS ?? "localhost:*")
        .split(",")
        .map((host) => host.trim())
        .filter(Boolean),
      protocol: process.env.AUTH_PROTOCOL === "http" ? "http" : "https",
    },
  }),
);
