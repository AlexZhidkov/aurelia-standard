import { describe, expect, it } from "vitest";
import { createInitialRunState, resolveTurn } from "./engine.ts";
import { createDecreeBeat } from "./decreeBeat.ts";

describe("createDecreeBeat", () => {
  it("computes DECREE ENACTED stamp and signed metric deltas for a normal Quarter", () => {
    const previous = createInitialRunState("beat-test", "fiat-trap-4y", () => 0);
    const resolved = resolveTurn(previous, {
      choiceId: "stimulus",
      choiceTitle: "Print & Spend",
      choiceDeltas: { treasuryCash: -50, approval: 4 },
      taxRate: 15,
      moneyPrinted: 150,
      emergencyActions: { suspendGold: true },
    });

    const beat = createDecreeBeat(previous, resolved);

    expect(beat.stampLabel).toBe("DECREE ENACTED");
    expect(beat.isOvertime).toBe(false);
    expect(beat.resolvedRun).toBe(resolved);

    const expectedTreasuryDelta =
      Math.round(resolved.vars.treasuryCash) - Math.round(previous.vars.treasuryCash);
    expect(beat.treasuryDelta.value).toBe(expectedTreasuryDelta);
    expect(beat.treasuryDelta.text).toBe(
      expectedTreasuryDelta > 0
        ? `+${expectedTreasuryDelta}`
        : String(expectedTreasuryDelta),
    );
    expect(beat.treasuryDelta.sign).toBe(
      expectedTreasuryDelta > 0 ? "pos" : expectedTreasuryDelta < 0 ? "neg" : "neutral",
    );

    expect(beat.moneySupplyDelta.value).toBe(150);
    expect(beat.moneySupplyDelta.text).toBe("+150");
    expect(beat.moneySupplyDelta.sign).toBe("pos");

    expect(beat.approvalDelta.sign).toMatch(/^(pos|neg|neutral)$/);
    expect(beat.nominalGdpDelta.sign).toBe("pos");
    expect(beat.nominalGdpDelta.text).toMatch(/^\+\d+\.\d%$/);

    // Suspending gold shifts Monetary Backing from Backed -> Convertibility Suspended
    expect(beat.mandateShifts.monetaryBacking).toBe(true);
    expect(beat.mandateShifts.productiveBase).toBe(false);
  });

  it("uses EMERGENCY DECREE stamp and State Poll approval delta during censored Authoritarian Overtime", () => {
    const base = createInitialRunState("overtime-beat", "fiat-trap-4y", () => 0);
    const previous = {
      ...base,
      phase: "AUTHORITARIAN_OVERTIME" as const,
      turn: 18,
      maxTurns: 32,
      flags: {
        ...base.flags,
        goldStandardActive: false,
        pressCensoredTurns: 2,
      },
      vars: {
        ...base.vars,
        approval: 28,
        realCapital: 100,
      },
    };
    const resolved = {
      ...previous,
      turn: 19,
      vars: {
        ...previous.vars,
        treasuryCash: previous.vars.treasuryCash - 35,
        moneySupply: previous.vars.moneySupply + 200,
        approval: 19,
        realCapital: 55,
      },
    };

    const beat = createDecreeBeat(previous, resolved);

    expect(beat.stampLabel).toBe("EMERGENCY DECREE");
    expect(beat.isOvertime).toBe(true);
    expect(beat.treasuryDelta).toEqual({ value: -35, text: "-35", sign: "neg" });
    expect(beat.moneySupplyDelta).toEqual({ value: 200, text: "+200", sign: "pos" });
    expect(beat.approvalDelta).toEqual({ text: "State Poll", sign: "neutral" });
    expect(beat.mandateShifts.productiveBase).toBe(true);
  });
});
