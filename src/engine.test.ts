import { describe, expect, it } from "vitest";
import {
  areEmergencyLeversUnlocked,
  classifyRegime,
  computeFinalScore,
  computeSocietyGrade,
  createInitialRunState,
  determineNextEventKind,
  formatChoiceSummary,
  formatTurnCalendar,
  getMaxMoneyPrint,
  getScenarioConfig,
  MILD_APPROVAL_LOSS_LABELS,
  resolveTurn,
  SCENARIO_CONFIGS,
} from "./engine.ts";
import type { TurnDecisionInput } from "./types.ts";

function baseDecision(overrides: Partial<TurnDecisionInput> = {}): TurnDecisionInput {
  return {
    choiceId: "c1",
    choiceTitle: "Maintain Steady Course",
    choiceDeltas: {},
    taxRate: 15,
    moneyPrinted: 0,
    emergencyActions: {},
    ...overrides,
  };
}

describe("Economic Engine", () => {
  it("initializes Turn 1 with spec baseline values", () => {
    const run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    expect(run.scenarioId).toBe("mvp-first-cut-8y");
    expect(run.phase).toBe("TERM_1");
    expect(run.turn).toBe(1);
    expect(run.maxTurns).toBe(32);
    expect(run.status).toBe("ACTIVE");
    expect(run.vars.goldReserves).toBe(1000);
    expect(run.vars.moneySupply).toBe(1000);
    expect(run.vars.realCapital).toBe(100);
    expect(run.vars.timePreference).toBe(20);
    expect(run.vars.foreignDebt).toBe(0);
    expect(run.vars.approval).toBe(60);
    expect(run.vars.treasuryCash).toBe(150);
    expect(run.flags.goldStandardActive).toBe(true);
    expect(run.flags.pressCensoredTurns).toBe(0);
    expect(run.shocks.nextShockTurn).toBe(4);
  });

  it("parameterizes initial run state and Cantillon/shock cadence via ScenarioConfig", () => {
    expect(SCENARIO_CONFIGS["mvp-first-cut-8y"].term1MaxTurns).toBe(32);
    expect(getScenarioConfig("fiat-trap-4y").cantillonLagTurns).toBe(2);

    let run = createInitialRunState("run-ft4", "fiat-trap-4y", () => 0);
    expect(run.scenarioId).toBe("fiat-trap-4y");
    expect(run.phase).toBe("TERM_1");
    expect(run.maxTurns).toBe(16);
    expect(run.shocks.nextShockTurn).toBe(2);

    run.flags.goldStandardActive = false;
    run = resolveTurn(run, baseDecision({ moneyPrinted: 200 }));
    expect(run.cantillonQueue).toEqual([{ dueTurn: 3, moneyAdded: 200 }]);

    run.turn = 2;
    const next = determineNextEventKind(run, () => 0.99);
    expect(next).toEqual({ kind: "shock", nextShockTurn: 5 });
  });

  it("defaults createInitialRunState to fiat-trap-4y Term 1", () => {
    const run = createInitialRunState("run-default", undefined, () => 0);
    expect(run.scenarioId).toBe("fiat-trap-4y");
    expect(run.phase).toBe("TERM_1");
    expect(run.maxTurns).toBe(16);
  });

  it("finishes optimal pure sound-money 16-turn fiat-trap-4y run in Honorable Defeat (ELECTION_LOST, Grade S/A)", () => {
    let run = createInitialRunState("sim-sound", "fiat-trap-4y", () => 0);
    for (let t = 1; t <= 16; t++) {
      expect(run.status).toBe("ACTIVE");
      expect(run.turn).toBe(t);
      run = resolveTurn(run, baseDecision({ taxRate: 15, moneyPrinted: 0 }));
    }

    expect(run.status).toBe("ELECTION_LOST");
    expect(run.endReason).toBe("ELECTION_LOST");
    expect(run.flags.goldStandardActive).toBe(true);
    expect(run.vars.moneySupply).toBe(1000);
    expect(run.vars.approval).toBeGreaterThan(15);
    expect(run.vars.approval).toBeLessThan(50);
    expect(run.vars.realCapital).toBeGreaterThan(120);
    expect(["S", "A"]).toContain(run.finalGrade);
  });

  it("collapses reckless money-printing fiat-trap-4y run in Term 1 before Turn 16", () => {
    let run = createInitialRunState("sim-print", "fiat-trap-4y", () => 0);
    for (let t = 1; t <= 15; t++) {
      if (run.status !== "ACTIVE") break;
      run = resolveTurn(
        run,
        baseDecision({
          taxRate: 15,
          moneyPrinted: 500,
          emergencyActions: t === 1 ? { suspendGold: true } : {},
        }),
      );
    }

    expect(run.turn).toBeLessThan(16);
    expect(["ECONOMIC_COLLAPSE_INFLATION", "ECONOMIC_COLLAPSE_CAPITAL"]).toContain(run.status);
  });

  it("erodes realCapital faster in fiat-trap-4y than mvp-first-cut-8y under high timePreference", () => {
    const fiatRun = createInitialRunState("cmp-ft4", "fiat-trap-4y", () => 0);
    fiatRun.flags.goldStandardActive = false;
    fiatRun.vars.timePreference = 70;

    const mvpRun = createInitialRunState("cmp-mvp", "mvp-first-cut-8y", () => 0);
    mvpRun.flags.goldStandardActive = false;
    mvpRun.vars.timePreference = 70;

    const nextFiat = resolveTurn(fiatRun, baseDecision());
    const nextMvp = resolveTurn(mvpRun, baseDecision());

    expect(nextFiat.vars.realCapital).toBeLessThan(nextMvp.vars.realCapital);
  });

  it("formats 4-year election calendar for Turn 1 and Turn 16", () => {
    expect(formatTurnCalendar(1, 16)).toEqual({
      year: 1,
      quarter: 1,
      quartersToElection: 15,
      electionNumber: 1,
    });
    expect(formatTurnCalendar(16, 16)).toEqual({
      year: 4,
      quarter: 4,
      quartersToElection: 0,
      electionNumber: 1,
    });
  });

  it("blocks money printing while gold standard is active and gold <= moneySupply", () => {
    const run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    expect(getMaxMoneyPrint(run.vars, run.flags)).toBe(0);

    run.vars.goldReserves = 1200;
    expect(getMaxMoneyPrint(run.vars, run.flags)).toBe(200);

    run.flags.goldStandardActive = false;
    expect(getMaxMoneyPrint(run.vars, run.flags)).toBe(500);
  });

  it("allows suspending the gold standard even when emergency levers are locked", () => {
    let run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    expect(areEmergencyLeversUnlocked(run.vars, 0)).toBe(false);
    expect(run.flags.goldStandardActive).toBe(true);

    run = resolveTurn(
      run,
      baseDecision({
        moneyPrinted: 200,
        emergencyActions: { suspendGold: true },
      }),
    );

    expect(run.flags.goldStandardActive).toBe(false);
    expect(run.vars.moneySupply).toBe(1200);
    expect(run.history[run.history.length - 1].conceptTags).toContain("FIAT_TRANSITION");
  });

  it("models the 3-turn Cantillon delay: approval boost now, inflation spike 3 turns later", () => {
    let run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    run.flags.goldStandardActive = false;
    run.vars.treasuryCash = 20; // unlock emergency levers if needed

    // Turn 1: Print 300
    run = resolveTurn(run, baseDecision({ moneyPrinted: 300 }));
    expect(run.vars.moneySupply).toBe(1300);
    expect(run.cantillonQueue).toEqual([{ dueTurn: 4, moneyAdded: 300 }]);
    // Approval boosted by +10 (min(12, 300/30)), plus +2 capital growth = 72
    expect(run.vars.approval).toBeGreaterThan(68);
    expect(run.history[run.history.length - 1].inflationRate).toBeCloseTo(0.0346, 3);

    // Turn 2 & 3: No printing, queue still pending
    run = resolveTurn(run, baseDecision());
    expect(run.cantillonQueue.length).toBe(1);
    run = resolveTurn(run, baseDecision());
    expect(run.cantillonQueue.length).toBe(1);

    // Turn 4: 300 matures!
    run = resolveTurn(run, baseDecision());
    expect(run.cantillonQueue.length).toBe(0);
    const turn4Entry = run.history[run.history.length - 1];
    // maturedPrint/moneySupply * 1.8 + backing gap = (300/1300)*1.8 + (300/1300)*0.15 ≈ 0.45
    expect(turn4Entry.inflationRate).toBeGreaterThan(0.4);
    expect(turn4Entry.conceptTags).toContain("CANTILLON_EFFECT");
  });

  it("represses visible inflation during price controls and explodes black market afterward", () => {
    let run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    run.flags.goldStandardActive = false;
    run.vars.moneySupply = 1500; // backingRatio = 1000/1500 = 0.667 -> rawInflation ~ 0.05
    run.vars.treasuryCash = 20; // unlocks emergency levers

    // Turn 1: Enact price controls (2 turns)
    run = resolveTurn(
      run,
      baseDecision({ emergencyActions: { enactPriceControls: true } }),
    );
    expect(run.flags.priceControlsTurnsLeft).toBe(1);
    expect(run.flags.blackMarketSeverity).toBeGreaterThan(0);
    expect(run.history[run.history.length - 1].inflationRate).toBe(0.02);

    // Turn 2: Still under price controls
    run = resolveTurn(run, baseDecision());
    expect(run.flags.priceControlsTurnsLeft).toBe(0);
    expect(run.history[run.history.length - 1].inflationRate).toBe(0.02);

    // Turn 3: Controls expire -> repressed inflation explodes
    run = resolveTurn(run, baseDecision());
    expect(run.history[run.history.length - 1].inflationRate).toBeGreaterThan(0.08);
  });

  it("triggers hyperinflation collapse when visibleInflation > 0.50", () => {
    let run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    run.flags.goldStandardActive = false;
    run.vars.moneySupply = 1500;
    run.cantillonQueue = [{ dueTurn: 1, moneyAdded: 500 }];

    run = resolveTurn(run, baseDecision());
    expect(run.status).toBe("ECONOMIC_COLLAPSE_INFLATION");
    expect(run.finalGrade).not.toBeNull();
  });

  it("triggers capital destruction when realCapital < 20", () => {
    let run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    run.vars.realCapital = 15;
    run = resolveTurn(run, baseDecision());
    expect(run.status).toBe("ECONOMIC_COLLAPSE_CAPITAL");
  });

  it("triggers political coup when approval < 15", () => {
    let run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    run.vars.approval = 10;
    run = resolveTurn(run, baseDecision());
    expect(run.status).toBe("POLITICAL_COUP");
  });

  it("checks election defeat at Turn 16 and Turn 32 if approval < 50", () => {
    let run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    run.turn = 16;
    run.vars.approval = 40;
    run = resolveTurn(run, baseDecision());
    expect(run.status).toBe("ELECTION_LOST");

    let winRun = createInitialRunState("run-2", "mvp-first-cut-8y", () => 0);
    winRun.turn = 32;
    winRun.vars.approval = 70;
    winRun = resolveTurn(winRun, baseDecision());
    expect(winRun.status).toBe("WON");
    expect(winRun.finalScore).not.toBeNull();
    expect(winRun.finalGrade).toBe("A");
  });

  it("grades sound-money high-capital runs as S or A", () => {
    const score = computeFinalScore(
      {
        goldReserves: 1000,
        moneySupply: 1000,
        realCapital: 120,
        timePreference: 15,
        foreignDebt: 0,
        approval: 75,
        treasuryCash: 300,
      },
      {
        goldStandardActive: true,
        priceControlsTurnsLeft: 0,
        blackMarketSeverity: 0,
        capitalGrowthPenaltyTurns: 0,
      },
    );
    expect(score).toBe(112);
    expect(computeSocietyGrade(score)).toBe("S");
    expect(computeSocietyGrade(95)).toBe("A");
    expect(computeSocietyGrade(80)).toBe("B");
    expect(computeSocietyGrade(65)).toBe("C");
    expect(computeSocietyGrade(50)).toBe("D");
    expect(computeSocietyGrade(30)).toBe("F");
  });

  it("unlocks emergency levers when treasuryCash < 50 or inflation > 0.15", () => {
    const run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    expect(areEmergencyLeversUnlocked(run.vars, 0)).toBe(false);
    expect(areEmergencyLeversUnlocked({ ...run.vars, treasuryCash: 49 }, 0)).toBe(true);
    expect(areEmergencyLeversUnlocked(run.vars, 0.16)).toBe(true);
  });

  it("selects state-driven crises before shocks or routine events", () => {
    const run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    expect(determineNextEventKind(run, () => 0).kind).toBe("routine");

    run.turn = 4;
    expect(determineNextEventKind(run, () => 0).kind).toBe("shock");

    run.flags.blackMarketSeverity = 35;
    expect(determineNextEventKind(run, () => 0)).toMatchObject({
      kind: "crisis",
      crisisType: "EMPTY_SHELVES",
    });

    run.vars.goldReserves = 300;
    expect(determineNextEventKind(run, () => 0)).toMatchObject({
      kind: "crisis",
      crisisType: "GOLD_RUN",
    });
  });

  it("classifies regimes and formats turn calendar", () => {
    const run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
    expect(classifyRegime(run)).toBe("gold_calm");

    run.turn = 14;
    expect(classifyRegime(run)).toBe("pre_election");

    expect(formatTurnCalendar(7, 32)).toEqual({
      year: 2,
      quarter: 3,
      quartersToElection: 9,
      electionNumber: 1,
    });
  });
});

