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

/**
 * Bright Data delivers the whole scraped data set as the request body (up to tens of MB), and puts the
 * snapshot ID in the "dca-collection-id" header; its docs say to match deliveries by that header and not by the body.
 * We don't need the data here: the workflow downloads it itself, with retries. So the body is read and thrown away.
 */
async function drain(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return;
  while (!(await reader.read()).done) {
    // discard
  }
}

export async function POST(request: Request) {
  const secret = process.env.BRIGHTDATA_WEBHOOK_SECRET;
  if (!secret) {
    return Response.json({ message: "Webhook not configured." }, { status: 503 });
  }

  // Bright Data sends the auth_header value we gave it when starting the snapshot.
  const authorization = request.headers.get("authorization") ?? "";
  if (!(await safeEqual(authorization, `Bearer ${secret}`))) {
    return Response.json({ message: "Unauthorized." }, { status: 401 });
  }

  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  const snapshotId = request.headers.get("dca-collection-id");
  if (!query.success || !snapshotId) {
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
      payload: { snapshotId },
    });
  } catch (error) {
    // An unknown report can't be fixed by retrying: acknowledge it so the sender stops.
    if (String(error).includes("instance.not_found")) {
      console.warn("Webhook for an unknown report", { report: query.data.report });
      await drain(request);
      return Response.json({ ok: true, ignored: true });
    }
    // Anything else is ours to fix; an error status makes Bright Data retry.
    console.error("Could not deliver webhook to workflow", { report: query.data.report, error });
    return Response.json({ message: "Could not deliver." }, { status: 502 });
  }

  // Finish reading the delivery before answering, so the sender doesn't see its upload cut off.
  await drain(request);
  return Response.json({ ok: true });
}
