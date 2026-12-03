import { describe, expect, it } from "vitest";
import { generateSyntheticFallbackEvents } from "../exportEvents.ts";
import { indexEventCatalog, runSimulation } from "./runner.ts";
import {
  ALL_AGENTS,
  TIER1_PERSONAS,
  TIER1_STATIC_BASELINES,
  TIER2_AGENT,
  TIER3_AGENT,
} from "./agents.ts";

describe("three-tier simulation agents", () => {
  it("exports all required Tier 1, Tier 2, and Tier 3 agents", () => {
    expect(TIER1_PERSONAS).toHaveLength(6);
    expect(TIER1_STATIC_BASELINES).toHaveLength(12);
    expect(TIER2_AGENT.tier).toBe(2);
    expect(TIER3_AGENT.tier).toBe(3);
    expect(ALL_AGENTS).toHaveLength(20);
  });

  it("runs every agent across multiple seeds with zero unhandled funding or loan errors", () => {
    const catalog = indexEventCatalog(generateSyntheticFallbackEvents());
    const seeds = [1, 2, 3, 4, 5];

    for (const agent of ALL_AGENTS) {
      for (const seed of seeds) {
        const result = runSimulation(seed, catalog, agent);
        expect(result.status).not.toBe("ACTIVE");
        expect(result.finalTurn).toBeGreaterThanOrEqual(1);
      }
    }
  });
});
