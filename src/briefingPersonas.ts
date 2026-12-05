import guildCalmPortrait from "./assets/portraits/guild-calm.svg"; // Temporary SVG fallback; swap to .png after image-generation quota resets
import guildStrainedPortrait from "./assets/portraits/guild-strained.svg"; // Temporary SVG fallback; swap to .png after image-generation quota resets
import pressCalmPortrait from "./assets/portraits/press-calm.png";
import pressStrainedPortrait from "./assets/portraits/press-strained.svg"; // Temporary SVG fallback; swap to .png after image-generation quota resets
import treasuryCalmPortrait from "./assets/portraits/treasury-calm.png";
import treasuryStrainedPortrait from "./assets/portraits/treasury-strained.svg"; // Temporary SVG fallback; swap to .png after image-generation quota resets
import { classifyRegime } from "./engine.ts";
import type { BriefingChannel, GamePhase, GameRun, RegimeKey } from "./types.ts";

export type PortraitMood = "calm" | "strained";
export type BriefingStamp = "URGENT" | "CONFIDENTIAL" | "CENSORED";

export interface BriefingPersonaViewModel {
  channel: BriefingChannel;
  roleLabel: string;
  mood: PortraitMood;
  portraitSrc: string;
  portraitAlt: string;
  stamp: BriefingStamp | null;
}

const PERSONA_META: Record<
  BriefingChannel,
  { roleLabel: string; portraits: Record<PortraitMood, string> }
> = {
  press: {
    roleLabel: "Editor-in-Chief",
    portraits: {
      calm: pressCalmPortrait,
      strained: pressStrainedPortrait,
    },
  },
  treasury: {
    roleLabel: "Treasury Undersecretary",
    portraits: {
      calm: treasuryCalmPortrait,
      strained: treasuryStrainedPortrait,
    },
  },
  guild: {
    roleLabel: "Merchant Guildmaster",
    portraits: {
      calm: guildCalmPortrait,
      strained: guildStrainedPortrait,
    },
  },
};

/**
 * Selects whether a Briefing persona's portrait should appear calm or strained
 * based on the active Regime and Authoritarian Overtime phase.
 */
export function selectPortraitMood(
  channel: BriefingChannel,
  regime: RegimeKey,
  phase: GamePhase,
): PortraitMood {
  if (phase === "AUTHORITARIAN_OVERTIME") {
    return "strained";
  }

  switch (regime) {
    case "severe_crisis":
    case "price_controls":
    case "rising_inflation":
      return "strained";
    case "tight_budget":
      return channel === "treasury" ? "strained" : "calm";
    case "fiat_boom":
      return channel === "guild" ? "strained" : "calm";
    case "pre_election":
      return channel === "press" ? "strained" : "calm";
    case "inauguration":
    case "gold_calm":
      return "calm";
  }
}

/**
 * Derives the editorial urgency stamp for a Briefing card from active GameRun state.
 */
export function deriveBriefingStamp(
  channel: BriefingChannel,
  run: GameRun,
): BriefingStamp | null {
  const isCrisis = run.currentEvent?.kind === "crisis";
  const isOvertime = run.phase === "AUTHORITARIAN_OVERTIME";
  const isCensored = (run.flags.pressCensoredTurns ?? 0) > 0;

  if (channel === "press" && isCensored) {
    return "CENSORED";
  }
  if (isCrisis || isOvertime) {
    return "URGENT";
  }

  switch (channel) {
    case "press":
      return run.vars.approval < 30 ? "URGENT" : null;
    case "treasury":
      if (run.vars.treasuryCash < 60) return "URGENT";
      if (!run.flags.goldStandardActive || run.vars.foreignDebt > 0 || run.vars.approval < 40) {
        return "CONFIDENTIAL";
      }
      return null;
    case "guild":
      if (run.flags.priceControlsTurnsLeft > 0 || run.flags.blackMarketSeverity > 15) {
        return "URGENT";
      }
      if (!run.flags.goldStandardActive || run.flags.blackMarketSeverity > 5) {
        return "CONFIDENTIAL";
      }
      return null;
  }
}

/**
 * Builds the complete Briefing persona view model (mood, portrait asset, alt text, and stamp)
 * for a given channel and active GameRun.
 */
export function getBriefingPersonaViewModel(
  channel: BriefingChannel,
  run: GameRun,
): BriefingPersonaViewModel {
  const regime = classifyRegime(run);
  const mood = selectPortraitMood(channel, regime, run.phase);
  const stamp = deriveBriefingStamp(channel, run);
  const meta = PERSONA_META[channel];

  return {
    channel,
    roleLabel: meta.roleLabel,
    mood,
    portraitSrc: meta.portraits[mood],
    portraitAlt: `${meta.roleLabel} (${mood})`,
    stamp,
  };
}
