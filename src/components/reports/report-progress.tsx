"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { ReportStatus } from "@/generated/prisma/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

type State = { status: ReportStatus; progress: number; step: string | null };

const POLL_MS = 2000;
const SLOW_AFTER_MS = 120_000;

export function ReportProgress({ id, initial }: { id: string; initial: State }) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const response = await fetch(`/api/reports/${id}`, { cache: "no-store" });

        // Signed out or deleted: let the server decide what to show.
        if (response.status === 401 || response.status === 404) {
          router.refresh();
          return;
        }

        if (response.ok) {
          const next = (await response.json()) as State;
          if (cancelled) return;
          setState(next);
          if (next.status === "COMPLETED" || next.status === "FAILED") {
            router.refresh(); // the server now renders the result or the failure
            return;
          }
        }
      } catch {
        // Network blip: try again on the next tick.
      }
      if (!cancelled) timer = setTimeout(poll, POLL_MS);
    }

    timer = setTimeout(poll, 1000);
    const slowTimer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(slowTimer);
    };
  }, [id, router]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Researching…</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Progress value={state.progress} aria-label="Research progress" />
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {state.step ?? "Queued"} · {state.progress}%
        </p>
        {slow && (
          <p className="text-sm text-muted-foreground">
            This is taking longer than usual. You can leave this page; the report will be here when it finishes.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