describe("formatChoiceSummary", () => {
  it("returns neutral consensus message when deltas are empty or zero", () => {
    expect(formatChoiceSummary({})).toBe("Maintains policy consensus");
    expect(
      formatChoiceSummary({
        treasuryCash: 0,
        approval: 0,
        realCapital: 0,
        goldReserves: 0,
        timePreference: 0,
        blackMarketSeverity: 0,
        capitalGrowthPenaltyTurns: 0,
        suspendGold: false,
      }),
    ).toBe("Maintains policy consensus");
  });

  it("distinguishes mild and strong tiers for approval and treasuryCash", () => {
    expect(formatChoiceSummary({ approval: 4, treasuryCash: -50 })).toBe(
      "Fiscal stimulus spend · Builds popular mandate",
    );
    expect(formatChoiceSummary({ approval: 8, treasuryCash: -100 })).toBe(
      "Major public outlay · Surging popular mandate",
    );
    MILD_APPROVAL_LOSS_LABELS.forEach((label, idx) => {
      expect(
        formatChoiceSummary(
          { approval: -3, treasuryCash: 40 },
          () => idx / MILD_APPROVAL_LOSS_LABELS.length,
        ),
      ).toBe(`Strengthens treasury balance · ${label}`);
    });
    const defaultMildNeg = formatChoiceSummary({ approval: -3, treasuryCash: 40 });
    expect(MILD_APPROVAL_LOSS_LABELS.map((l) => `Strengthens treasury balance · ${l}`)).toContain(
      defaultMildNeg,
    );
    expect(defaultMildNeg).not.toMatch(/\d/);
    expect(formatChoiceSummary({ approval: -8, treasuryCash: 100 })).toBe(
      "Major treasury windfall · Severe working-class backlash",
    );
  });

  it("formats remaining deltas with mild and strong tiers and contains no digits", () => {
    const mild = formatChoiceSummary({
      realCapital: 3,
      goldReserves: -50,
      timePreference: 3,
      blackMarketSeverity: -3,
      capitalGrowthPenaltyTurns: 2,
    });
    expect(mild).toBe(
      "Boosts economic capacity · Draws down idle reserves · Lifts consumer demand · Curbs informal markets · Temporary growth drag",
    );
    expect(mild).not.toMatch(/\d/);

    const strong = formatChoiceSummary({
      suspendGold: true,
      realCapital: -6,
      goldReserves: 150,
      timePreference: -6,
      blackMarketSeverity: 6,
      capitalGrowthPenaltyTurns: 3,
    });
    expect(strong).toBe(
      "Modernizes monetary policy · Severe output contraction · Major reserve expansion · Sharp spending slowdown · Widespread informal leakage · Prolonged growth drag",
    );
    expect(strong).not.toMatch(/\d/);
  });
});
