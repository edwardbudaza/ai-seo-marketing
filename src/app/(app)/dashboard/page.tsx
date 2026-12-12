import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { user } = await requireUser();

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6 md:p-10">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">
          Signed in as {user.name} ({user.email})
        </p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>Keyword research</CardTitle>
          <CardDescription>
            See which sources AI search cites for a keyword, who it names, and what to write next.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/keyword-research" className={buttonVariants()}>
            Start researching
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
