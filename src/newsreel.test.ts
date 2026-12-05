import { describe, expect, it } from "vitest";
import { createInitialRunState } from "./engine.ts";
import {
  NEWSREEL_CATALOG,
  selectNewsreelForTransition,
  type NewsreelStorage,
} from "./newsreel.ts";

function createMemoryStorage(): NewsreelStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe("selectNewsreelForTransition", () => {
  it("defines all 11 canonical Newsreel IDs and triggers inauguration once on fiat-trap-4y run start", () => {
    expect(Object.keys(NEWSREEL_CATALOG)).toEqual([
      "inauguration",
      "gold_suspended",
      "regime_fiat_boom",
      "regime_rising_inflation",
      "regime_price_controls",
      "crisis_gold_run",
      "crisis_empty_shelves",
      "crisis_debt_squeeze",
      "authoritarian_overtime",
      "ending_honorable_or_won",
      "ending_collapse",
    ]);

    const storage = createMemoryStorage();
    const run = createInitialRunState("run-1", "fiat-trap-4y", () => 0);

    const first = selectNewsreelForTransition(
      { type: "start", run },
      storage,
    );
    expect(first).toBe("inauguration");

    // Once-per-Game Run deduplication: calling again for the same run returns null
    const duplicate = selectNewsreelForTransition(
      { type: "start", run },
      storage,
    );
    expect(duplicate).toBeNull();

    // Non-fiat-trap-4y scenarios do not trigger Newsreels
    const legacyRun = createInitialRunState("run-legacy", "mvp-first-cut-8y", () => 0);
    expect(selectNewsreelForTransition({ type: "start", run: legacyRun }, storage)).toBeNull();
  });

  it("triggers ending_honorable_or_won for WON and ELECTION_LOST, and ending_collapse for collapse statuses", () => {
    const base = createInitialRunState("run-endings", "fiat-trap-4y", () => 0);

    const wonRun = { ...base, id: "run-won", status: "WON" as const };
    expect(
      selectNewsreelForTransition(
        {
          type: "quarter_close",
          previousRun: base,
          resolvedRun: wonRun,
          nextEventKind: "crisis",
          nextCrisisType: "GOLD_RUN",
        },
        createMemoryStorage(),
      ),
    ).toBe("ending_honorable_or_won");

    const electionLostRun = { ...base, id: "run-lost", status: "ELECTION_LOST" as const };
    expect(
      selectNewsreelForTransition(
        { type: "quarter_close", previousRun: base, resolvedRun: electionLostRun },
        createMemoryStorage(),
      ),
    ).toBe("ending_honorable_or_won");

    for (const collapseStatus of [
      "ECONOMIC_COLLAPSE_INFLATION",
      "ECONOMIC_COLLAPSE_CAPITAL",
      "POLITICAL_COUP",
      "REGIME_COLLAPSE",
      "SOVEREIGN_DEFAULT",
    ] as const) {
      const collapsed = { ...base, id: `run-${collapseStatus}`, status: collapseStatus };
      expect(
        selectNewsreelForTransition(
          { type: "quarter_close", previousRun: base, resolvedRun: collapsed },
          createMemoryStorage(),
        ),
      ).toBe("ending_collapse");
    }
  });

  it("triggers authoritarian_overtime on entry to AUTHORITARIAN_OVERTIME and prioritizes Ending over Overtime", () => {
    const storage = createMemoryStorage();
    const previousRun = createInitialRunState("run-overtime", "fiat-trap-4y", () => 0);
    const overtimeRun = {
      ...previousRun,
      phase: "AUTHORITARIAN_OVERTIME" as const,
      turn: 17,
      flags: { ...previousRun.flags, goldStandardActive: false },
    };

    expect(
      selectNewsreelForTransition(
        {
          type: "quarter_close",
          previousRun,
          resolvedRun: overtimeRun,
          nextEventKind: "crisis",
          nextCrisisType: "EMPTY_SHELVES",
          nextRegime: "rising_inflation",
        },
        storage,
      ),
    ).toBe("authoritarian_overtime");

    // If an ending happens on the same transition, Ending wins over Authoritarian Overtime
    const endedOvertime = { ...overtimeRun, status: "REGIME_COLLAPSE" as const };
    expect(
      selectNewsreelForTransition(
        { type: "quarter_close", previousRun, resolvedRun: endedOvertime },
        createMemoryStorage(),
      ),
    ).toBe("ending_collapse");
  });

  it("enforces Gold Suspended > Crisis > Regime Shift priority and once-per-run deduplication across Quarters", () => {
    const storage = createMemoryStorage();
    const q1 = createInitialRunState("run-priority", "fiat-trap-4y", () => 0);
    const q2 = {
      ...q1,
      turn: 2,
      flags: { ...q1.flags, goldStandardActive: false, goldStandardEverSuspended: true },
    };

    // Gold Suspended beats Crisis and Regime Shift on Q2
    expect(
      selectNewsreelForTransition(
        {
          type: "quarter_close",
          previousRun: q1,
          resolvedRun: q2,
          nextEventKind: "crisis",
          nextCrisisType: "EMPTY_SHELVES",
          nextRegime: "fiat_boom",
        },
        storage,
      ),
    ).toBe("gold_suspended");

    // Q3: gold is already suspended, Crisis (EMPTY_SHELVES) beats Regime Shift (fiat_boom)
    const q3 = { ...q2, turn: 3 };
    expect(
      selectNewsreelForTransition(
        {
          type: "quarter_close",
          previousRun: q2,
          resolvedRun: q3,
          nextEventKind: "crisis",
          nextCrisisType: "EMPTY_SHELVES",
          nextRegime: "fiat_boom",
        },
        storage,
      ),
    ).toBe("crisis_empty_shelves");

    // Q4: same crisis repeats (already played), falls through to unplayed Regime Shift
    const q4 = { ...q3, turn: 4 };
    expect(
      selectNewsreelForTransition(
        {
          type: "quarter_close",
          previousRun: q3,
          resolvedRun: q4,
          nextEventKind: "crisis",
          nextCrisisType: "EMPTY_SHELVES",
          nextRegime: "fiat_boom",
        },
        storage,
      ),
    ).toBe("regime_fiat_boom");

    // Q5: fiat_boom already played, returns null
    const q5 = { ...q4, turn: 5 };
    expect(
      selectNewsreelForTransition(
        {
          type: "quarter_close",
          previousRun: q4,
          resolvedRun: q5,
          nextEventKind: "routine",
          nextRegime: "fiat_boom",
        },
        storage,
      ),
    ).toBeNull();
  });

  it("maps all Crisis and Regime Shift clips and tolerates malformed storage", () => {
    const base = createInitialRunState("run-all-clips", "fiat-trap-4y", () => 0);
    const brokenStorage: NewsreelStorage = {
      getItem: () => "{not-valid-json",
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };

    expect(
      selectNewsreelForTransition(
        {
          type: "quarter_close",
          previousRun: base,
          resolvedRun: base,
          nextEventKind: "crisis",
          nextCrisisType: "GOLD_RUN",
        },
        brokenStorage,
      ),
    ).toBe("crisis_gold_run");

    expect(
      selectNewsreelForTransition(
        {
          type: "quarter_close",
          previousRun: base,
          resolvedRun: base,
          nextEventKind: "crisis",
          nextCrisisType: "DEBT_SQUEEZE",
        },
        createMemoryStorage(),
      ),
    ).toBe("crisis_debt_squeeze");

    expect(
      selectNewsreelForTransition(
        {
          type: "quarter_close",
          previousRun: base,
          resolvedRun: base,
          nextEventKind: "routine",
          nextRegime: "rising_inflation",
        },
        createMemoryStorage(),
      ),
    ).toBe("regime_rising_inflation");

    expect(
      selectNewsreelForTransition(
        {
          type: "quarter_close",
          previousRun: base,
          resolvedRun: base,
          nextEventKind: "routine",
          nextRegime: "price_controls",
        },
        createMemoryStorage(),
      ),
    ).toBe("regime_price_controls");
  });
});
