import { describe, expect, it } from "vitest";
import {
  deriveBriefingStamp,
  getBriefingPersonaViewModel,
  selectPortraitMood,
} from "./briefingPersonas.ts";
import { createInitialRunState } from "./engine.ts";
import type { EventKind, GameEvent, GameRun } from "./types.ts";

function makeRun(kind: EventKind = "routine"): GameRun {
  const run = createInitialRunState("test-personas", "fiat-trap-4y", () => 0);
  const event: GameEvent = {
    id: `evt-${kind}`,
    kind,
    crisisType: kind === "crisis" ? "GOLD_RUN" : undefined,
    title: "Test Event",
    description: "Test description",
    choices: [],
  };
  run.currentEvent = event;
  return run;
}

describe("selectPortraitMood", () => {
  it("returns calm for all three channels on calm regimes in TERM_1", () => {
    for (const regime of ["inauguration", "gold_calm"] as const) {
      expect(selectPortraitMood("press", regime, "TERM_1")).toBe("calm");
      expect(selectPortraitMood("treasury", regime, "TERM_1")).toBe("calm");
      expect(selectPortraitMood("guild", regime, "TERM_1")).toBe("calm");
    }
  });

  it("reacts per-channel to targeted regimes in TERM_1", () => {
    expect(selectPortraitMood("treasury", "tight_budget", "TERM_1")).toBe("strained");
    expect(selectPortraitMood("press", "tight_budget", "TERM_1")).toBe("calm");
    expect(selectPortraitMood("guild", "tight_budget", "TERM_1")).toBe("calm");

    expect(selectPortraitMood("guild", "fiat_boom", "TERM_1")).toBe("strained");
    expect(selectPortraitMood("press", "fiat_boom", "TERM_1")).toBe("calm");
    expect(selectPortraitMood("treasury", "fiat_boom", "TERM_1")).toBe("calm");

    expect(selectPortraitMood("press", "pre_election", "TERM_1")).toBe("strained");
    expect(selectPortraitMood("treasury", "pre_election", "TERM_1")).toBe("calm");
    expect(selectPortraitMood("guild", "pre_election", "TERM_1")).toBe("calm");
  });

  it("strains all three channels under severe regimes and AUTHORITARIAN_OVERTIME", () => {
    for (const regime of ["rising_inflation", "price_controls", "severe_crisis"] as const) {
      expect(selectPortraitMood("press", regime, "TERM_1")).toBe("strained");
      expect(selectPortraitMood("treasury", regime, "TERM_1")).toBe("strained");
      expect(selectPortraitMood("guild", regime, "TERM_1")).toBe("strained");
    }

    expect(selectPortraitMood("press", "gold_calm", "AUTHORITARIAN_OVERTIME")).toBe("strained");
    expect(selectPortraitMood("treasury", "gold_calm", "AUTHORITARIAN_OVERTIME")).toBe("strained");
    expect(selectPortraitMood("guild", "gold_calm", "AUTHORITARIAN_OVERTIME")).toBe("strained");
  });
});

