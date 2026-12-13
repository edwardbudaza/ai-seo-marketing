/**
 * Deletes throwaway test users from a NON-PRODUCTION database. Foreign-key cascades remove
 * their sessions, accounts, reports, usage events and subscriptions.
 *
 *   node scripts/cleanup-test-data.mjs [--older-than-minutes 60] [--max-rows 200] [--apply] [--force]
 *
 * Dry run unless --apply is passed.
 */
import { neon } from "@neondatabase/serverless";

// example.com is reserved (RFC 2606): no real person owns an address there.
const EMAIL_PATTERN = "test-%@example.com";
const MIN_AGE_FLOOR_MINUTES = 10;

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index === -1 ? fallback : args[index + 1];
};
const apply = args.includes("--apply");
const force = args.includes("--force");
const minutes = Number(option("--older-than-minutes", "60"));
const maxRows = Number(option("--max-rows", "200"));

function refuse(message, code = 2) {
  console.error(`Refusing to run: ${message}`);
  process.exit(code);
}

if (process.env.ALLOW_TEST_DATA_CLEANUP !== "non-production") {
  refuse('ALLOW_TEST_DATA_CLEANUP must be "non-production". Never point this at the production database.');
}
const url = process.env.DATABASE_URL;
if (!url) refuse("DATABASE_URL is not set.");
if (!Number.isInteger(minutes) || minutes < MIN_AGE_FLOOR_MINUTES) {
  refuse(`--older-than-minutes must be an integer of at least ${MIN_AGE_FLOOR_MINUTES}, so in-flight test runs are never touched.`);
}

const sql = neon(url);

const candidates = await sql`
  select email, "createdAt"
  from "user"
  where email like ${EMAIL_PATTERN}
    and "createdAt" < now() - make_interval(mins => ${minutes}::int)
  order by "createdAt"
`;

console.log(`${candidates.length} test user(s) older than ${minutes} min match ${EMAIL_PATTERN}`);
for (const row of candidates.slice(0, 5)) {
  console.log(`  ${row.email}  (${new Date(row.createdAt).toISOString()})`);
}
if (candidates.length > 5) console.log(`  ...and ${candidates.length - 5} more`);

if (candidates.length === 0) process.exit(0);
if (!apply) {
  console.log("Dry run. Re-run with --apply to delete.");
  process.exit(0);
}
if (candidates.length > maxRows && !force) {
  refuse(`${candidates.length} rows exceeds --max-rows ${maxRows}. Check the pattern, then pass --force if this is intended.`, 3);
}

const deleted = await sql`
  delete from "user"
  where email like ${EMAIL_PATTERN}
    and "createdAt" < now() - make_interval(mins => ${minutes}::int)
  returning email
`;
console.log(`Deleted ${deleted.length} test user(s); their dependent rows cascaded.`);
