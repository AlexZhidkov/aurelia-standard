import { describe, expect, it } from "vitest";
import { createInitialRunState } from "./engine.ts";
import { describePostMortemVerdict, formatElectionCountdown, renderPostMortemMetrics } from "./postMortem.ts";
import { renderPostMortemChartSvg } from "./postMortemChart.ts";
import type { GameRun, GameStatus, ScenarioId, TurnHistoryEntry } from "./types.ts";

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
  it("renders Sound-Money Mandate verdict for fiat-trap-4y WON", () => {
    const run = makeRun("fiat-trap-4y", "WON", {
      turn: 16,
      finalGrade: "S",
    });
    const verdict = describePostMortemVerdict(run);
    expect(verdict.tone).toBe("victory");
    expect(verdict.badge).toBe("Sound-Money Mandate");
    expect(verdict.title).toMatch(/Gold Standard|Re-elected|Mandate/i);
    expect(verdict.detail).not.toContain("32 quarters");
    expect(verdict.detail).not.toContain("8 years");
    expect(verdict.detail).not.toContain("fiat-trap-4y");
  });

  it("renders Honorable Defeat for fiat-trap-4y ELECTION_LOST with sound money intact", () => {
    const run = makeRun("fiat-trap-4y", "ELECTION_LOST", {
      turn: 16,
      finalGrade: "S",
      flags: {
        goldStandardActive: true,
        goldStandardEverSuspended: false,
        printTurnsCount: 0,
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
      "SOVEREIGN_DEFAULT",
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

  it("renders Road to Serfdom verdicts for fiat-trap-4y AUTHORITARIAN_OVERTIME collapses", () => {
    const statuses: GameStatus[] = [
      "ECONOMIC_COLLAPSE_INFLATION",
      "ECONOMIC_COLLAPSE_CAPITAL",
      "POLITICAL_COUP",
      "REGIME_COLLAPSE",
      "SOVEREIGN_DEFAULT",
    ];

    for (const status of statuses) {
      const run = makeRun("fiat-trap-4y", status, {
        phase: "AUTHORITARIAN_OVERTIME",
        turn: 24,
        maxTurns: 32,
      });
      const verdict = describePostMortemVerdict(run);
      expect(verdict.tone).toBe("collapse");
      expect(verdict.badge).toBe("Road to Serfdom");
      expect(verdict.detail).toMatch(/Year 4, Q4|re-election|Pyrrhic/i);
      expect(verdict.detail).not.toContain("Turn 16");
      expect(verdict.detail).not.toContain("fiat-trap-4y");
      expect(verdict.detail).not.toContain("mvp-first-cut-8y");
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
      ["SOVEREIGN_DEFAULT", "Sovereign Default"],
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
      "SOVEREIGN_DEFAULT",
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
    expect(formatElectionCountdown(1, 16)).toBe("15 Quarters to Year 4 Election");
    expect(formatElectionCountdown(15, 16)).toBe("1 Quarter to Year 4 Election");
    expect(formatElectionCountdown(16, 16)).toBe("Year 4 Election This Quarter");
  });

  it("formats 8-year cycle countdowns", () => {
    expect(formatElectionCountdown(7, 32)).toBe("9 Quarters to Election #1");
    expect(formatElectionCountdown(16, 32)).toBe("Election #1 This Quarter");
    expect(formatElectionCountdown(20, 32)).toBe("12 Quarters to Election #2");
  });

  it("formats AUTHORITARIAN_OVERTIME header label", () => {
    expect(formatElectionCountdown(17, 32, "AUTHORITARIAN_OVERTIME")).toBe(
      "Second Term · Emergency Rule",
    );
  });
});

function makeHistory(turns: number): TurnHistoryEntry[] {
  return Array.from({ length: turns }, (_, i) => ({
    turn: i + 1,
    decisionTitle: `Turn ${i + 1}`,
    taxRate: 15,
    moneyPrinted: 0,
    loanTaken: 0,
    debtRepaid: 0,
    taxRevenue: 150,
    inflationRate: 0.02 * i,
    realCapital: 100 - i,
    nominalGdp: 1000 + i * 120,
    moneySupply: 1000 + i * 50,
    approval: 55,
    treasuryCash: 150,
    foreignDebt: 0,
    goldStandardActive: i < 15,
    conceptTags: [],
  }));
}

describe("renderPostMortemChartSvg", () => {
  it("renders variable-length Term 1 runs (5 and 16 turns) without Term 2 boundary marker or scenario IDs", () => {
    const svg5 = renderPostMortemChartSvg(makeHistory(5));
    expect(svg5).toContain("Y1 Q1");
    expect(svg5).toContain("Y2 Q1");
    expect(svg5).not.toContain("Y4 Q4 · Term 2");
    expect(svg5).not.toContain("fiat-trap-4y");
    expect(svg5).not.toContain("mvp-first-cut-8y");

    const svg16 = renderPostMortemChartSvg(makeHistory(16));
    expect(svg16).toContain("Y1 Q1");
    expect(svg16).toContain("Y4 Q4");
    expect(svg16).not.toContain("Y4 Q4 · Term 2");
  });

  it("renders variable-length Overtime runs (17, 22, and 32 turns) with Term 2 boundary marker and no scenario IDs", () => {
    const svg17 = renderPostMortemChartSvg(makeHistory(17), { isOvertime: true });
    expect(svg17).toContain("Y1 Q1");
    expect(svg17).toContain("Y5 Q1");
    expect(svg17).toContain("Y4 Q4 · Term 2");
    expect(svg17).not.toContain("fiat-trap-4y");
    expect(svg17).not.toContain("mvp-first-cut-8y");

    const svg22 = renderPostMortemChartSvg(makeHistory(22), { isOvertime: true });
    expect(svg22).toContain("Y1 Q1");
    expect(svg22).toContain("Y6 Q2");
    expect(svg22).toContain("Y4 Q4 · Term 2");

    const svg32 = renderPostMortemChartSvg(makeHistory(32), { isOvertime: true });
    expect(svg32).toContain("Y1 Q1");
    expect(svg32).toContain("Y8 Q4");
    expect(svg32).toContain("Y4 Q4 · Term 2");
  });

  it("plots Nominal GDP alongside Real Capital, Money Supply, and Visible Inflation on a shared output baseline", () => {
    const history = makeHistory(6);
    const svg = renderPostMortemChartSvg(history);

    expect(svg).toContain('data-series="nominal-gdp"');
    expect(svg).toContain('data-series="real-capital"');
    expect(svg).toContain('data-series="money-supply"');
    expect(svg).toContain('data-series="inflation"');

    const extractPoints = (series: string): Array<[number, number]> => {
      const match = svg.match(new RegExp(`data-series="${series}"[^>]*points="([^"]+)"`));
      expect(match).not.toBeNull();
      return match![1]
        .trim()
        .split(/\s+/)
        .map((pair) => pair.split(",").map(Number) as [number, number]);
    };

    const gdpPts = extractPoints("nominal-gdp");
    const capPts = extractPoints("real-capital");
    // Turn 1: nominalGdp (1000) and realCapital * 10 (100 * 10 = 1000) start at the same Y
    expect(gdpPts[0][1]).toBeCloseTo(capPts[0][1], 1);
    // Final turn: Nominal GDP booms (1600) while Real Capital erodes (95), so Nominal GDP Y < Real Capital Y
    expect(gdpPts[gdpPts.length - 1][1]).toBeLessThan(capPts[capPts.length - 1][1]);
  });
});

describe("renderPostMortemMetrics", () => {
  it("includes Final Nominal GDP alongside Final Real Capital, Money Supply, Foreign Debt, and Score", () => {
    const history = makeHistory(4);
    const run = makeRun("fiat-trap-4y", "ELECTION_LOST", {
      turn: 4,
      finalScore: 72.5,
      history,
    });
    const html = renderPostMortemMetrics(run);

    expect(html).toContain("Final Nominal GDP:");
    expect(html).toContain("1,360");
    expect(html).toContain("Final Real Capital:");
    expect(html).toContain("97.0");
    expect(html).toContain("Money Supply:");
    expect(html).toContain("1150");
    expect(html).toContain("Foreign Debt:");
    expect(html).toContain("Score:");
    expect(html).toContain("72.5");
  });
});
