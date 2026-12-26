import { describe, expect, it } from "vitest";

import { ENGINES } from "@/lib/engines/registry";
import type { EngineId } from "@/lib/engines/ids";

import { downloadSnapshot } from "./client";

/**
 * Opt-in: downloads a snapshot that already exists on Bright Data (downloading is free) and runs it through
 * the same code the workflow uses, reporting the CPU it took. Skipped unless the variables are set:
 *
 *   BD_KEY=... BD_SNAPSHOT=sd_... BD_ENGINE=google_aimode npx vitest run src/lib/brightdata/live.smoke.test.ts
 */
const key = process.env.BD_KEY;
const snapshot = process.env.BD_SNAPSHOT;
const engine = (process.env.BD_ENGINE ?? "chatgpt") as EngineId;

describe.skipIf(!key || !snapshot)("live snapshot download", () => {
  it("downloads and normalises a real snapshot within a small CPU budget", async () => {
    const before = process.cpuUsage();
    let records = 0;
    let answers = 0;
    let citations = 0;

    for await (const record of downloadSnapshot(key!, snapshot!)) {
      records += 1;
      const normalized = ENGINES[engine].normalize(record);
      if (normalized) {
        answers += 1;
        citations += normalized.citations.length;
      }
    }

    const cpu = process.cpuUsage(before);
    const cpuMs = Math.round((cpu.user + cpu.system) / 1000);
    console.log(`${snapshot}: ${records} records, ${answers} usable answers, ${citations} citations, ${cpuMs} ms CPU`);

    expect(answers).toBeGreaterThan(0);
    expect(cpuMs).toBeLessThan(3000);
  }, 120_000);
});
