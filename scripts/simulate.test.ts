import { describe, expect, it } from "vitest";
import { generateSyntheticFallbackEvents } from "./exportEvents.ts";
import { populistPrinter } from "./sim/agents.ts";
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
});
