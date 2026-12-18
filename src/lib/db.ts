import { cache } from "react";

import { createDb } from "@/lib/db-core";

/** The per-request client for pages and route handlers. React's cache() de-duplicates calls within one render. */
export const getDb = cache(() => createDb(process.env.DATABASE_URL!));
