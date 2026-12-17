import { RecentReports } from "@/components/keyword/recent-reports";
import { SearchForm } from "@/components/keyword/search-form";
import { getCountryGroups } from "@/lib/engines/markets";
import { getRecentKeywordReports } from "@/lib/keyword/reports";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Keyword research" };

export default async function KeywordResearchPage({
  searchParams,
}: {
  searchParams: Promise<{ keyword?: string; language?: string; country?: string }>;
}) {
  const { user } = await requireUser();
  const defaults = await searchParams;
  const recent = await getRecentKeywordReports(user.id);

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-6 md:p-10">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Keyword research</h1>
        <p className="text-muted-foreground">
          See which sources AI search cites for a keyword, who it names, and what to write next.
        </p>
      </header>
      <SearchForm countries={getCountryGroups()} defaults={defaults} />
      <RecentReports reports={recent} />
    </main>
  );
}
