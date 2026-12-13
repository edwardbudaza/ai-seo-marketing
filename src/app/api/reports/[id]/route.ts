import { getDb } from "@/lib/db";
import { getSession } from "@/lib/session";

/**
 * Polling payload: three fields, owner-scoped. The full result is never sent here;
 * once the report is final, the page re-renders on the server and reads it itself.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return Response.json({ message: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const report = await getDb().report.findFirst({
    where: { id, userId: session.user.id },
    select: { status: true, progress: true, step: true },
  });
  if (!report) return Response.json({ message: "Not found" }, { status: 404 });

  return Response.json(report, { headers: { "Cache-Control": "no-store" } });
}
