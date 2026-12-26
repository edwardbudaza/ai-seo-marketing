import { describe, expect, it, vi } from "vitest";

import { checkDailyCaps, readCaps, startOfUtcDay, type UsageDb } from "./usage";

const caps = { perUserPerDay: 3, globalPerDay: 10 };

function fakeDb(counts: { global: number; user: number }) {
  const count = vi.fn(async ({ where }: Parameters<UsageDb["usageEvent"]["count"]>[0]) =>
    where.userId ? counts.user : counts.global,
  );
  return { db: { usageEvent: { count } } as UsageDb, count };
}

describe("checkDailyCaps", () => {
  it("allows a report under both caps, counting from the start of the UTC day", async () => {
    const { db, count } = fakeDb({ global: 2, user: 1 });
    const now = new Date("2026-12-18T15:30:00Z");
    expect(await checkDailyCaps(db, "u1", caps, now)).toBe("ok");
    expect(count.mock.calls[0][0].where.createdAt.gte).toEqual(new Date("2026-12-18T00:00:00Z"));
  });

  it("stops one user at their own cap", async () => {
    expect(await checkDailyCaps(fakeDb({ global: 2, user: 3 }).db, "u1", caps)).toBe("user_cap");
  });

  it("stops everyone at the global cap, and checks it first", async () => {
    const { db, count } = fakeDb({ global: 10, user: 0 });
    expect(await checkDailyCaps(db, "u1", caps)).toBe("global_cap");
    expect(count).toHaveBeenCalledTimes(1);
  });
});

describe("startOfUtcDay", () => {
  it("is midnight UTC", () => {
    expect(startOfUtcDay(new Date("2026-12-18T23:59:59Z"))).toEqual(new Date("2026-12-18T00:00:00Z"));
  });
});

describe("readCaps", () => {
  it("defaults to 5 per user and 100 in total", () => {
    expect(readCaps({})).toEqual({ perUserPerDay: 5, globalPerDay: 100 });
  });

  it("reads overrides, and rejects nonsense instead of silently opening the cap", () => {
    expect(readCaps({ DAILY_REPORT_CAP_USER: "2", DAILY_REPORT_CAP_GLOBAL: "20" })).toEqual({ perUserPerDay: 2, globalPerDay: 20 });
    expect(() => readCaps({ DAILY_REPORT_CAP_USER: "-1" })).toThrow();
    expect(() => readCaps({ DAILY_REPORT_CAP_GLOBAL: "lots" })).toThrow();
  });
});
