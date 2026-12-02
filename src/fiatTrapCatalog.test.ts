import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { validateFiatTrapCatalog } from "./fiatTrapCatalog.ts";

function loadSeedJson(filename: string): unknown[] {
  const path = resolve(process.cwd(), "scripts/seed", filename);
  return JSON.parse(readFileSync(path, "utf8")) as unknown[];
}

describe("validateFiatTrapCatalog", () => {
  it("validates the extracted 44 events and 66 briefings with zero errors", () => {
    const events = loadSeedJson("fiat-trap-4y-events.json");
    const briefings = loadSeedJson("fiat-trap-4y-briefings.json");

    expect(validateFiatTrapCatalog(events, briefings)).toEqual([]);
  });

  it("rejects unknown delta keys and mismatched crisisType", () => {
    const events = loadSeedJson("fiat-trap-4y-events.json") as Array<
      Record<string, unknown>
    >;
    const briefings = loadSeedJson("fiat-trap-4y-briefings.json");

    const mutatedEvents = structuredClone(events);
    const routine = mutatedEvents.find((e) => e.kind === "routine");
    expect(routine).toBeDefined();
    routine!.crisisType = "GOLD_RUN";
    const choices = routine!.choices as Array<{ deltas: Record<string, unknown> }>;
    choices[0].deltas.bogusMetric = 5;

    const crisis = mutatedEvents.find((e) => e.kind === "crisis");
    expect(crisis).toBeDefined();
    delete crisis!.crisisType;

    const errors = validateFiatTrapCatalog(mutatedEvents, briefings);
    expect(errors.some((e) => e.includes("must not have crisisType"))).toBe(true);
    expect(errors.some((e) => e.includes('unknown delta key "bogusMetric"'))).toBe(true);
    expect(errors.some((e) => e.includes("missing valid crisisType"))).toBe(true);
  });

  it("rejects mismatched channelRegime in briefings", () => {
    const events = loadSeedJson("fiat-trap-4y-events.json");
    const briefings = loadSeedJson("fiat-trap-4y-briefings.json") as Array<
      Record<string, unknown>
    >;

    const mutatedBriefings = structuredClone(briefings);
    mutatedBriefings[0].channelRegime = "press:wrong_regime";

    const errors = validateFiatTrapCatalog(events, mutatedBriefings);
    expect(errors.some((e) => e.includes("channelRegime"))).toBe(true);
  });
});
