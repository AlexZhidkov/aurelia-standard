import { describe, expect, it } from "vitest";
import { createDecreeBeat } from "./decreeBeat.ts";
import { createInitialRunState, formatChoiceSummary, resolveTurn } from "./engine.ts";
import {
  createTurnDeskControls,
  getDebtRepaymentOptions,
  renderActiveDesk,
  type DecisionDeskControls,
} from "./decisionDesk.ts";
import type { EventKind, GameEvent, GameRun, ScenarioId } from "./types.ts";

function makeEvent(kind: EventKind = "routine"): GameEvent {
  return {
    id: `evt-${kind}`,
    kind,
    crisisType: kind === "crisis" ? "EMPTY_SHELVES" : undefined,
    title: "Cabinet Budget Deliberation",
    description: "Choose a policy response for the quarter.",
    choices: [
      {
        id: "c-spend",
        label: "Expand Public Works",
        summary: "",
        deltas: { treasuryCash: -90, approval: 4 },
      },
      {
        id: "c-windfall",
        label: "Auction State Concessions",
        summary: "",
        deltas: { treasuryCash: 10, approval: -3 },
      },
      {
        id: "c-neutral",
        label: "Hold Steady",
        summary: "",
        deltas: { realCapital: 2 },
      },
    ],
  };
}

function makeActiveRun(
  scenarioId: ScenarioId = "fiat-trap-4y",
  kind: EventKind = "routine",
): GameRun {
  const run = createInitialRunState(`test-${scenarioId}`, scenarioId, () => 0);
  run.currentEvent = makeEvent(kind);
  run.currentBriefings = {
    press: { headline: "Opening Dispatch", body: "Parliament convenes." },
    treasury: { subject: "Quarterly Outlook", body: "Treasury balance is steady." },
    guild: { subject: "Market Wire", body: "Trade remains orderly." },
  };
  return run;
}

function makeControls(
  run: GameRun,
  overrides: Partial<DecisionDeskControls> = {},
): DecisionDeskControls {
  const choices = run.currentEvent?.choices ?? [];
  return {
    mobileTab: "decisions",
    selectedChoiceId: choices[0]?.id ?? null,
    choiceSummaries: Object.fromEntries(
      choices.map((c) => [c.id, formatChoiceSummary(c.deltas, () => 0)]),
    ),
    taxRate: 15,
    moneyPrinted: 0,
    suspendGold: false,
    takeForeignLoan: false,
    debtRepaid: 0,
    enactPriceControls: false,
    submitting: false,
    error: null,
    ...overrides,
  };
}

