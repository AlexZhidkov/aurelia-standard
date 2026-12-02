import { describe, expect, it } from "vitest";
import { createInitialRunState } from "./engine.ts";
import { describePostMortemVerdict, formatElectionCountdown } from "./postMortem.ts";
import type { GameRun, GameStatus, ScenarioId } from "./types.ts";

function makeRun(
  scenarioId: ScenarioId,
  status: GameStatus,
  overrides: Partial<GameRun> = {},
): GameRun {
  const base = createInitialRunState("test-run", scenarioId, () => 0);
  return {
    ...base,
    status,
    endReason: status,
    ...overrides,
  };
}

describe("describePostMortemVerdict", () => {
  it("renders Honorable Defeat for fiat-trap-4y ELECTION_LOST with sound money intact", () => {
    const run = makeRun("fiat-trap-4y", "ELECTION_LOST", {
      turn: 16,
      finalGrade: "S",
      flags: {
        goldStandardActive: true,
        priceControlsTurnsLeft: 0,
        blackMarketSeverity: 0,
        capitalGrowthPenaltyTurns: 0,
      },
    });
    const verdict = describePostMortemVerdict(run);
    expect(verdict.tone).toBe("honorable");
    expect(verdict.badge).toBe("Honorable Defeat");
    expect(verdict.title).toMatch(/Sound Money|Republic/i);
    expect(verdict.detail).toMatch(/sound money|gold|intact|Grade/i);
  });

  it("renders Term 1 Collapse verdicts for fiat-trap-4y early collapses", () => {
    const statuses: GameStatus[] = [
      "ECONOMIC_COLLAPSE_INFLATION",
      "ECONOMIC_COLLAPSE_CAPITAL",
      "POLITICAL_COUP",
    ];

    for (const status of statuses) {
      const run = makeRun("fiat-trap-4y", status, { turn: 9 });
      const verdict = describePostMortemVerdict(run);
      expect(verdict.tone).toBe("collapse");
      expect(verdict.badge).toBe("Term 1 Collapse");
      expect(verdict.title.length).toBeGreaterThan(0);
      expect(verdict.detail.length).toBeGreaterThan(0);
    }
  });

  it("preserves exact mvp-first-cut-8y Post-Mortem titles and badge", () => {
    const cases: Array<[GameStatus, string]> = [
      ["WON", "Full Term Completed"],
      ["ECONOMIC_COLLAPSE_INFLATION", "Hyperinflation Collapse"],
      ["ECONOMIC_COLLAPSE_CAPITAL", "Capital Destruction"],
      ["POLITICAL_COUP", "Cabinet Overthrown"],
      ["ELECTION_LOST", "Election Defeat"],
      ["REGIME_COLLAPSE", "Regime Collapse"],
    ];

    for (const [status, expectedTitle] of cases) {
      const verdict = describePostMortemVerdict(makeRun("mvp-first-cut-8y", status));
      expect(verdict.badge).toBe("The Austrian Post-Mortem");
      expect(verdict.title).toBe(expectedTitle);
    }
  });

  it("never leaks internal Scenario IDs in verdict text", () => {
    const scenarios: ScenarioId[] = ["fiat-trap-4y", "mvp-first-cut-8y"];
    const statuses: GameStatus[] = [
      "WON",
      "ELECTION_LOST",
      "ECONOMIC_COLLAPSE_INFLATION",
      "ECONOMIC_COLLAPSE_CAPITAL",
      "POLITICAL_COUP",
      "REGIME_COLLAPSE",
    ];

    for (const scenarioId of scenarios) {
      for (const status of statuses) {
        const verdict = describePostMortemVerdict(makeRun(scenarioId, status));
        const combined = `${verdict.badge} ${verdict.title} ${verdict.detail}`;
        expect(combined).not.toContain("fiat-trap-4y");
        expect(combined).not.toContain("mvp-first-cut-8y");
      }
    }
  });
});

describe("formatElectionCountdown", () => {
  it("formats 4-year cycle countdowns", () => {
    expect(formatElectionCountdown(1, 16)).toBe("15 Turns to Year 4 Election");
    expect(formatElectionCountdown(15, 16)).toBe("1 Turn to Year 4 Election");
    expect(formatElectionCountdown(16, 16)).toBe("Year 4 Election This Turn");
  });

  it("formats 8-year cycle countdowns", () => {
    expect(formatElectionCountdown(7, 32)).toBe("9 Turns to Election #1");
    expect(formatElectionCountdown(16, 32)).toBe("Election #1 This Turn");
    expect(formatElectionCountdown(20, 32)).toBe("12 Turns to Election #2");
  });
});
