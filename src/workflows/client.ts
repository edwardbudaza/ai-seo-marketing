import { getCloudflareContext } from "@opennextjs/cloudflare";

import type { WorkflowBinding } from "./params";

/** The keyword workflow binding, or null when there isn't one (outside a Worker, or not configured here). */
export function getWorkflowBinding(): WorkflowBinding | null {
  try {
    const env = getCloudflareContext().env as unknown as { KEYWORD_WORKFLOW?: WorkflowBinding };
    return env.KEYWORD_WORKFLOW ?? null;
  } catch {
    return null;
  }
}
