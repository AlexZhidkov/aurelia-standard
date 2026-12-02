import { describe, expect, it } from "vitest";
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
    expect(html).not.toMatch(/gold|bullion|backing/i);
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

  it("applies visual cues for 15% coup danger zone and 50% election threshold", () => {
    const base = createInitialRunState("test-run", "fiat-trap-4y", () => 0);

    const dangerRun = { ...base, vars: { ...base.vars, approval: 18 } };
    const dangerHtml = renderStatusStrip(dangerRun);
    expect(dangerHtml).toContain("status-tone-danger");
    expect(dangerHtml).toContain("Near 15% coup danger");
    expect(dangerHtml).toContain("threshold-coup");
    expect(dangerHtml).toContain("threshold-election");

    const warningRun = { ...base, vars: { ...base.vars, approval: 44 } };
    const warningHtml = renderStatusStrip(warningRun);
    expect(warningHtml).toContain("status-tone-warning");
    expect(warningHtml).toContain("Below 50% election");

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
    expect(honestOvertimeHtml).toContain("Near 15% coup danger");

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
});
