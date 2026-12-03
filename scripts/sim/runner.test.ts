import { describe, expect, it } from "vitest";
import { createMulberry32, parseSeedRange } from "./rng.ts";
import { buildUIObservation, indexEventCatalog, runSimulation } from "./runner.ts";
import { generateSyntheticFallbackEvents } from "../exportEvents.ts";
import { createInitialRunState } from "../../src/engine.ts";
import type { AgentPolicy } from "./types.ts";

describe("sim runner & rng", () => {
  it("produces deterministic sequences from mulberry32 and parses seed ranges", () => {
    const a = createMulberry32(42);
    const b = createMulberry32(42);
    const seqA = [a(), a(), a(), a()];
    const seqB = [b(), b(), b(), b()];
    expect(seqA).toEqual(seqB);
    expect(seqA.every((n) => n >= 0 && n < 1)).toBe(true);

    expect(parseSeedRange("1..5")).toEqual([1, 2, 3, 4, 5]);
    expect(parseSeedRange("10,20,30")).toEqual([10, 20, 30]);
    expect(parseSeedRange("7")).toEqual([7]);
  });

  it("enforces the UI observation boundary by omitting hidden macro internals", () => {
    const events = generateSyntheticFallbackEvents();
    const rng = createMulberry32(1);
    const run = createInitialRunState("test", "fiat-trap-4y", rng, 0);
    run.currentEvent = events[0];

    const obs = buildUIObservation(run);
    expect(obs.turn).toBe(1);
    expect(obs.approval).toBe(60);
    expect(obs.treasuryCash).toBe(150);
    expect(obs.event.choices.length).toBeGreaterThan(0);

    // Hidden internals must not exist on UIObservation
    const rawKeys = Object.keys(obs);
    expect(rawKeys).not.toContain("vars");
    expect(rawKeys).not.toContain("flags");
    expect(rawKeys).not.toContain("cantillonQueue");
    expect(rawKeys).not.toContain("realCapital");
    expect(rawKeys).not.toContain("timePreference");
    expect(rawKeys).not.toContain("blackMarketSeverity");
    expect(rawKeys).not.toContain("goldReserves");
  });

  it("runs a deterministic full simulation without unhandled funding errors", () => {
    const catalog = indexEventCatalog(generateSyntheticFallbackEvents());
    let sawHiddenRun = false;

    const baselinePolicy: AgentPolicy = {
      id: "test_fixed_25",
      label: "Test Fixed 25%",
      tier: 1,
      decide(ctx) {
        if (ctx.run !== undefined) {
          sawHiddenRun = true;
        }
        const { obs } = ctx;
        const firstChoice = obs.event.choices[0];
        const budget = obs.projectBudget({
          choiceId: firstChoice.id,
          taxRate: 25,
          moneyPrinted: 0,
        });
        return {
          choiceId: budget.isFunded ? firstChoice.id : (obs.fundability.bestChoiceId ?? firstChoice.id),
          taxRate: budget.isFunded ? 25 : 60,
          moneyPrinted: budget.isFunded ? 0 : 500,
          suspendGold: !budget.isFunded,
          takeForeignLoan: !budget.isFunded && budget.foreignLoanAvailable,
          enactPriceControls: false,
        };
      },
    };

    const r1 = runSimulation(101, catalog, baselinePolicy);
    const r2 = runSimulation(101, catalog, baselinePolicy);

    expect(sawHiddenRun).toBe(false);
    expect(r1.status).toBe(r2.status);
    expect(r1.finalTurn).toBe(r2.finalTurn);
    expect(r1.turn16Approval).toBe(r2.turn16Approval);
    expect(r1.status).not.toBe("ACTIVE");
  });
});
