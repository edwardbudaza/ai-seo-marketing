import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getAuth } from "@/lib/auth";

/** The current session, or null. Cached for the duration of a request. */
export const getSession = cache(async () => {
  // Read the headers first: that tells Next this render is dynamic
  // before auth is constructed, so nothing runs at build time.
  const requestHeaders = await headers();
  return getAuth().api.getSession({ headers: requestHeaders });
});

/** For pages: the session, or a redirect to sign-in. */
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session;
}
