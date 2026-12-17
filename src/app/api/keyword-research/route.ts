import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { startKeywordJob } from "@/lib/keyword/engine";
import { getEngineMode } from "@/lib/keyword/engine-mode";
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

  const report = await db.report.create({
    data: {
      userId: session.user.id,
      type: "KEYWORD",
      input: parsed.data as Prisma.InputJsonObject,
      progress: 5,
      step: "Queued",
      jobRef: getEngineMode(),
    },
    select: { id: true },
  });

  startKeywordJob(report.id, parsed.data);

  return Response.json({ id: report.id }, { status: 201 });
}
