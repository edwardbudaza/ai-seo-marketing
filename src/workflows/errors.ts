/**
 * The Workflows engine puts a workflow to sleep while it waits for an event by cancelling the running invocation,
 * and every call still pending then rejects with an error like "RPC stub used after being disposed".
 * That is not a failure of the work. It has to propagate untouched, so the engine can replay the workflow when
 * the event arrives. Catching it and writing "failed" to the database would be wrong.
 */
export function isCancellation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /disposed|cancell?ed/i.test(message);
}
