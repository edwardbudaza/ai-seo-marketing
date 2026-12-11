import { headers } from "next/headers";

import { SignOutButton } from "@/components/auth/sign-out-button";
import { getAuth } from "@/lib/auth";

export default async function DashboardPage() {
  const session = await getAuth().api.getSession({ headers: await headers() });

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-8">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="text-muted-foreground">
        Signed in as {session?.user.name} ({session?.user.email})
      </p>
      <SignOutButton />
    </main>
  );
}
