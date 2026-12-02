import { describe, expect, it } from "vitest";
import {
  classifyRegime,
  computeFinalScore,
  computeSocietyGrade,
  createInitialRunState,
  determineNextEventKind,
  evaluateTurnFundability,
  ForeignLoanUnavailableError,
  formatChoiceSummary,
  formatChoiceTreasuryDelta,
  formatTurnCalendar,
  getMaxMoneyPrint,
  getScenarioConfig,
  InsufficientTreasuryError,
  isForeignLoanAvailable,
  MILD_APPROVAL_LOSS_LABELS,
  projectQuarterlyBudget,
  resolveSovereignDefault,
  resolveTurn,
  SCENARIO_CONFIGS,
} from "./engine.ts";
import type { PolicyChoice, TurnDecisionInput } from "./types.ts";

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

  it("transitions fiat-trap-4y Turn 16 with approval >= 50 into AUTHORITARIAN_OVERTIME", () => {
    let run = createInitialRunState("ft4-ot", "fiat-trap-4y", () => 0);
    run.turn = 16;
    run.vars.approval = 55;

    run = resolveTurn(run, baseDecision());
    expect(run.status).toBe("ACTIVE");
    expect(run.phase).toBe("AUTHORITARIAN_OVERTIME");
    expect(run.maxTurns).toBe(32);
    expect(run.turn).toBe(17);
  });

  it("escalates inflation and capital decay each turn in AUTHORITARIAN_OVERTIME", () => {
    const run17 = createInitialRunState("ft4-decay-17", "fiat-trap-4y", () => 0);
    run17.phase = "AUTHORITARIAN_OVERTIME";
    run17.maxTurns = 32;
    run17.turn = 17;

    const run21 = createInitialRunState("ft4-decay-21", "fiat-trap-4y", () => 0);
    run21.phase = "AUTHORITARIAN_OVERTIME";
    run21.maxTurns = 32;
    run21.turn = 21;

    const after17 = resolveTurn(run17, baseDecision());
    const after21 = resolveTurn(run21, baseDecision());

    expect(after21.history[after21.history.length - 1].inflationRate).toBeGreaterThan(
      after17.history[after17.history.length - 1].inflationRate,
    );
    expect(after21.vars.realCapital).toBeLessThan(after17.vars.realCapital);
  });

  it("forces REGIME_COLLAPSE at Turn 32 in AUTHORITARIAN_OVERTIME (never WON)", () => {
    let run = createInitialRunState("ft4-t32", "fiat-trap-4y", () => 0);
    run.phase = "AUTHORITARIAN_OVERTIME";
    run.maxTurns = 32;
    run.turn = 32;
    run.vars.approval = 75;
    run.vars.realCapital = 90;

    run = resolveTurn(run, baseDecision());
    expect(run.status).toBe("REGIME_COLLAPSE");
    expect(run.endReason).toBe("REGIME_COLLAPSE");
    expect(run.finalScore).not.toBeNull();
    expect(run.finalGrade).not.toBeNull();
  });

  it("applies pressCensoredTurns to neutralize negative approvalBaseDrift, decrements each turn, and formats summary", () => {
    let run = createInitialRunState("ft4-censor", "fiat-trap-4y", () => 0);
    run.phase = "AUTHORITARIAN_OVERTIME";
    run.maxTurns = 32;
    run.turn = 17;

    const uncensored = resolveTurn(run, baseDecision());
    const censored = resolveTurn(
      run,
      baseDecision({ choiceDeltas: { pressCensoredTurns: 3 } }),
    );

    expect(censored.flags.pressCensoredTurns).toBe(2);
    expect(censored.vars.approval).toBeGreaterThan(uncensored.vars.approval);

    run = resolveTurn(censored, baseDecision());
    expect(run.flags.pressCensoredTurns).toBe(1);
    run = resolveTurn(run, baseDecision());
    expect(run.flags.pressCensoredTurns).toBe(0);

    const summary = formatChoiceSummary({ pressCensoredTurns: 3 });
    expect(summary).toBe("Restricts opposition press");
    expect(summary).not.toMatch(/\d/);
  });

  it("classifies regimes and next event kinds appropriately in AUTHORITARIAN_OVERTIME", () => {
    const run = createInitialRunState("ft4-regime", "fiat-trap-4y", () => 0);
    run.phase = "AUTHORITARIAN_OVERTIME";
    run.maxTurns = 32;
    run.turn = 18;

    expect(classifyRegime(run)).toBe("rising_inflation");

    run.flags.pressCensoredTurns = 2;
    expect(classifyRegime(run)).toBe("price_controls");

    run.turn = 29;
    expect(classifyRegime(run)).toBe("severe_crisis");

    const mvpRun = createInitialRunState("mvp-regime", "mvp-first-cut-8y", () => 0);
    mvpRun.turn = 29;
    expect(classifyRegime(mvpRun)).toBe("pre_election");

    run.turn = 20;
    run.shocks.nextShockTurn = 18;
    expect(determineNextEventKind(run, () => 0).kind).toBe("routine");

    run.flags.blackMarketSeverity = 35;
    expect(determineNextEventKind(run, () => 0)).toMatchObject({
      kind: "crisis",
      crisisType: "EMPTY_SHELVES",
    });
  });

  it("simulates a Pyrrhic stimulus run entering AUTHORITARIAN_OVERTIME at Turn 16 and inevitably collapsing", () => {
    let run = createInitialRunState("sim-pyrrhic", "fiat-trap-4y", () => 0);
    let enteredOvertime = false;

    for (let t = 1; t <= 32; t++) {
      if (run.status !== "ACTIVE") break;

      const isLateTerm1Push = run.phase === "TERM_1" && (t === 15 || t === 16);
      run = resolveTurn(
        run,
        baseDecision({
          taxRate: 15,
          moneyPrinted: isLateTerm1Push ? 250 : 0,
          emergencyActions: isLateTerm1Push && run.flags.goldStandardActive ? { suspendGold: true } : {},
          choiceDeltas: isLateTerm1Push ? { approval: 8, treasuryCash: -60, timePreference: 2 } : {},
        }),
      );

      if (run.phase === "AUTHORITARIAN_OVERTIME") {
        enteredOvertime = true;
      }
    }

    expect(enteredOvertime).toBe(true);
    expect([
      "ECONOMIC_COLLAPSE_INFLATION",
      "ECONOMIC_COLLAPSE_CAPITAL",
      "POLITICAL_COUP",
      "REGIME_COLLAPSE",
    ]).toContain(run.status);
    expect(run.status).not.toBe("WON");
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

  it("allows suspending gold convertibility on Turn 1 when treasury and inflation are healthy", () => {
    let run = createInitialRunState("run-1", "mvp-first-cut-8y", () => 0);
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

  it("applies Policy Levers unconditionally from Turn 1 across both Scenarios and ignores price controls when active", () => {
    for (const scenarioId of ["fiat-trap-4y", "mvp-first-cut-8y"] as const) {
      const initial = createInitialRunState(`turn1-levers-${scenarioId}`, scenarioId, () => 0);
      expect(initial.vars.treasuryCash).toBe(150);

      const resolved = resolveTurn(
        initial,
        baseDecision({
          moneyPrinted: 100,
          emergencyActions: {
            suspendGold: true,
            takeForeignLoan: true,
            enactPriceControls: true,
          },
        }),
      );

      expect(resolved.flags.goldStandardActive).toBe(false);
      expect(resolved.vars.moneySupply).toBe(1100);
      expect(resolved.vars.foreignDebt).toBe(300);
      expect(resolved.vars.treasuryCash).toBe(580);
      expect(resolved.flags.priceControlsTurnsLeft).toBe(1);
      expect(resolved.history[resolved.history.length - 1].loanTaken).toBe(300);
      expect(resolved.history[resolved.history.length - 1].conceptTags).toEqual(
        expect.arrayContaining(["FIAT_TRANSITION", "DEBT_SLAVERY", "PRICE_CONTROLS"]),
      );

      // Enacting price controls while already active (priceControlsTurnsLeft > 0) does not extend it
      const next = resolveTurn(
        resolved,
        baseDecision({
          emergencyActions: { enactPriceControls: true },
        }),
      );
      expect(next.flags.priceControlsTurnsLeft).toBe(0);
    }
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
        priceIndex: 1,
        nominalGdp: 1200,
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

describe("formatChoiceTreasuryDelta", () => {
  it("formats exact signed Treasury deltas and zero", () => {
    expect(formatChoiceTreasuryDelta({ treasuryCash: -90 })).toBe("Treasury -90");
    expect(formatChoiceTreasuryDelta({ treasuryCash: 10 })).toBe("Treasury +10");
    expect(formatChoiceTreasuryDelta({ treasuryCash: 0 })).toBe("Treasury 0");
    expect(formatChoiceTreasuryDelta({})).toBe("Treasury 0");
  });
});

describe("formatChoiceSummary", () => {
  it("returns neutral consensus message when deltas are empty, zero, or treasury-only", () => {
    expect(formatChoiceSummary({})).toBe("Maintains policy consensus");
    expect(formatChoiceSummary({ treasuryCash: -90 })).toBe("Maintains policy consensus");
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

  it("distinguishes mild and strong tiers for approval without fiscal text", () => {
    expect(formatChoiceSummary({ approval: 4, treasuryCash: -50 })).toBe(
      "Builds popular mandate",
    );
    expect(formatChoiceSummary({ approval: 8, treasuryCash: -100 })).toBe(
      "Surging popular mandate",
    );
    MILD_APPROVAL_LOSS_LABELS.forEach((label, idx) => {
      expect(
        formatChoiceSummary(
          { approval: -3, treasuryCash: 40 },
          () => idx / MILD_APPROVAL_LOSS_LABELS.length,
        ),
      ).toBe(label);
    });
    const defaultMildNeg = formatChoiceSummary({ approval: -3, treasuryCash: 40 });
    expect(MILD_APPROVAL_LOSS_LABELS).toContain(defaultMildNeg);
    expect(defaultMildNeg).not.toMatch(/\d/);
    expect(formatChoiceSummary({ approval: -8, treasuryCash: 100 })).toBe(
      "Severe working-class backlash",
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

describe("projectQuarterlyBudget", () => {
  it("computes the full quarterly breakdown including debt interest, choice deltas, QE gating, and loans", () => {
    const run = createInitialRunState("budget-1", "fiat-trap-4y", () => 0);
    run.vars.treasuryCash = 50;
    run.vars.foreignDebt = 300; // 4% = 12 interest
    run.vars.realCapital = 100;

    // Gold standard active with 0 headroom -> QE clamped to 0 even if moneyPrinted=200
    // realCapital 100 + choiceDelta 10 = 110; tax 20% -> 220 revenue
    // 50 + 220 - 120 - 12 - 200 + 0 + 0 = -62
    const deficit = projectQuarterlyBudget(run, {
      choiceDeltas: { treasuryCash: -200, realCapital: 10 },
      taxRate: 20,
      moneyPrinted: 200,
      suspendGold: false,
      takeForeignLoan: false,
    });

    expect(deficit).toEqual({
      currentTreasuryCash: 50,
      projectedTaxRevenue: 220,
      fixedUpkeep: 120,
      debtInterest: 12,
      policyDelta: -200,
      quantitativeEasing: 0,
      internationalBankLoan: 0,
      foreignLoanAvailable: true,
      projectedEndOfTurnTreasury: -62,
      shortfall: 62,
      isFunded: false,
      clampedTaxRate: 20,
      maxMoneyPrint: 0,
    });

    // Unlocking QE (suspendGold: true) + International Bank Loan (+300) funds the deficit
    const funded = projectQuarterlyBudget(run, {
      choiceDeltas: { treasuryCash: -200, realCapital: 10 },
      taxRate: 20,
      moneyPrinted: 200,
      suspendGold: true,
      takeForeignLoan: true,
    });

    expect(funded).toEqual({
      currentTreasuryCash: 50,
      projectedTaxRevenue: 220,
      fixedUpkeep: 120,
      debtInterest: 12,
      policyDelta: -200,
      quantitativeEasing: 200,
      internationalBankLoan: 300,
      foreignLoanAvailable: true,
      projectedEndOfTurnTreasury: 438,
      shortfall: 0,
      isFunded: true,
      clampedTaxRate: 20,
      maxMoneyPrint: 500,
    });
  });

  it("normalizes near-zero floating-point projected balances to exact 0", () => {
    const run = createInitialRunState("budget-fp", "mvp-first-cut-8y", () => 0);
    run.vars.treasuryCash = 0;
    run.vars.realCapital = 100.1;
    // 100.1 * 12 / 10 = 120.12 -> 120.12 - 120 - 0.12 = 0 (without /10 normalization, *0.12*10 can produce -1.42e-14)
    const exactZero = projectQuarterlyBudget(run, {
      choiceDeltas: { treasuryCash: -0.12 },
      taxRate: 12,
      moneyPrinted: 0,
      suspendGold: false,
      takeForeignLoan: false,
    });

    expect(exactZero.projectedEndOfTurnTreasury).toBe(0);
    expect(Object.is(exactZero.projectedEndOfTurnTreasury, -0)).toBe(false);
    expect(exactZero.shortfall).toBe(0);
    expect(exactZero.isFunded).toBe(true);
  });

  it("enforces hard funding gate in resolveTurn across both Scenarios and allows funding via taxes, loans, or QE", () => {
    for (const scenarioId of ["fiat-trap-4y", "mvp-first-cut-8y"] as const) {
      const run = createInitialRunState(`gate-${scenarioId}`, scenarioId, () => 0);
      run.vars.treasuryCash = 50;
      run.vars.realCapital = 100;

      // 50 + 100 (10% tax) - 120 upkeep - 100 policy = -70 -> throws InsufficientTreasuryError
      const deficitDecision = baseDecision({
        taxRate: 10,
        choiceDeltas: { treasuryCash: -100 },
      });

      let caught: unknown;
      try {
        resolveTurn(run, deficitDecision);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(InsufficientTreasuryError);
      expect((caught as InsufficientTreasuryError).projectedTreasury).toBe(-70);
      expect((caught as InsufficientTreasuryError).shortfall).toBe(70);

      // Exact zero (taxRate 17% -> +170 revenue -> 50 + 170 - 120 - 100 = 0) is allowed
      const exactZeroRun = resolveTurn(
        run,
        baseDecision({ taxRate: 17, choiceDeltas: { treasuryCash: -100 } }),
      );
      expect(exactZeroRun.vars.treasuryCash).toBe(0);
      expect(exactZeroRun.turn).toBe(2);

      // Funded via raising taxes (taxRate 20% -> +200 -> +30 balance)
      const taxFunded = resolveTurn(
        run,
        baseDecision({ taxRate: 20, choiceDeltas: { treasuryCash: -100 } }),
      );
      expect(taxFunded.vars.treasuryCash).toBe(30);

      // Funded via International Bank Loan (+300 -> +230 balance)
      const loanFunded = resolveTurn(
        run,
        baseDecision({
          taxRate: 10,
          choiceDeltas: { treasuryCash: -100 },
          emergencyActions: { takeForeignLoan: true },
        }),
      );
      expect(loanFunded.vars.treasuryCash).toBe(230);
      expect(loanFunded.vars.foreignDebt).toBe(300);

      // Funded via Quantitative Easing (suspendGold + moneyPrinted 100 -> +30 balance)
      const qeFunded = resolveTurn(
        run,
        baseDecision({
          taxRate: 10,
          moneyPrinted: 100,
          choiceDeltas: { treasuryCash: -100 },
          emergencyActions: { suspendGold: true },
        }),
      );
      expect(qeFunded.vars.treasuryCash).toBe(30);
      expect(qeFunded.vars.moneySupply).toBe(1100);
      expect(qeFunded.flags.goldStandardActive).toBe(false);
    }
  });
});

describe("Nominal GDP indicator", () => {
  it("starts at 1000 with priceIndex 1 and records baseline 1000 in Turn 1 history", () => {
    const run = createInitialRunState("gdp-init", "fiat-trap-4y", () => 0);

    expect(run.vars.priceIndex).toBe(1);
    expect(run.vars.nominalGdp).toBe(1000);
    expect(run.history[0].nominalGdp).toBe(1000);
  });

  it("tracks realCapital * 10 under sound money (0% inflation, 0 printing) without altering real Treasury accounting", () => {
    const initial = createInitialRunState("gdp-sound", "fiat-trap-4y", () => 0);
    const next = resolveTurn(initial, baseDecision({ taxRate: 15, moneyPrinted: 0 }));

    expect(next.vars.priceIndex).toBe(1);
    expect(next.vars.nominalGdp).toBeCloseTo(next.vars.realCapital * 10, 6);
    expect(next.history[next.history.length - 1].nominalGdp).toBe(next.vars.nominalGdp);
    // Treasury accounting remains in calibrated real units: 150 + 150 - 120 = 180
    expect(next.history[next.history.length - 1].taxRevenue).toBe(150);
    expect(next.vars.treasuryCash).toBe(180);
  });

  it("booms with stimulus and compounds with visible inflation even as realCapital erodes", () => {
    let run = createInitialRunState("gdp-boom", "fiat-trap-4y", () => 0);

    // Turn 1: suspend gold and print 250
    run = resolveTurn(
      run,
      baseDecision({
        taxRate: 15,
        moneyPrinted: 250,
        emergencyActions: { suspendGold: true },
      }),
    );
    expect(run.vars.nominalGdp).toBeGreaterThan(1000);
    expect(run.history[run.history.length - 1].nominalGdp).toBe(run.vars.nominalGdp);

    // Turns 2-4: continue printing 250/turn; Cantillon lag (2 turns) matures and compounds priceIndex
    for (let i = 0; i < 3; i += 1) {
      run = resolveTurn(
        run,
        baseDecision({
          taxRate: 15,
          moneyPrinted: 250,
        }),
      );
    }

    const latest = run.history[run.history.length - 1];
    expect(latest.inflationRate).toBeGreaterThan(0);
    expect(run.vars.priceIndex).toBeGreaterThan(1);
    expect(run.vars.realCapital).toBeLessThan(100);
    expect(run.vars.nominalGdp).toBeGreaterThan(1200);
    expect(latest.nominalGdp).toBe(run.vars.nominalGdp);
    // Tax revenue remains in calibrated real units: (realCapital before turn 4 growth * 15) / 10
    expect(latest.taxRevenue).toBeCloseTo((run.history[run.history.length - 2].realCapital * 15) / 10, 6);
  });
});

describe("Foreign creditor credit limit & Sovereign Default", () => {
  it("allows International Bank Loan when debtInterest < 50% of projectedTaxRevenue or debtInterest is 0", () => {
    expect(isForeignLoanAvailable(0, 0)).toBe(true);
    expect(isForeignLoanAvailable(74, 150)).toBe(true);
    expect(isForeignLoanAvailable(75, 150)).toBe(false);
    expect(isForeignLoanAvailable(76, 150)).toBe(false);

    const run = createInitialRunState("loan-ok", "fiat-trap-4y", () => 0);
    run.vars.foreignDebt = 1850; // 4% = 74 < 75 (50% of 150)
    const budget = projectQuarterlyBudget(run, {
      taxRate: 15,
      moneyPrinted: 0,
      takeForeignLoan: true,
    });
    expect(budget.debtInterest).toBe(74);
    expect(budget.projectedTaxRevenue).toBe(150);
    expect(budget.foreignLoanAvailable).toBe(true);
    expect(budget.internationalBankLoan).toBe(300);

    const next = resolveTurn(
      run,
      baseDecision({ taxRate: 15, emergencyActions: { takeForeignLoan: true } }),
    );
    expect(next.vars.foreignDebt).toBe(2150);
  });

  it("cuts off International Bank Loan at >= 50% debt interest-to-tax ratio and restores it if tax rate is raised", () => {
    const run = createInitialRunState("loan-cutoff", "fiat-trap-4y", () => 0);
    run.vars.foreignDebt = 1875; // 4% = 75 === 50% of 150

    const cutoffBudget = projectQuarterlyBudget(run, {
      taxRate: 15,
      moneyPrinted: 0,
      takeForeignLoan: true,
    });
    expect(cutoffBudget.debtInterest).toBe(75);
    expect(cutoffBudget.projectedTaxRevenue).toBe(150);
    expect(cutoffBudget.foreignLoanAvailable).toBe(false);
    expect(cutoffBudget.internationalBankLoan).toBe(0);

    expect(() =>
      resolveTurn(
        run,
        baseDecision({ taxRate: 15, emergencyActions: { takeForeignLoan: true } }),
      ),
    ).toThrowError(ForeignLoanUnavailableError);

    // Raising tax rate to 16% -> tax revenue 160 -> 75 < 80 -> loan restored
    const restoredBudget = projectQuarterlyBudget(run, {
      taxRate: 16,
      moneyPrinted: 0,
      takeForeignLoan: true,
    });
    expect(restoredBudget.foreignLoanAvailable).toBe(true);
    expect(restoredBudget.internationalBankLoan).toBe(300);
  });

  it("detects fundable vs unfundable Turns across all choices, max 60% tax, QE, and eligible loans", () => {
    const choices: PolicyChoice[] = [
      {
        id: "c-expensive",
        label: "Expensive",
        summary: "",
        deltas: { treasuryCash: -200 },
      },
      {
        id: "c-real-cap-boost",
        label: "Boost Capital",
        summary: "",
        deltas: { treasuryCash: -50, realCapital: 20 },
      },
    ];

    const fundableRun = createInitialRunState("fundable-check", "fiat-trap-4y", () => 0);
    fundableRun.vars.treasuryCash = 0;
    fundableRun.vars.realCapital = 30;
    fundableRun.vars.foreignDebt = 15000; // 4% = 600 interest; max tax on 50 cap = 300 -> loan blocked
    // Best choice c-real-cap-boost: cap 50 -> 60% tax = 300 + 500 QE - 120 upkeep - 600 interest - 50 = +30 (fundable!)
    fundableRun.currentEvent = {
      id: "evt-test",
      kind: "routine",
      title: "Test",
      description: "Test",
      choices,
    };

    const fundableResult = evaluateTurnFundability(fundableRun);
    expect(fundableResult.isFundable).toBe(true);
    expect(fundableResult.bestChoiceId).toBe("c-real-cap-boost");
    expect(fundableResult.bestPossibleTreasury).toBe(30);

    // Now increase foreignDebt so even max tax + 500 QE + best choice is < 0
    const unfundableRun = createInitialRunState("unfundable-check", "fiat-trap-4y", () => 0);
    unfundableRun.vars.treasuryCash = 0;
    unfundableRun.vars.realCapital = 30;
    unfundableRun.vars.foreignDebt = 16000; // 4% = 640 interest -> best = 300 + 500 - 120 - 640 - 50 = -10
    unfundableRun.currentEvent = fundableRun.currentEvent;

    const unfundableResult = evaluateTurnFundability(unfundableRun);
    expect(unfundableResult.isFundable).toBe(false);
    expect(unfundableResult.bestChoiceId).toBe("c-real-cap-boost");
    expect(unfundableResult.bestPossibleTreasury).toBe(-10);
  });

  it("resolves unfundable Runs into SOVEREIGN_DEFAULT across both Scenarios and phases, and rejects fundable Runs", () => {
    const fundable = createInitialRunState("still-fundable", "fiat-trap-4y", () => 0);
    expect(() => resolveSovereignDefault(fundable)).toThrow(/fundable/i);

    for (const scenarioId of ["fiat-trap-4y", "mvp-first-cut-8y"] as const) {
      for (const phase of ["TERM_1", "AUTHORITARIAN_OVERTIME"] as const) {
        const run = createInitialRunState(`default-${scenarioId}-${phase}`, scenarioId, () => 0);
        run.phase = phase;
        run.turn = phase === "AUTHORITARIAN_OVERTIME" ? 20 : 8;
        run.vars.treasuryCash = 0;
        run.vars.realCapital = 30;
        run.vars.foreignDebt = 20000; // 4% = 800 interest; max tax 180 + 500 QE - 120 - 800 = -240
        run.currentEvent = {
          id: "evt-default",
          kind: "crisis",
          crisisType: "DEBT_SQUEEZE",
          title: "Debt Squeeze",
          description: "Creditors demand payment.",
          choices: [
            { id: "c1", label: "Hold", summary: "", deltas: {} },
          ],
        };

        const ended = resolveSovereignDefault(run, 123456);
        expect(ended.status).toBe("SOVEREIGN_DEFAULT");
        expect(ended.endReason).toBe("SOVEREIGN_DEFAULT");
        expect(ended.turn).toBe(run.turn);
        expect(ended.finalScore).not.toBeNull();
        expect(ended.finalGrade).not.toBeNull();
        expect(ended.updatedAt).toBe(123456);

        const lastEntry = ended.history[ended.history.length - 1];
        expect(lastEntry.decisionTitle).toBe("Sovereign Default");
        expect(lastEntry.conceptTags).toContain("DEBT_SLAVERY");
        expect(lastEntry.conceptTags).toContain("SOUND_MONEY");
      }
    }
  });
});
