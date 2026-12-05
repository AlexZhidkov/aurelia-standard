import type { CrisisType, EventKind, GameRun, RegimeKey } from "./types.ts";

export type NewsreelId =
  | "inauguration"
  | "gold_suspended"
  | "regime_fiat_boom"
  | "regime_rising_inflation"
  | "regime_price_controls"
  | "crisis_gold_run"
  | "crisis_empty_shelves"
  | "crisis_debt_squeeze"
  | "authoritarian_overtime"
  | "ending_honorable_or_won"
  | "ending_collapse";

export interface NewsreelClipSpec {
  id: NewsreelId;
  src: string;
}

export const NEWSREEL_CATALOG: Record<NewsreelId, NewsreelClipSpec> = {
  inauguration: {
    id: "inauguration",
    src: "/newsreels/inauguration.mp4",
  },
  gold_suspended: {
    id: "gold_suspended",
    src: "/newsreels/gold_suspended.mp4",
  },
  regime_fiat_boom: {
    id: "regime_fiat_boom",
    src: "/newsreels/regime_fiat_boom.mp4",
  },
  regime_rising_inflation: {
    id: "regime_rising_inflation",
    src: "/newsreels/regime_rising_inflation.mp4",
  },
  regime_price_controls: {
    id: "regime_price_controls",
    src: "/newsreels/regime_price_controls.mp4",
  },
  crisis_gold_run: {
    id: "crisis_gold_run",
    src: "/newsreels/crisis_gold_run.mp4",
  },
  crisis_empty_shelves: {
    id: "crisis_empty_shelves",
    src: "/newsreels/crisis_empty_shelves.mp4",
  },
  crisis_debt_squeeze: {
    id: "crisis_debt_squeeze",
    src: "/newsreels/crisis_debt_squeeze.mp4",
  },
  authoritarian_overtime: {
    id: "authoritarian_overtime",
    src: "/newsreels/authoritarian_overtime.mp4",
  },
  ending_honorable_or_won: {
    id: "ending_honorable_or_won",
    src: "/newsreels/ending_honorable_or_won.mp4",
  },
  ending_collapse: {
    id: "ending_collapse",
    src: "/newsreels/ending_collapse.mp4",
  },
};

export interface NewsreelStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type NewsreelTransitionContext =
  | {
      type: "start";
      run: GameRun;
    }
  | {
      type: "quarter_close";
      previousRun: GameRun;
      resolvedRun: GameRun;
      nextEventKind?: EventKind;
      nextCrisisType?: CrisisType;
      nextRegime?: RegimeKey;
    };

const STORAGE_PREFIX = "aurelia:newsreels:";

function getStorageKey(runId: string): string {
  return `${STORAGE_PREFIX}${runId}`;
}

export function getPlayedNewsreels(
  runId: string,
  storage: NewsreelStorage | null | undefined,
): Set<NewsreelId> {
  if (!storage) return new Set();
  try {
    const raw = storage.getItem(getStorageKey(runId));
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    const valid = parsed.filter(
      (item): item is NewsreelId =>
        typeof item === "string" && item in NEWSREEL_CATALOG,
    );
    return new Set(valid);
  } catch {
    return new Set();
  }
}

export function markNewsreelPlayed(
  runId: string,
  clipId: NewsreelId,
  storage: NewsreelStorage | null | undefined,
): void {
  if (!storage) return;
  try {
    const played = getPlayedNewsreels(runId, storage);
    played.add(clipId);
    storage.setItem(getStorageKey(runId), JSON.stringify([...played]));
  } catch {
    // Ignore storage quota or private-browsing errors so gameplay is never blocked.
  }
}

const CRISIS_CLIP_MAP: Record<CrisisType, NewsreelId> = {
  GOLD_RUN: "crisis_gold_run",
  EMPTY_SHELVES: "crisis_empty_shelves",
  DEBT_SQUEEZE: "crisis_debt_squeeze",
};

const REGIME_CLIP_MAP: Partial<Record<RegimeKey, NewsreelId>> = {
  fiat_boom: "regime_fiat_boom",
  rising_inflation: "regime_rising_inflation",
  price_controls: "regime_price_controls",
};

function getTransitionCandidates(context: NewsreelTransitionContext): NewsreelId[] {
  if (context.type === "start") {
    return ["inauguration"];
  }

  const { previousRun, resolvedRun, nextEventKind, nextCrisisType, nextRegime } = context;

  if (resolvedRun.status === "WON" || resolvedRun.status === "ELECTION_LOST") {
    return ["ending_honorable_or_won"];
  }
  if (resolvedRun.status !== "ACTIVE") {
    return ["ending_collapse"];
  }

  const candidates: NewsreelId[] = [];

  if (
    previousRun.phase !== "AUTHORITARIAN_OVERTIME" &&
    resolvedRun.phase === "AUTHORITARIAN_OVERTIME"
  ) {
    candidates.push("authoritarian_overtime");
  }

  if (previousRun.flags.goldStandardActive && !resolvedRun.flags.goldStandardActive) {
    candidates.push("gold_suspended");
  }

  if (nextEventKind === "crisis" && nextCrisisType) {
    candidates.push(CRISIS_CLIP_MAP[nextCrisisType]);
  }

  if (nextRegime) {
    const regimeClip = REGIME_CLIP_MAP[nextRegime];
    if (regimeClip) {
      candidates.push(regimeClip);
    }
  }

  return candidates;
}

/**
 * Evaluates a Game Run transition for `fiat-trap-4y`, returning at most one
 * unplayed Newsreel ID in strict priority order and recording it in per-run storage.
 */
export function selectNewsreelForTransition(
  context: NewsreelTransitionContext,
  storage: NewsreelStorage | null | undefined,
): NewsreelId | null {
  const run = context.type === "start" ? context.run : context.resolvedRun;
  if (run.scenarioId !== "fiat-trap-4y") {
    return null;
  }

  const played = getPlayedNewsreels(run.id, storage);
  const candidate = getTransitionCandidates(context).find((id) => !played.has(id)) ?? null;

  if (!candidate) {
    return null;
  }

  markNewsreelPlayed(run.id, candidate, storage);
  return candidate;
}
