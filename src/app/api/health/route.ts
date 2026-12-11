import { getDb } from "@/lib/db";

// export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await getDb().$queryRaw`SELECT 1`;
    return Response.json({
      status: "ok",
      service: "ai-seo-marketing",
      db: "ok",
    });
  } catch {
    return Response.json(
      { status: "degraded", service: "ai-seo-marketing", db: "error" },
      { status: 503 },
    );
  }
}
