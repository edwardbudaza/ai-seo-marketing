import type { EngineId } from "@/lib/engines/ids";

/** What a keyword report workflow is started with. The workflow reads everything else from the database. */
export type KeywordWorkflowParams = {
  reportId: string;
  engines: EngineId[];
};

/** What Bright Data's notification becomes when we forward it to the waiting workflow. */
export type VendorEventPayload = { snapshotId: string };

/** One event type per engine, so the workflow can wait for all engines in parallel. */
export function vendorEventType(engine: EngineId) {
  return `vendor-done-${engine}`;
}

/** The slice of the Workflow binding the Next.js app uses. Kept structural so app code needs no Workers types. */
export type WorkflowBinding = {
  create(options: { id: string; params: KeywordWorkflowParams }): Promise<unknown>;
  get(id: string): Promise<{
    sendEvent(event: { type: string; payload: VendorEventPayload }): Promise<void>;
  }>;
};
