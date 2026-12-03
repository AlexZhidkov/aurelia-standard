import { describe, expect, it } from "vitest";
import { PARAM_BOUNDS, computeLoss, generateLhsCandidates, snapToStep } from "./sweep.ts";

describe("sweep utilities", () => {
  it("generates bounded LHS candidates matching PARAM_BOUNDS", () => {
    const candidates = generateLhsCandidates(10, 123);
    expect(candidates).toHaveLength(10);

    for (const c of candidates) {
      for (const b of PARAM_BOUNDS) {
        expect(c[b.key]).toBeGreaterThanOrEqual(b.min);
        expect(c[b.key]).toBeLessThanOrEqual(b.max);
      }
    }
  });

  it("snaps parameter values to discrete grid steps within bounds", () => {
    const bound = PARAM_BOUNDS.find((b) => b.key === "upkeepCapitalScale")!;
    expect(snapToStep(0.1, bound)).toBe(0.25);
    expect(snapToStep(0.9, bound)).toBe(0.6);
    expect(snapToStep(0.47, bound)).toBe(0.45);
  });

  it("heavily penalizes hard invariant violations in computeLoss", () => {
    const clean = computeLoss({
      populistCollapseRate: 0.85,
      populistWinRate: 0,
      cautiousHonorDefeatRate: 0.7,
      cautiousWinRate: 0.1,
      cautiousCollapseRate: 0.1,
      cautiousEarlyDeathRate: 0,
      strategistWinRate: 0.3,
      strategistEarlyDeathRate: 0,
      staticMaxWinRate: 0.02,
      tier2WinRate: 0.5,
      loopholeWinRate: 0,
      deadSeedRate: 0,
    });
    const violated = computeLoss({
      populistCollapseRate: 0.85,
      populistWinRate: 0,
      cautiousHonorDefeatRate: 0.7,
      cautiousWinRate: 0.1,
      cautiousCollapseRate: 0.1,
      cautiousEarlyDeathRate: 0,
      strategistWinRate: 0.3,
      strategistEarlyDeathRate: 0,
      staticMaxWinRate: 0.02,
      tier2WinRate: 0.5,
      loopholeWinRate: 0.1,
      deadSeedRate: 0,
    });
    expect(clean).toBe(0);
    expect(violated).toBeGreaterThanOrEqual(1);
  });
});
