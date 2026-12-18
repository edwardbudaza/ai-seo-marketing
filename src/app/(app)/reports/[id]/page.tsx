import Link from "next/link";
import { notFound } from "next/navigation";

import { KeywordReportView } from "@/components/keyword/report-view";
import { ReportFailed } from "@/components/reports/report-failed";
import { ReportProgress } from "@/components/reports/report-progress";
import { Badge } from "@/components/ui/badge";
import { countryName, flagEmoji } from "@/lib/countries";
import { getReportForUser } from "@/lib/keyword/reports";
import { LANGUAGES, keywordInputSchema, parseKeywordReport } from "@/lib/keyword/schema";
import { isStale } from "@/lib/report-status";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Report" };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requireUser();
  const { id } = await params;

  // Owner-scoped: someone else's report id behaves exactly like a missing one.
  const report = await getReportForUser(id, user.id);
  if (!report) notFound();

  const input = keywordInputSchema.safeParse(report.input);
  if (!input.success) notFound();
  const { keyword, language, country } = input.data;

  const retryHref = `/keyword-research?${new URLSearchParams({ keyword, language, country })}`;
  const stale = isStale(report.status, report.createdAt);

  let body: React.ReactNode;
  if (report.status === "COMPLETED") {
    const result = parseKeywordReport(report.resultVersion, report.result);
    body = result ? (
      <KeywordReportView report={result} />
    ) : (
      <ReportFailed
        message="The saved result couldn't be read. Running the research again will fix it."
        retryHref={retryHref}
      />
    );
  } else if (report.status === "FAILED" || stale) {
    body = (
      <ReportFailed
        message={stale ? "The job took too long and was stopped." : (report.error ?? "Something went wrong while researching.")}
        retryHref={retryHref}
      />
    );
  } else {
    body = (
      <ReportProgress
        id={report.id}
        initial={{ status: report.status, progress: report.progress, step: report.step }}
      />
    );
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
      <header className="space-y-2">
        <Link href="/keyword-research" className="text-sm text-muted-foreground hover:text-foreground">
          ← Keyword research
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">{keyword}</h1>
          {report.jobRef?.startsWith("demo") && <Badge variant="outline">Demo data</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">
          {flagEmoji(country)} {countryName(country)} · {LANGUAGES[language]} ·{" "}
          {report.createdAt.toLocaleDateString("en-ZA", { dateStyle: "medium" })}
        </p>
      </header>
      {body}
    </main>
  );
}