describe("deriveBriefingStamp", () => {
  it("returns null on a calm Quarter 1 baseline across all three channels", () => {
    const run = makeRun("routine");
    expect(deriveBriefingStamp("press", run)).toBeNull();
    expect(deriveBriefingStamp("treasury", run)).toBeNull();
    expect(deriveBriefingStamp("guild", run)).toBeNull();
  });

  it("derives CENSORED on press when press censorship is active, taking precedence over URGENT", () => {
    const run = makeRun("crisis");
    run.phase = "AUTHORITARIAN_OVERTIME";
    run.flags.pressCensoredTurns = 2;

    expect(deriveBriefingStamp("press", run)).toBe("CENSORED");
    expect(deriveBriefingStamp("treasury", run)).toBe("URGENT");
    expect(deriveBriefingStamp("guild", run)).toBe("URGENT");
  });

  it("derives URGENT for crisis, overtime, low approval, tight treasury, and price controls/black market", () => {
    const crisisRun = makeRun("crisis");
    expect(deriveBriefingStamp("press", crisisRun)).toBe("URGENT");
    expect(deriveBriefingStamp("treasury", crisisRun)).toBe("URGENT");
    expect(deriveBriefingStamp("guild", crisisRun)).toBe("URGENT");

    const lowApprovalRun = makeRun("routine");
    lowApprovalRun.vars.approval = 29;
    expect(deriveBriefingStamp("press", lowApprovalRun)).toBe("URGENT");

    const tightTreasuryRun = makeRun("routine");
    tightTreasuryRun.vars.treasuryCash = 59;
    expect(deriveBriefingStamp("treasury", tightTreasuryRun)).toBe("URGENT");
    expect(deriveBriefingStamp("press", tightTreasuryRun)).toBeNull();

    const priceControlsRun = makeRun("routine");
    priceControlsRun.flags.priceControlsTurnsLeft = 1;
    expect(deriveBriefingStamp("guild", priceControlsRun)).toBe("URGENT");

    const blackMarketRun = makeRun("routine");
    blackMarketRun.flags.blackMarketSeverity = 16;
    expect(deriveBriefingStamp("guild", blackMarketRun)).toBe("URGENT");
  });

  it("derives CONFIDENTIAL on treasury and guild for non-urgent structural alerts", () => {
    const debtRun = makeRun("routine");
    debtRun.vars.foreignDebt = 300;
    expect(deriveBriefingStamp("treasury", debtRun)).toBe("CONFIDENTIAL");
    expect(deriveBriefingStamp("press", debtRun)).toBeNull();
    expect(deriveBriefingStamp("guild", debtRun)).toBeNull();

    const lowApprovalTreasuryRun = makeRun("routine");
    lowApprovalTreasuryRun.vars.approval = 39;
    expect(deriveBriefingStamp("treasury", lowApprovalTreasuryRun)).toBe("CONFIDENTIAL");
    expect(deriveBriefingStamp("press", lowApprovalTreasuryRun)).toBeNull();

    const fiatRun = makeRun("routine");
    fiatRun.flags.goldStandardActive = false;
    expect(deriveBriefingStamp("treasury", fiatRun)).toBe("CONFIDENTIAL");
    expect(deriveBriefingStamp("guild", fiatRun)).toBe("CONFIDENTIAL");

    const leakageRun = makeRun("routine");
    leakageRun.flags.blackMarketSeverity = 6;
    expect(deriveBriefingStamp("guild", leakageRun)).toBe("CONFIDENTIAL");
  });
});

describe("getBriefingPersonaViewModel", () => {
  it("returns distinct calm and strained portrait assets and accurate metadata", () => {
    const calmRun = makeRun("routine");
    const calmPress = getBriefingPersonaViewModel("press", calmRun);
    const calmTreasury = getBriefingPersonaViewModel("treasury", calmRun);
    const calmGuild = getBriefingPersonaViewModel("guild", calmRun);

    expect(calmPress.roleLabel).toBe("Editor-in-Chief");
    expect(calmTreasury.roleLabel).toBe("Treasury Undersecretary");
    expect(calmGuild.roleLabel).toBe("Merchant Guildmaster");
    expect(calmPress.mood).toBe("calm");
    expect(calmTreasury.mood).toBe("calm");
    expect(calmGuild.mood).toBe("calm");
    expect(calmPress.portraitAlt).toContain("Editor-in-Chief");
    expect(calmPress.portraitAlt).toContain("calm");

    const overtimeRun = makeRun("routine");
    overtimeRun.phase = "AUTHORITARIAN_OVERTIME";
    const strainedPress = getBriefingPersonaViewModel("press", overtimeRun);
    const strainedTreasury = getBriefingPersonaViewModel("treasury", overtimeRun);
    const strainedGuild = getBriefingPersonaViewModel("guild", overtimeRun);

    expect(strainedPress.mood).toBe("strained");
    expect(strainedTreasury.mood).toBe("strained");
    expect(strainedGuild.mood).toBe("strained");
    expect(strainedPress.portraitSrc).not.toBe(calmPress.portraitSrc);
    expect(strainedTreasury.portraitSrc).not.toBe(calmTreasury.portraitSrc);
    expect(strainedGuild.portraitSrc).not.toBe(calmGuild.portraitSrc);
  });
});
