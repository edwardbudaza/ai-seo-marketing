import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { getSession } from "@/lib/session";

export default async function AuthLayout({ children }: { children: ReactNode }) {
  if (await getSession()) redirect("/dashboard");

  return (
    <main className="flex min-h-svh items-center justify-center p-6">{children}</main>
  );
}
