import { getDb } from "@/lib/db";

import { keywordInputSchema } from "./schema";

/** A keyword report, only if it belongs to this user. */
export function getReportForUser(id: string, userId: string) {
  return getDb().report.findFirst({ where: { id, userId, type: "KEYWORD" } });
}

export async function getRecentKeywordReports(userId: string, take = 5) {
  const rows = await getDb().report.findMany({
    where: { userId, type: "KEYWORD" },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, status: true, input: true, createdAt: true },
  });

  return rows.map((row) => {
    const parsed = keywordInputSchema.safeParse(row.input);
    return {
      id: row.id,
      status: row.status,
      createdAt: row.createdAt,
      input: parsed.success ? parsed.data : null,
    };
  });
}