describe("renderActiveDesk", () => {
  it("renders all Policy Levers in one unified section from Turn 1 across both Scenarios without Gold wording", () => {
    for (const scenarioId of ["fiat-trap-4y", "mvp-first-cut-8y"] as const) {
      const run = makeActiveRun(scenarioId);
      const html = renderActiveDesk(run, makeControls(run));

      expect(html).toContain("Policy Levers");
      expect(html).toContain('id="tax-slider"');
      expect(html).toContain('data-slide-only="tax-slider"');
      expect(html).toContain("Drag handle to adjust");
      expect(html).toContain('id="enable-qe-btn"');
      expect(html).toContain('id="lever-foreign-loan"');
      expect(html).toContain('id="lever-price-controls"');

      expect(html).not.toContain("Emergency Stabilization Measures");
      expect(html).not.toContain("emergency-box");
      expect(html).not.toContain('id="lever-suspend-gold"');
      expect(html).not.toMatch(/gold standard|gold convertibility/i);
    }
  });

  it("disables Anti-Price-Gouging Act while already active", () => {
    const run = makeActiveRun("fiat-trap-4y");
    run.flags.priceControlsTurnsLeft = 2;

    const html = renderActiveDesk(run, makeControls(run));

    expect(html).toContain('id="lever-price-controls"');
    expect(html).toMatch(/<input[^>]*id="lever-price-controls"[^>]*disabled/);
    expect(html).toContain("2 quarters remaining");
    expect(html).toContain("Year 1, Q1 Dispatch");
    expect(html).toContain("Enact Policy &amp; Close Quarterly Session");
    expect(html).not.toMatch(/\bTurn\b|\bturn\(s\)/);
  });

  it("shows Enable Quantitative Easing when headroom is zero and unlocks the slider when clicked without Gold wording", () => {
    const run = makeActiveRun("fiat-trap-4y");
    const lockedHtml = renderActiveDesk(run, makeControls(run, { suspendGold: false }));
    expect(lockedHtml).toContain('id="enable-qe-btn"');
    expect(lockedHtml).toContain("Enable Quantitative Easing");
    expect(lockedHtml).not.toContain('id="print-slider"');

    const unlockedHtml = renderActiveDesk(run, makeControls(run, { suspendGold: true }));
    expect(unlockedHtml).toContain('id="print-slider"');
    expect(unlockedHtml).toContain('max="500"');
    expect(unlockedHtml).not.toContain('id="enable-qe-btn"');
    expect(unlockedHtml).not.toMatch(/gold standard|gold convertibility/i);
  });

  it("displays exact Treasury deltas alongside qualitative non-fiscal summaries for routine, shock, and crisis events", () => {
    for (const kind of ["routine", "shock", "crisis"] as const) {
      const run = makeActiveRun("fiat-trap-4y", kind);
      const html = renderActiveDesk(run, makeControls(run));

      expect(html).toContain("Treasury -90");
      expect(html).toContain("Treasury +10");
      expect(html).toContain("Maintains policy consensus");
      expect(html).not.toContain("Builds popular mandate");
      expect(html).not.toContain("Costs political capital");
      expect(html).toContain("Treasury 0");
      expect(html).toContain("Boosts economic capacity");
    }
  });

  it("renders Status Strip above tabs and desk on both Briefing and Decision tabs without live-previewing pending controls", () => {
    const run = makeActiveRun("fiat-trap-4y");

    const briefingsHtml = renderActiveDesk(run, makeControls(run, { mobileTab: "briefings" }));
    const decisionsHtml = renderActiveDesk(run, makeControls(run, { mobileTab: "decisions" }));

    for (const html of [briefingsHtml, decisionsHtml]) {
      const stripIdx = html.indexOf('class="status-strip"');
      const tabsIdx = html.indexOf('class="mobile-tabs"');
      const gridIdx = html.indexOf('class="desk-grid"');
      expect(stripIdx).toBeGreaterThan(-1);
      expect(tabsIdx).toBeGreaterThan(stripIdx);
      expect(gridIdx).toBeGreaterThan(tabsIdx);
      expect(html).toContain('data-metric="treasury"');
      expect(html).toContain('data-metric="approval"');
      expect(html).toContain('data-metric="money-supply"');
    }

    const pendingControlsHtml = renderActiveDesk(
      run,
      makeControls(run, {
        selectedChoiceId: "c-spend",
        taxRate: 55,
        moneyPrinted: 300,
        suspendGold: true,
        takeForeignLoan: true,
        enactPriceControls: true,
      }),
    );

    const extractStrip = (html: string) =>
      html.slice(html.indexOf('<section class="status-strip"'), html.indexOf("</section>") + 10);

    expect(extractStrip(pendingControlsHtml)).toBe(extractStrip(decisionsHtml));
    expect(extractStrip(pendingControlsHtml)).not.toMatch(/gold|bullion|backing/i);
  });

  it("renders the Live Quarterly Budget Ledger directly above Policy Levers with all 8 breakdown rows and updates live", () => {
    const run = makeActiveRun("fiat-trap-4y");
    run.vars.treasuryCash = 150;
    run.vars.foreignDebt = 250; // 4% = 10 interest
    run.vars.realCapital = 100;

    // Default choice c-spend (-90), tax 15% (+150), upkeep -120, interest -10 -> 150 + 150 - 120 - 10 - 90 = 80
    const initialHtml = renderActiveDesk(run, makeControls(run));

    const choicesIdx = initialHtml.indexOf('class="choices-list"');
    const ledgerIdx = initialHtml.indexOf('id="budget-ledger"');
    const leversIdx = initialHtml.indexOf('class="levers-section"');
    expect(choicesIdx).toBeGreaterThan(-1);
    expect(ledgerIdx).toBeGreaterThan(choicesIdx);
    expect(leversIdx).toBeGreaterThan(ledgerIdx);

    expect(initialHtml).toContain("Quarterly Budget Ledger");
    expect(initialHtml).toContain("Current Treasury Cash");
    expect(initialHtml).toContain("Projected Tax Revenue");
    expect(initialHtml).toContain("Fixed Upkeep");
    expect(initialHtml).toContain("Debt Interest");
    expect(initialHtml).toContain("Selected Policy Cost/Windfall");
    expect(initialHtml).toContain("Quantitative Easing");
    expect(initialHtml).toContain("International Bank Loan");
    expect(initialHtml).toContain("Projected End-of-Quarter Balance");

    expect(initialHtml).toContain('data-budget-row="current-treasury"');
    expect(initialHtml).toContain('data-budget-row="projected-balance"');
    expect(initialHtml).not.toMatch(/gold standard|gold convertibility|bullion/i);

    // Changing choice, taxRate, QE, and International Bank Loan updates the ledger immediately
    const updatedHtml = renderActiveDesk(
      run,
      makeControls(run, {
        selectedChoiceId: "c-windfall", // +10
        taxRate: 25, // +250
        suspendGold: true,
        moneyPrinted: 100, // +100
        takeForeignLoan: true, // +300
      }),
    );
    // 150 + 250 - 133 - 10 + 10 + 100 + 300 = 667
    expect(updatedHtml).toContain("Projected Tax Revenue (25%)");
    expect(updatedHtml).toContain("+250");
    expect(updatedHtml).toContain("+100");
    expect(updatedHtml).toContain("+300");
    expect(updatedHtml).toContain("667");
  });

  it("flags shortfall and disables Enact Policy & Advance Turn when Projected End-of-Turn Treasury < 0, and re-enables when funded", () => {
    const run = makeActiveRun("fiat-trap-4y");
    run.vars.treasuryCash = 20;
    run.vars.realCapital = 100;

    // c-spend (-90), tax 15% (+150), upkeep -133 -> 20 + 150 - 133 - 90 = -53
    const deficitHtml = renderActiveDesk(run, makeControls(run, { selectedChoiceId: "c-spend" }));
    expect(deficitHtml).toContain('role="alert"');
    expect(deficitHtml).toContain("shortfall of 53");
    expect(deficitHtml).toMatch(/<button[^>]*id="advance-turn-btn"[^>]*disabled/);

    // 1) Switching to cheaper choice c-windfall (+10) -> 20 + 150 - 133 + 10 = 47
    const cheaperHtml = renderActiveDesk(run, makeControls(run, { selectedChoiceId: "c-windfall" }));
    expect(cheaperHtml).not.toContain('role="alert"');
    expect(cheaperHtml).not.toMatch(/<button[^>]*id="advance-turn-btn"[^>]*disabled/);

    // 2) Raising taxes to 21% (+210) -> 20 + 210 - 133 - 90 = 7
    const taxHtml = renderActiveDesk(
      run,
      makeControls(run, { selectedChoiceId: "c-spend", taxRate: 21 }),
    );
    expect(taxHtml).not.toContain('role="alert"');
    expect(taxHtml).not.toMatch(/<button[^>]*id="advance-turn-btn"[^>]*disabled/);

    // 3) Taking International Bank Loan (+300) -> 247
    const loanHtml = renderActiveDesk(
      run,
      makeControls(run, { selectedChoiceId: "c-spend", takeForeignLoan: true }),
    );
    expect(loanHtml).not.toContain('role="alert"');
    expect(loanHtml).not.toMatch(/<button[^>]*id="advance-turn-btn"[^>]*disabled/);

    // 4) Enabling QE + printing 60 -> 7
    const qeHtml = renderActiveDesk(
      run,
      makeControls(run, { selectedChoiceId: "c-spend", suspendGold: true, moneyPrinted: 60 }),
    );
    expect(qeHtml).not.toContain('role="alert"');
    expect(qeHtml).not.toMatch(/<button[^>]*id="advance-turn-btn"[^>]*disabled/);
  });

  it("disables International Bank Loan with credit-cutoff reason when debt interest >= 50% of tax revenue and re-enables when tax rate rises", () => {
    const run = makeActiveRun("fiat-trap-4y");
    run.vars.treasuryCash = 0;
    run.vars.realCapital = 100;
    run.vars.foreignDebt = 1875; // 4% = 75 interest === 50% of 150 tax at 15%

    const cutoffHtml = renderActiveDesk(
      run,
      makeControls(run, { selectedChoiceId: "c-spend", taxRate: 15, takeForeignLoan: true }),
    );
    expect(cutoffHtml).toMatch(/<input[^>]*id="lever-foreign-loan"[^>]*disabled/);
    expect(cutoffHtml).not.toMatch(/<input[^>]*id="lever-foreign-loan"[^>]*checked/);
    expect(cutoffHtml).toContain("Credit Cutoff");
    expect(cutoffHtml).toContain("50%");
    expect(cutoffHtml).toContain('role="alert"');
    expect(cutoffHtml).not.toContain("take an International Bank Loan");

    const restoredHtml = renderActiveDesk(
      run,
      makeControls(run, { selectedChoiceId: "c-spend", taxRate: 16, takeForeignLoan: false }),
    );
    expect(restoredHtml).not.toMatch(/<input[^>]*id="lever-foreign-loan"[^>]*disabled/);
    expect(restoredHtml).not.toContain("Credit Cutoff");
  });

  it("renders insolvency alert and Declare Sovereign Default button when Turn is mathematically unfundable", () => {
    const run = makeActiveRun("fiat-trap-4y");
    run.vars.treasuryCash = 0;
    run.vars.realCapital = 30;
    run.vars.foreignDebt = 20000; // 4% = 800 interest; max tax 180 + 500 QE + c-windfall (+10) - 120 - 800 = -230

    const html = renderActiveDesk(
      run,
      makeControls(run, { selectedChoiceId: "c-windfall", taxRate: 60 }),
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain("Sovereign Default");
    expect(html).toContain('id="declare-default-btn"');
    expect(html).toContain("Declare Sovereign Default");
    expect(html).not.toContain('id="advance-turn-btn"');
  });

  it("renders a mobile Proceed to Decision Desk button at the bottom of the Briefing Desk", () => {
    const run = makeActiveRun("fiat-trap-4y");
    const html = renderActiveDesk(run, makeControls(run, { mobileTab: "briefings" }));

    const briefingIdx = html.indexOf('aria-label="Briefing Desk"');
    const guildIdx = html.indexOf('class="guild-card"');
    const btnIdx = html.indexOf('id="mobile-go-decisions-btn"');
    const decisionIdx = html.indexOf('aria-label="Decision Desk"');

    expect(briefingIdx).toBeGreaterThan(-1);
    expect(guildIdx).toBeGreaterThan(briefingIdx);
    expect(btnIdx).toBeGreaterThan(guildIdx);
    expect(decisionIdx).toBeGreaterThan(btnIdx);
    expect(html).toContain('class="btn btn-primary mobile-go-decisions-btn"');
    expect(html).toContain('data-tab="decisions"');
    expect(html).toContain("Proceed to Decision Desk");
  });

  it("resets mobileTab to briefings and preserves latest taxRate in createTurnDeskControls", () => {
    const run = makeActiveRun("fiat-trap-4y");
    const initialControls = createTurnDeskControls(run);
    expect(initialControls.mobileTab).toBe("briefings");
    expect(initialControls.selectedChoiceId).toBe("c-spend");
    expect(initialControls.taxRate).toBe(15);
    expect(initialControls.moneyPrinted).toBe(0);
    expect(initialControls.suspendGold).toBe(false);
    expect(initialControls.takeForeignLoan).toBe(false);
    expect(initialControls.debtRepaid).toBe(0);
    expect(initialControls.enactPriceControls).toBe(false);

    const lastEntry = run.history[run.history.length - 1]!;
    run.history.push({ ...lastEntry, turn: 1, taxRate: 28 });
    const nextTurnControls = createTurnDeskControls(run);
    expect(nextTurnControls.mobileTab).toBe("briefings");
    expect(nextTurnControls.taxRate).toBe(28);
  });

  it("computes discrete debt repayment options in steps of 50 plus exact remainder and reflects debtRepaid in the budget ledger", () => {
    expect(getDebtRepaymentOptions(0)).toEqual([0]);
    expect(getDebtRepaymentOptions(150)).toEqual([0, 50, 100, 150]);
    expect(getDebtRepaymentOptions(125)).toEqual([0, 50, 100, 125]);
    expect(getDebtRepaymentOptions(30)).toEqual([0, 30]);

    const run = makeActiveRun("fiat-trap-4y");
    run.vars.treasuryCash = 215;
    run.vars.realCapital = 100;
    run.vars.foreignDebt = 125; // 4% = 5 interest

    // c-spend (-90), tax 15% (+150), upkeep -133, interest -5, debtRepaid -125 => 215 + 150 - 133 - 5 - 90 - 125 = 12
    const html = renderActiveDesk(
      run,
      makeControls(run, { selectedChoiceId: "c-spend", debtRepaid: 125 }),
    );
    expect(html).toContain('data-budget-row="debt-repayment"');
    expect(html).toContain("Foreign Debt Repayment");
    expect(html).toContain("-125");
    expect(html).toContain(">12<");
  });

  it("displays Repay Foreign Debt control only when foreignDebt > 0 and prevents overdrawing Treasury", () => {
    const noDebtRun = makeActiveRun("fiat-trap-4y");
    noDebtRun.vars.foreignDebt = 0;
    const noDebtHtml = renderActiveDesk(noDebtRun, makeControls(noDebtRun));
    expect(noDebtHtml).not.toContain('id="repay-debt-slot"');
    expect(noDebtHtml).not.toContain('id="repay-debt-inc"');

    const debtRun = makeActiveRun("fiat-trap-4y");
    debtRun.vars.treasuryCash = 115;
    debtRun.vars.realCapital = 100;
    debtRun.vars.foreignDebt = 125; // 4% = 5 interest
    // c-spend (-90), tax 15% (+150), upkeep -133, interest -5 => 115 + 150 - 133 - 5 - 90 = 37 before repayment
    // Even 50 would overdraw (37 - 50 = -13), so #repay-debt-inc must be disabled at 0
    const tightHtml = renderActiveDesk(
      debtRun,
      makeControls(debtRun, { selectedChoiceId: "c-spend", debtRepaid: 0 }),
    );
    expect(tightHtml).toContain('id="repay-debt-slot"');
    expect(tightHtml).toContain('id="repay-debt-dec"');
    expect(tightHtml).toContain('id="repay-debt-inc"');
    expect(tightHtml).toMatch(/<button[^>]*id="repay-debt-dec"[^>]*disabled/);
    expect(tightHtml).toMatch(/<button[^>]*id="repay-debt-inc"[^>]*disabled/);

    // With c-windfall (+10): 115 + 150 - 133 - 5 + 10 = 137 before repayment
    // At debtRepaid = 100 (projected = 37), next step is 125 (projected = 12 >= 0), so + is enabled
    const affordableHtml = renderActiveDesk(
      debtRun,
      makeControls(debtRun, { selectedChoiceId: "c-windfall", debtRepaid: 100 }),
    );
    expect(affordableHtml).not.toMatch(/<button[^>]*id="repay-debt-dec"[^>]*disabled/);
    expect(affordableHtml).not.toMatch(/<button[^>]*id="repay-debt-inc"[^>]*disabled/);
    expect(affordableHtml).toContain('id="repay-debt-value">100<');
  });

  it("enforces mutual exclusion between Repay Foreign Debt and International Bank Loan", () => {
    const run = makeActiveRun("fiat-trap-4y");
    run.vars.treasuryCash = 200;
    run.vars.realCapital = 100;
    run.vars.foreignDebt = 150; // 4% = 6 interest

    // Repaying debt disables International Bank Loan
    const repayingHtml = renderActiveDesk(
      run,
      makeControls(run, { selectedChoiceId: "c-windfall", debtRepaid: 50, takeForeignLoan: false }),
    );
    expect(repayingHtml).toMatch(/<input[^>]*id="lever-foreign-loan"[^>]*disabled/);
    expect(repayingHtml).not.toMatch(/<input[^>]*id="lever-foreign-loan"[^>]*checked/);

    // Taking International Bank Loan disables Repay Foreign Debt
    const borrowingHtml = renderActiveDesk(
      run,
      makeControls(run, { selectedChoiceId: "c-windfall", debtRepaid: 0, takeForeignLoan: true }),
    );
    expect(borrowingHtml).toMatch(/<input[^>]*id="lever-foreign-loan"[^>]*checked/);
    expect(borrowingHtml).toMatch(/<button[^>]*id="repay-debt-dec"[^>]*disabled/);
    expect(borrowingHtml).toMatch(/<button[^>]*id="repay-debt-inc"[^>]*disabled/);
  });

  it("displays exact signed Approval +/-N beside Treasury +/-N on every Cabinet Policy Card, Shock, and Crisis choice without duplicated approval labels", () => {
    for (const kind of ["routine", "shock", "crisis"] as const) {
      const run = makeActiveRun("fiat-trap-4y", kind);
      const html = renderActiveDesk(run, makeControls(run));

      expect(html).toContain("Treasury -90");
      expect(html).toContain("Approval +4");
      expect(html).toContain("Treasury +10");
      expect(html).toContain("Approval -3");
      expect(html).toContain("Treasury 0");
      expect(html).toContain("Approval 0");
      expect(html).not.toMatch(/public approval|popular support|political backlash/i);
    }
  });

  it("renders DECREE ENACTED and EMERGENCY DECREE ink stamps on the active Cabinet Policy Card during Decree Beat", () => {
    const previous = makeActiveRun("fiat-trap-4y");
    const resolved = resolveTurn(previous, {
      choiceId: "c-windfall",
      choiceTitle: "Auction State Concessions",
      choiceDeltas: { treasuryCash: 10, approval: -3 },
      taxRate: 15,
      moneyPrinted: 0,
      emergencyActions: {},
    });
    const beat = createDecreeBeat(previous, resolved);

    const html = renderActiveDesk(
      previous,
      makeControls(previous, { submitting: true }),
      beat,
    );

    expect(html).toContain("decision-desk desk-pane");
    expect(html).toContain("is-decree-beat");
    expect(html).toContain("DECREE ENACTED");
    expect(html).toContain("Click or press Space to continue");
    expect(html).toContain("status-strip-beat");
    expect(html).toContain("Opening Dispatch");
    expect(html).toContain("Cabinet Budget Deliberation");

    const overtimePrev = {
      ...previous,
      phase: "AUTHORITARIAN_OVERTIME" as const,
      turn: 18,
      maxTurns: 32,
    };
    const overtimeBeat = createDecreeBeat(overtimePrev, resolved);
    const overtimeHtml = renderActiveDesk(
      overtimePrev,
      makeControls(overtimePrev, { submitting: true }),
      overtimeBeat,
    );

    expect(overtimeHtml).toContain("EMERGENCY DECREE");
    expect(overtimeHtml).toContain("is-overtime-stamp");
  });

  it("renders calm persona portraits on Quarter 1, preserves all Briefing text, and includes zero audio", () => {
    const run = makeActiveRun("fiat-trap-4y");
    const html = renderActiveDesk(run, makeControls(run));

    expect(html).toContain('data-persona="press" data-mood="calm"');
    expect(html).toContain('data-persona="treasury" data-mood="calm"');
    expect(html).toContain('data-persona="guild" data-mood="calm"');
    expect(html).toContain("Editor-in-Chief");
    expect(html).toContain("Treasury Undersecretary");
    expect(html).toContain("Merchant Guildmaster");
    expect(html).toContain("Opening Dispatch");
    expect(html).toContain("Parliament convenes.");
    expect(html).toContain("Quarterly Outlook");
    expect(html).toContain("Treasury balance is steady.");
    expect(html).toContain("Market Wire");
    expect(html).toContain("Trade remains orderly.");
    expect(html).not.toContain('data-stamp="');
    expect(html).not.toMatch(/<audio\b/i);
  });

  it("switches persona moods to strained and renders URGENT, CONFIDENTIAL, and CENSORED stamps", () => {
    const overtimeCensoredRun = makeActiveRun("fiat-trap-4y", "crisis");
    overtimeCensoredRun.phase = "AUTHORITARIAN_OVERTIME";
    overtimeCensoredRun.flags.pressCensoredTurns = 2;

    const overtimeHtml = renderActiveDesk(overtimeCensoredRun, makeControls(overtimeCensoredRun));
    expect(overtimeHtml).toContain('data-persona="press" data-mood="strained"');
    expect(overtimeHtml).toContain('data-persona="treasury" data-mood="strained"');
    expect(overtimeHtml).toContain('data-persona="guild" data-mood="strained"');
    expect(overtimeHtml).toContain('data-stamp="CENSORED"');
    expect(overtimeHtml).toContain('data-stamp="URGENT"');

    const confidentialRun = makeActiveRun("fiat-trap-4y", "routine");
    confidentialRun.vars.foreignDebt = 300;
    confidentialRun.flags.goldStandardActive = false;

    const confidentialHtml = renderActiveDesk(confidentialRun, makeControls(confidentialRun));
    expect(confidentialHtml).toContain('data-stamp="CONFIDENTIAL"');
  });
});
