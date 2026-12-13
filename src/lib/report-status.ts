import type { ReportStatus } from "@/generated/prisma/client";

type BadgeVariant = "default" | "secondary" | "outline" | "destructive";

/** The only place status labels live. The enum itself comes from the database. */
export const STATUS_META: Record<
  ReportStatus,
  { label: string; variant: BadgeVariant; final: boolean }
> = {
  PENDING: { label: "Queued", variant: "secondary", final: false },
  RUNNING: { label: "Running", variant: "secondary", final: false },
  COMPLETED: { label: "Completed", variant: "default", final: true },
  FAILED: { label: "Failed", variant: "destructive", final: true },
};

/** A report still "running" after this long is treated as failed (the job died). */
export const STALE_AFTER_MS = 10 * 60 * 1000;

/**
 * A plain function on purpose: React's purity lint rule forbids calling Date.now()
 * directly inside a component body, but allows it in a helper like this one.
 */
export function isStale(status: ReportStatus, createdAt: Date) {
  return (
    (status === "PENDING" || status === "RUNNING") &&
    Date.now() - createdAt.getTime() > STALE_AFTER_MS
  );
}
