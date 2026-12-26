import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { startKeywordJob } from "@/lib/keyword/engine";
import { getEngineMode } from "@/lib/keyword/engine-mode";
import { checkDailyCaps, readCaps } from "@/lib/usage";
import { keywordInputSchema } from "@/lib/keyword/schema";
import { STALE_AFTER_MS } from "@/lib/report-status";
import { getSession } from "@/lib/session";

// Temporary guard until plan limits arrive with billing.
const MAX_ACTIVE_REPORTS = 3;

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return Response.json({ message: "Sign in to run keyword research." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = keywordInputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        message: "Check the highlighted fields.",
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      },
      { status: 400 },
    );
  }

  const db = getDb();

  const active = await db.report.count({
    where: {
      userId: session.user.id,
      status: { in: ["PENDING", "RUNNING"] },
      createdAt: { gt: new Date(Date.now() - STALE_AFTER_MS) },
    },
  });
  if (active >= MAX_ACTIVE_REPORTS) {
    return Response.json(
      { message: `You already have ${MAX_ACTIVE_REPORTS} reports running. Wait for one to finish.` },
      { status: 429 },
    );
  }

  // Real reports cost real money, so they are limited per user and overall. Demo reports are free.
  const mode = getEngineMode();
  if (mode === "brightdata") {
    const verdict = await checkDailyCaps(db, session.user.id, readCaps());
    if (verdict === "global_cap") {
      return Response.json(
        { message: "Research is paused for today. Please try again tomorrow." },
        { status: 429 },
      );
    }
    if (verdict === "user_cap") {
      return Response.json(
        { message: "You've reached today's report limit. Try again tomorrow." },
        { status: 429 },
      );
    }
  }

  const report = await db.report.create({
    data: {
      userId: session.user.id,
      type: "KEYWORD",
      input: parsed.data as Prisma.InputJsonObject,
      progress: 5,
      step: "Queued",
      jobRef: mode,
      // Written in the same operation as the report, so a paid report always has its usage record.
      ...(mode === "brightdata"
        ? { usageEvent: { create: { userId: session.user.id, kind: "KEYWORD_REPORT" as const } } }
        : {}),
    },
    select: { id: true },
  });

  startKeywordJob(report.id, parsed.data);

  return Response.json({ id: report.id }, { status: 201 });
}
