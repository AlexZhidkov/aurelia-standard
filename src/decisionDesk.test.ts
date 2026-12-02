import { describe, expect, it } from "vitest";
import { createInitialRunState, formatChoiceSummary } from "./engine.ts";
import { renderActiveDesk, type DecisionDeskControls } from "./decisionDesk.ts";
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
    expect(html).toContain("2 turn(s) remaining");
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
      expect(html).toContain("Builds popular mandate");
      expect(html).toContain("Treasury +10");
      expect(html).toContain("Costs political capital");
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
});
