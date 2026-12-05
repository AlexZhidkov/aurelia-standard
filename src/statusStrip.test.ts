import { describe, expect, it } from "vitest";
import { createDecreeBeat } from "./decreeBeat.ts";
import { createInitialRunState, resolveTurn } from "./engine.ts";
import { getStatusStripViewModel, renderStatusStrip } from "./statusStrip.ts";

describe("renderStatusStrip", () => {
  it("renders initial Turn 1 Treasury, Approval Rating with baseline delta, and Money Supply without Gold wording", () => {
    const run = createInitialRunState("test-run", "fiat-trap-4y", () => 0);
    const html = renderStatusStrip(run);

    expect(html).toContain("Treasury");
    expect(html).toContain("150");
    expect(html).toContain("Approval Rating");
    expect(html).toContain("60%");
    expect(html).toContain("—");
    expect(html).toContain("Above 50% election");
    expect(html).toContain("Money Supply");
    expect(html).toContain("1000");
    expect(html).toContain("Nominal GDP");
    expect(html).toContain("1,000");
    expect(html).not.toMatch(/\d+\s*(gold|bullion|backing)/i);
    expect(html).not.toContain("15%");
    expect(html).toContain("Productive Base");
    expect(html).toContain("Expanding / Intact");
    expect(html).toContain("Market Integrity");
    expect(html).toContain("Clear");
    expect(html).toContain("Street-Price Pressure");
    expect(html).toContain("Stable");
    expect(html).toContain("Backed");
  });

  it("updates Treasury, Money Supply, exact Approval %, and signed last-turn delta after resolveTurn", () => {
    const initial = createInitialRunState("test-run", "fiat-trap-4y", () => 0);
    const next = resolveTurn(initial, {
      choiceId: "stimulus",
      choiceTitle: "Print & Spend",
      choiceDeltas: { treasuryCash: -50, approval: 4 },
      taxRate: 15,
      moneyPrinted: 150,
      emergencyActions: { suspendGold: true },
    });

    const vm = getStatusStripViewModel(next);
    const expectedApproval = Math.round(next.vars.approval);
    const expectedDelta = expectedApproval - 60;
    const expectedDeltaText =
      expectedDelta > 0 ? `+${expectedDelta}%` : expectedDelta < 0 ? `${expectedDelta}%` : "0%";

    expect(vm.moneySupply).toBe(1150);
    expect(vm.treasury).toBe(Math.round(next.vars.treasuryCash));
    expect(vm.approvalDisplay).toBe(`${expectedApproval}%`);
    expect(vm.approvalDeltaText).toBe(expectedDeltaText);

    const html = renderStatusStrip(next);
    expect(html).toContain("1150");
    expect(html).toContain(`${expectedApproval}%`);
    expect(html).toContain(expectedDeltaText);
    expect(vm.nominalGdp).toBe(Math.round(next.vars.nominalGdp));
    expect(vm.nominalGdpDeltaSign).toBe("pos");
    expect(vm.nominalGdpDeltaText).toMatch(/^\+\d+\.\d%$/);
    expect(html).toContain('data-metric="nominal-gdp"');
    expect(html).toContain(vm.nominalGdpDisplay);
    expect(html).toContain(vm.nominalGdpDeltaText);
  });

  it("applies visual cues for <25% danger pulse, 25-49% Year 4 emphasis, and 50% election threshold without exposing 15% coup cutoff", () => {
    const base = createInitialRunState("test-run", "fiat-trap-4y", () => 0);

    const dangerRun = { ...base, vars: { ...base.vars, approval: 18 } };
    const dangerHtml = renderStatusStrip(dangerRun);
    expect(dangerHtml).toContain("status-tone-danger");
    expect(dangerHtml).not.toContain("15%");
    expect(dangerHtml).not.toContain("threshold-coup");
    expect(dangerHtml).toContain("threshold-election");

    const boundary25Run = { ...base, vars: { ...base.vars, approval: 25 } };
    const boundary25Html = renderStatusStrip(boundary25Run);
    expect(boundary25Html).toContain("status-tone-warning");
    expect(boundary25Html).not.toContain("status-tone-danger");

    const warningYear4Run = { ...base, turn: 14, vars: { ...base.vars, approval: 44 } };
    const warningHtml = renderStatusStrip(warningYear4Run);
    expect(warningHtml).toContain("status-tone-warning");
    expect(warningHtml).toContain("approval-year4-emphasis");
    expect(warningHtml).toContain("Year 4");
    expect(warningHtml).toContain("50%");

    const cautionRun = { ...base, vars: { ...base.vars, approval: 52 } };
    const cautionHtml = renderStatusStrip(cautionRun);
    expect(cautionHtml).toContain("status-tone-caution");
    expect(cautionHtml).toContain("Near 50% election");

    const stableRun = { ...base, vars: { ...base.vars, approval: 62 } };
    const stableHtml = renderStatusStrip(stableRun);
    expect(stableHtml).toContain("status-tone-stable");
    expect(stableHtml).toContain("Above 50% election");
  });

  it("masks Approval Rating with state propaganda during active Press Censorship in Authoritarian Overtime", () => {
    const base = createInitialRunState("test-run", "fiat-trap-4y", () => 0);
    const censoredOvertime = {
      ...base,
      phase: "AUTHORITARIAN_OVERTIME" as const,
      turn: 18,
      maxTurns: 32,
      vars: { ...base.vars, approval: 17 },
      flags: { ...base.flags, pressCensoredTurns: 2 },
      history: [
        ...base.history,
        {
          ...base.history[0],
          turn: 17,
          approval: 17,
        },
      ],
    };

    const maskedHtml = renderStatusStrip(censoredOvertime);
    expect(maskedHtml).toContain("status-tone-propaganda");
    expect(maskedHtml).toContain("99%");
    expect(maskedHtml).toContain("State Poll");
    expect(maskedHtml).toContain("Press Censorship Active");
    expect(maskedHtml).not.toContain("17%");
    expect(maskedHtml).not.toContain("-43%");
    expect(maskedHtml).not.toContain("coup danger");
    expect(maskedHtml).not.toContain("threshold-coup");

    const expiredOvertime = {
      ...censoredOvertime,
      flags: { ...censoredOvertime.flags, pressCensoredTurns: 0 },
    };
    const honestOvertimeHtml = renderStatusStrip(expiredOvertime);
    expect(honestOvertimeHtml).toContain("status-tone-danger");
    expect(honestOvertimeHtml).toContain("17%");
    expect(honestOvertimeHtml).not.toContain("15%");

    const term1Censored = {
      ...censoredOvertime,
      phase: "TERM_1" as const,
      turn: 10,
      maxTurns: 16,
    };
    const term1Html = renderStatusStrip(term1Censored);
    expect(term1Html).toContain("17%");
    expect(term1Html).not.toContain("status-tone-propaganda");
  });

  it("keeps Nominal GDP and its trend uncensored during active Press Censorship", () => {
    const base = createInitialRunState("test-run", "fiat-trap-4y", () => 0);
    const censoredOvertime = {
      ...base,
      phase: "AUTHORITARIAN_OVERTIME" as const,
      turn: 18,
      maxTurns: 32,
      vars: { ...base.vars, approval: 17, nominalGdp: 1250 },
      flags: { ...base.flags, pressCensoredTurns: 2 },
      history: [
        ...base.history,
        {
          ...base.history[0],
          turn: 17,
          approval: 17,
          nominalGdp: 1250,
        },
      ],
    };

    const vm = getStatusStripViewModel(censoredOvertime);
    expect(vm.approvalCensored).toBe(true);
    expect(vm.nominalGdp).toBe(1250);
    expect(vm.nominalGdpDisplay).toBe("1,250");
    expect(vm.nominalGdpDeltaText).toBe("+25.0%");
    expect(vm.nominalGdpDeltaSign).toBe("pos");

    const html = renderStatusStrip(censoredOvertime);
    expect(html).toContain("1,250");
    expect(html).toContain("+25.0%");
  });

  it("renders qualitative diegetic pills for Mandate-readiness and danger states without raw macro numbers", () => {
    const base = createInitialRunState("test-run", "fiat-trap-4y", () => 0);
    const strainedRun = {
      ...base,
      vars: {
        ...base.vars,
        realCapital: 88.4,
        goldReserves: 450,
        moneySupply: 1000,
      },
      flags: {
        ...base.flags,
        blackMarketSeverity: 8,
      },
      history: [
        ...base.history,
        {
          ...base.history[0],
          turn: 2,
          inflationRate: 0.11,
        },
      ],
    };

    const html = renderStatusStrip(strainedRun);
    expect(html).toContain("Productive Base");
    expect(html).toContain("Eroding");
    expect(html).toContain("Market Integrity");
    expect(html).toContain("Informal Leakage");
    expect(html).toContain("Street-Price Pressure");
    expect(html).toContain("Street Prices Heating Up");
    expect(html).toContain("Bullion Thinning");
    expect(html).not.toContain("88.4");
    expect(html).not.toContain("450");
    expect(html).not.toContain("11%");
  });

  it("highlights Treasury, Approval, Money Supply, Nominal GDP deltas and shifted Mandate pills during Decree Beat", () => {
    const initial = createInitialRunState("beat-strip", "fiat-trap-4y", () => 0);
    const resolved = resolveTurn(initial, {
      choiceId: "stimulus",
      choiceTitle: "Print & Spend",
      choiceDeltas: { treasuryCash: -50, approval: 4 },
      taxRate: 15,
      moneyPrinted: 150,
      emergencyActions: { suspendGold: true },
    });

    const beat = createDecreeBeat(initial, resolved);
    const html = renderStatusStrip(resolved, beat);

    expect(html).toContain("status-strip-beat");
    expect(html).toContain("status-delta-beat");
    expect(html).toContain(beat.treasuryDelta.text);
    expect(html).toContain("+150");
    expect(html).toContain(beat.approvalDelta.text);
    expect(html).toContain(beat.nominalGdpDelta.text);
    expect(html).toMatch(/mandate-pill[^>]*mandate-pill-shifted[^>]*data-pill="monetary-backing"/);
    expect(html).not.toMatch(/mandate-pill-shifted[^>]*data-pill="productive-base"/);
  });
});
