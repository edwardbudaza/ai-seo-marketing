import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { countryName, flagEmoji } from "@/lib/countries";
import type { getRecentKeywordReports } from "@/lib/keyword/reports";
import { STATUS_META } from "@/lib/report-status";

type Reports = Awaited<ReturnType<typeof getRecentKeywordReports>>;

export function RecentReports({ reports }: { reports: Reports }) {
  if (reports.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Recent reports</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {reports.map((report) => {
            const meta = STATUS_META[report.status];
            return (
              <li key={report.id}>
                <Link
                  href={`/reports/${report.id}`}
                  className="flex items-center justify-between gap-4 py-3 text-sm hover:text-primary"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {report.input?.keyword ?? "Keyword report"}
                    </span>
                    {report.input && (
                      <span className="text-xs text-muted-foreground">
                        {flagEmoji(report.input.country)} {countryName(report.input.country)} ·{" "}
                        {report.createdAt.toLocaleDateString("en-ZA", { dateStyle: "medium" })}
                      </span>
                    )}
                  </span>
                  <Badge variant={meta.variant}>{meta.label}</Badge>
                </Link>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
