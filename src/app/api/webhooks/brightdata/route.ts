import { z } from "zod";

import { ENGINE_IDS } from "@/lib/engines/ids";
import { safeEqual } from "@/lib/safe-equal";
import { getWorkflowBinding } from "@/workflows/client";
import { vendorEventType } from "@/workflows/params";

// We choose the query string when we start a snapshot, so the webhook says which report and engine it is for.
const querySchema = z.object({
  report: z.string().min(1),
  engine: z.enum(ENGINE_IDS),
});

// The only field we need. Other fields are ignored. (Confirmed against a real notification in feature/10b.)
const bodySchema = z.object({ snapshot_id: z.string().min(1) });

export async function POST(request: Request) {
  const secret = process.env.BRIGHTDATA_WEBHOOK_SECRET;
  if (!secret) {
    return Response.json({ message: "Webhook not configured." }, { status: 503 });
  }

  // Bright Data sends the Authorization header we gave it when starting the snapshot.
  const authorization = request.headers.get("authorization") ?? "";
  if (!(await safeEqual(authorization, `Bearer ${secret}`))) {
    return Response.json({ message: "Unauthorized." }, { status: 401 });
  }

  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!query.success || !body.success) {
    return Response.json({ message: "Invalid webhook." }, { status: 400 });
  }

  const workflow = getWorkflowBinding();
  if (!workflow) {
    return Response.json({ message: "Workflow not configured." }, { status: 503 });
  }

  try {
    const instance = await workflow.get(query.data.report);
    await instance.sendEvent({
      type: vendorEventType(query.data.engine),
      payload: { snapshotId: body.data.snapshot_id },
    });
  } catch (error) {
    // An unknown report can't be fixed by retrying: acknowledge it so the sender stops.
    if (String(error).includes("instance.not_found")) {
      console.warn("Webhook for an unknown report", { report: query.data.report });
      return Response.json({ ok: true, ignored: true });
    }
    // Anything else is ours to fix; an error status makes Bright Data retry.
    console.error("Could not deliver webhook to workflow", { report: query.data.report, error });
    return Response.json({ message: "Could not deliver." }, { status: 502 });
  }

  return Response.json({ ok: true });
}
