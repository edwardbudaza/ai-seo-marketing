import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  KIND_LABELS,
  scoreBand,
  summarizeKinds,
  type DomainKind,
  type Impact,
  type KeywordReport,
  type ParsedKeywordReport,
} from "@/lib/keyword/schema";

const KIND_COLORS: Record<DomainKind, string> = {
  editorial: "bg-primary",
  community: "bg-highlight",
  commerce: "bg-primary/60",
  reference: "bg-highlight/60",
  brand: "bg-foreground/50",
  other: "bg-border",
};

const IMPACT_VARIANT: Record<Impact, "default" | "secondary" | "outline"> = {
  high: "default",
  medium: "secondary",
  low: "outline",
};

const percent = (share: number) => `${Math.round(share * 100)}%`;

function ScoreGauge({ score }: { score: number }) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const filled = (score / 100) * circumference;

  return (
    <svg
      viewBox="0 0 128 128"
      role="img"
      aria-label={`Opportunity score ${score} out of 100`}
      className="size-40"
    >
      <circle cx="64" cy="64" r={radius} fill="none" strokeWidth="12" className="stroke-muted" />
      <circle
        cx="64"
        cy="64"
        r={radius}
        fill="none"
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray={`${filled} ${circumference}`}
        transform="rotate(-90 64 64)"
        className="stroke-highlight"
      />
      <text
        x="64"
        y="64"
        textAnchor="middle"
        dominantBaseline="central"
        className="fill-foreground font-heading text-3xl font-semibold"
      >
        {score}
      </text>
    </svg>
  );
}

function ShareBar({ share }: { share: number }) {
  return (
    <div className="h-1.5 w-24 rounded-full bg-muted" aria-hidden="true">
      <div className="h-full rounded-full bg-primary" style={{ width: percent(share) }} />
    </div>
  );
}

function Summary({ report }: { report: ParsedKeywordReport }) {
  const stats = [
    ["Sources analysed", report.stats.sources],
    ["Unique domains", report.stats.domains],
    ["Competitors named", report.stats.competitors],
    ["Prompt ideas", report.stats.prompts],
  ] as const;

  return (
    <Card>
      <CardContent className="grid items-center gap-6 md:grid-cols-[10rem_minmax(0,1fr)]">
        <div className="flex flex-col items-center gap-1">
          <ScoreGauge score={report.score} />
          <p className="text-sm text-muted-foreground">{scoreBand(report.score)}</p>
        </div>
        <div className="space-y-4">
          <p className="text-sm leading-relaxed">{report.summary}</p>
          {report.coverage && report.coverage.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Based on {report.coverage.filter((item) => item.status === "ok").map((item) => item.label).join(" and ")}.
              {report.coverage.some((item) => item.status !== "ok") &&
                " Some engines didn't return results, so this report is partial."}
            </p>
          )}
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {stats.map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted p-3">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-heading text-xl font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </CardContent>
    </Card>
  );
}

function Landscape({ report }: { report: ParsedKeywordReport }) {
  const mix = summarizeKinds(report.domains);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Most cited domains</CardTitle>
          <CardDescription>Where AI answers get their information for this keyword.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Domain</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Mentions</TableHead>
                <TableHead className="text-right">Share</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.domains.map((item) => (
                <TableRow key={item.domain}>
                  <TableCell className="font-medium">{item.domain}</TableCell>
                  <TableCell>{KIND_LABELS[item.kind]}</TableCell>
                  <TableCell className="text-right">{item.mentions}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-2">
                      <ShareBar share={item.share} />
                      <span className="w-9 text-right text-xs text-muted-foreground">
                        {percent(item.share)}
                      </span>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Source mix</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label="Share of mentions by source type">
              {mix.map((item) => (
                <div
                  key={item.kind}
                  className={KIND_COLORS[item.kind]}
                  style={{ width: percent(item.share) }}
                />
              ))}
            </div>
            <ul className="space-y-1.5 text-sm">
              {mix.map((item) => (
                <li key={item.kind} className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <span className={`size-2.5 rounded-full ${KIND_COLORS[item.kind]}`} aria-hidden="true" />
                    {KIND_LABELS[item.kind]}
                  </span>
                  <span className="text-muted-foreground">{percent(item.share)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Competitors named</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {report.competitors.map((item) => (
                <li key={item.domain} className="flex items-center justify-between py-2">
                  <span>
                    <span className="block font-medium">{item.name}</span>
                    <span className="text-xs text-muted-foreground">{item.domain}</span>
                  </span>
                  <span className="text-muted-foreground">{item.mentions} mentions</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Opportunities({ report }: { report: ParsedKeywordReport }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">What to publish</CardTitle>
          <CardDescription>Gaps in what AI answers currently cite.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-4">
            {report.opportunities.map((item) => (
              <li key={item.title} className="space-y-1">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium">{item.title}</p>
                  <Badge variant={IMPACT_VARIANT[item.impact]} className="capitalize">
                    {item.impact}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">{item.detail}</p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Prompts people ask</CardTitle>
          <CardDescription>Questions worth answering on your site.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-4">
            {report.prompts.map((item) => (
              <li key={item.text} className="space-y-1">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium">{item.text}</p>
                  <Badge variant={IMPACT_VARIANT[item.impact]} className="capitalize">
                    {item.impact}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">{item.why}</p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

function Topics({ report }: { report: ParsedKeywordReport }) {
  const clusters = new Map<string, KeywordReport["topics"]>();
  for (const topic of report.topics) {
    clusters.set(topic.cluster, [...(clusters.get(topic.cluster) ?? []), topic]);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Related topics</CardTitle>
        <CardDescription>Keywords grouped by what the searcher is trying to do.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 md:grid-cols-2">
        {[...clusters.entries()].map(([cluster, topics]) => (
          <div key={cluster} className="space-y-2">
            <h3 className="text-sm font-medium">{cluster}</h3>
            <ul className="flex flex-wrap gap-2">
              {topics
                .sort((a, b) => b.relevance - a.relevance)
                .map((topic) => (
                  <li
                    key={topic.keyword}
                    className="rounded-full border px-3 py-1 text-xs"
                    title={`Relevance ${topic.relevance}`}
                  >
                    {topic.keyword}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function KeywordReportView({ report }: { report: ParsedKeywordReport }) {
  return (
    <div className="space-y-6">
      <Summary report={report} />
      <Landscape report={report} />
      <Opportunities report={report} />
      <Topics report={report} />
    </div>
  );
}
