import { z } from "zod";

/** The slice of the database the cap check uses, so it can be tested without one. */
export type UsageDb = {
  usageEvent: {
    count(args: {
      where: { kind: "KEYWORD_REPORT"; createdAt: { gte: Date }; userId?: string };
    }): Promise<number>;
  };
};

export type Caps = { perUserPerDay: number; globalPerDay: number };

const capsSchema = z.object({
  DAILY_REPORT_CAP_USER: z.coerce.number().int().positive().default(5),
  DAILY_REPORT_CAP_GLOBAL: z.coerce.number().int().positive().default(100),
});

/** Daily caps from the environment (DAILY_REPORT_CAP_USER, DAILY_REPORT_CAP_GLOBAL), with safe defaults. */
export function readCaps(env: Record<string, string | undefined> = process.env): Caps {
  const parsed = capsSchema.parse({
    DAILY_REPORT_CAP_USER: env.DAILY_REPORT_CAP_USER || undefined,
    DAILY_REPORT_CAP_GLOBAL: env.DAILY_REPORT_CAP_GLOBAL || undefined,
  });
  return { perUserPerDay: parsed.DAILY_REPORT_CAP_USER, globalPerDay: parsed.DAILY_REPORT_CAP_GLOBAL };
}

export function startOfUtcDay(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export type CapVerdict = "ok" | "user_cap" | "global_cap";

/**
 * Real reports cost real money, so each user and the whole app have a daily limit.
 * Counted from UsageEvent rows, which only real (paid) reports create. The global cap is checked first
 * because it is the spending kill switch.
 */
export async function checkDailyCaps(
  db: UsageDb,
  userId: string,
  caps: Caps,
  now: Date = new Date(),
): Promise<CapVerdict> {
  const since = startOfUtcDay(now);

  const today = await db.usageEvent.count({ where: { kind: "KEYWORD_REPORT", createdAt: { gte: since } } });
  if (today >= caps.globalPerDay) return "global_cap";

  const mine = await db.usageEvent.count({ where: { kind: "KEYWORD_REPORT", createdAt: { gte: since }, userId } });
  if (mine >= caps.perUserPerDay) return "user_cap";

  return "ok";
}
