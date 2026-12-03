import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { GameEvent } from "../src/types.ts";
import { generateSyntheticFallbackEvents } from "./exportEvents.ts";
import {
  TIER1_STATIC_BASELINES,
  TIER3_AGENT,
  cautiousSoundMoney,
  highSkillStrategist,
  populistPrinter,
} from "./sim/agents.ts";
import { parseSeedRange } from "./sim/rng.ts";
import { indexEventCatalog, runSimulation } from "./sim/runner.ts";
import {
  computeCardTelemetry,
  formatMarkdownReport,
  summarizeAgentRuns,
  type BaselineReport,
} from "./simulate.ts";

describe("simulate report aggregation", () => {
  it("summarizes agent outcomes, percentiles, and markdown output", () => {
    const events = generateSyntheticFallbackEvents();
    const catalog = indexEventCatalog(events);
    const results = [1, 2, 3, 4, 5].map((seed) =>
      runSimulation(seed, catalog, populistPrinter),
    );

    const summary = summarizeAgentRuns(populistPrinter, results);
    expect(summary.runs).toBe(5);
    expect(summary.policyId).toBe("populist_printer");

    const cardTelemetry = computeCardTelemetry(events, results);
    expect(cardTelemetry).toHaveLength(44);

    const report: BaselineReport = {
      generatedAt: "2026-12-03T00:00:00.000Z",
      fixturePath: "scripts/fixtures/fiat-trap-4y-events.json",
      eventCount: events.length,
      seedSpec: "1..5",
      seedCount: 5,
      durationMs: 12,
      deadSeedCount: 0,
      deadSeeds: [],
      agents: [summary],
      cardTelemetry,
    };

    const md = formatMarkdownReport(report);
    expect(md).toContain("# Stage 1 Baseline Simulation Report");
    expect(md).toContain("Populist Printer (Tier 1)");
    expect(md).toContain("Sound-Money Mandate Win Rate");
  });

  it("passes 200-seed holdout CI smoke check with 0% loophole wins and 0% dead seeds", () => {
    const fixturePath = resolve(
      process.cwd(),
      "scripts/fixtures/fiat-trap-4y-events.rebalanced.json",
    );
    const events = JSON.parse(readFileSync(fixturePath, "utf8")) as GameEvent[];
    const catalog = indexEventCatalog(events);
    const seeds = parseSeedRange("10001..10200");
    const static25Cheapest = TIER1_STATIC_BASELINES.find(
      (a) => a.id === "static_t25_cheapest",
    )!;

    const agents = [
      populistPrinter,
      cautiousSoundMoney,
      highSkillStrategist,
      static25Cheapest,
      TIER3_AGENT,
    ];

    for (const agent of agents) {
      const runs = seeds.map((s) => runSimulation(s, catalog, agent));
      expect(runs).toHaveLength(200);

      for (const r of runs) {
        if (r.status === "WON") {
          expect(r.passedSoundMoneyCriteria).toBe(true);
          expect(r.printedEver).toBe(false);
          expect(r.suspendedGoldEver).toBe(false);
        }
      }

      if (agent.id === "populist_printer" || agent.id === "static_t25_cheapest") {
        expect(runs.filter((r) => r.status === "WON")).toHaveLength(0);
      }

      if (agent.id === "high_skill_strategist") {
        const wins = runs.filter((r) => r.status === "WON").length;
        expect(wins).toBeGreaterThan(20);
      }

      if (agent.id === "tier3_exploit_hunter") {
        const deadSeeds = runs.filter(
          (r) =>
            r.finalTurn <= 6 &&
            r.status !== "ACTIVE" &&
            r.status !== "WON" &&
            r.status !== "ELECTION_LOST",
        );
        expect(deadSeeds).toHaveLength(0);
      }
    }
  });
});
