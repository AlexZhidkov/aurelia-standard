import type {
  BriefingChannel,
  ConceptTag,
  CrisisType,
  EventKind,
  GameEvent,
  GamePhase,
  PolicyDeltas,
  RegimeBriefingDoc,
  RegimeKey,
} from "./types.ts";

const VALID_PHASES: ReadonlySet<GamePhase> = new Set([
  "TERM_1",
  "AUTHORITARIAN_OVERTIME",
]);

const VALID_KINDS: ReadonlySet<EventKind> = new Set([
  "routine",
  "shock",
  "crisis",
]);

const VALID_CRISIS_TYPES: ReadonlySet<CrisisType> = new Set([
  "GOLD_RUN",
  "EMPTY_SHELVES",
  "DEBT_SQUEEZE",
]);

const VALID_CONCEPT_TAGS: ReadonlySet<ConceptTag> = new Set([
  "SOUND_MONEY",
  "FIAT_TRANSITION",
  "CANTILLON_EFFECT",
  "TIME_PREFERENCE",
  "DEBT_SLAVERY",
  "PRICE_CONTROLS",
]);

const NUMERIC_DELTA_KEYS: ReadonlySet<keyof PolicyDeltas> = new Set([
  "treasuryCash",
  "approval",
  "realCapital",
  "goldReserves",
  "timePreference",
  "blackMarketSeverity",
  "capitalGrowthPenaltyTurns",
  "pressCensoredTurns",
]);

const ALLOWED_DELTA_KEYS: ReadonlySet<string> = new Set([
  ...NUMERIC_DELTA_KEYS,
  "suspendGold",
]);

const VALID_CHANNELS: readonly BriefingChannel[] = ["press", "treasury", "guild"];

const ACTIVE_REGIMES: readonly RegimeKey[] = [
  "gold_calm",
  "tight_budget",
  "fiat_boom",
  "rising_inflation",
  "price_controls",
  "pre_election",
  "severe_crisis",
];

const ALL_REGIMES: ReadonlySet<RegimeKey> = new Set([
  "inauguration",
  ...ACTIVE_REGIMES,
]);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateEvents(events: unknown): string[] {
  const errors: string[] = [];
  if (!Array.isArray(events)) {
    return ["Events catalog must be an array"];
  }
  if (events.length !== 44) {
    errors.push(`Expected 44 events, found ${events.length}`);
  }

  const seenIds = new Set<string>();
  const phaseKindCounts = new Map<string, number>();
  const crisisCounts = new Map<string, number>();

  let hasCensorship = false;
  let hasGoldConfiscation = false;
  let hasPricePolice = false;
  let hasEmergencyDecree = false;

  for (let i = 0; i < events.length; i++) {
    const raw = events[i];
    const prefix = `Event[${i}]`;
    if (!isRecord(raw)) {
      errors.push(`${prefix} must be an object`);
      continue;
    }

    const ev = raw as Partial<GameEvent>;
    if (!isNonEmptyString(ev.id)) {
      errors.push(`${prefix} missing non-empty id`);
    } else if (seenIds.has(ev.id)) {
      errors.push(`${prefix} duplicate id "${ev.id}"`);
    } else {
      seenIds.add(ev.id);
    }

    const label = isNonEmptyString(ev.id) ? ev.id : prefix;

    if (!isNonEmptyString(ev.title)) errors.push(`${label} missing title`);
    if (!isNonEmptyString(ev.description)) errors.push(`${label} missing description`);

    if (!ev.kind || !VALID_KINDS.has(ev.kind)) {
      errors.push(`${label} has invalid kind "${String(ev.kind)}"`);
    }
    if (!ev.phase || !VALID_PHASES.has(ev.phase)) {
      errors.push(`${label} has invalid phase "${String(ev.phase)}"`);
    }

    if (ev.kind === "crisis") {
      if (!ev.crisisType || !VALID_CRISIS_TYPES.has(ev.crisisType)) {
        errors.push(`${label} (crisis) missing valid crisisType`);
      } else if (ev.phase && VALID_PHASES.has(ev.phase)) {
        const key = `${ev.phase}:${ev.crisisType}`;
        crisisCounts.set(key, (crisisCounts.get(key) ?? 0) + 1);
      }
    } else if (ev.crisisType !== undefined) {
      errors.push(`${label} (${String(ev.kind)}) must not have crisisType`);
    }

    if (ev.kind && ev.phase && VALID_KINDS.has(ev.kind) && VALID_PHASES.has(ev.phase)) {
      const pk = `${ev.phase}:${ev.kind}`;
      phaseKindCounts.set(pk, (phaseKindCounts.get(pk) ?? 0) + 1);
    }

    if (!Array.isArray(ev.choices) || ev.choices.length < 2) {
      errors.push(`${label} must have at least 2 choices`);
      continue;
    }

    for (let c = 0; c < ev.choices.length; c++) {
      const choice = ev.choices[c];
      const cLabel = `${label}.choices[${c}]`;
      if (!isRecord(choice)) {
        errors.push(`${cLabel} must be an object`);
        continue;
      }
      if (!isNonEmptyString(choice.id)) errors.push(`${cLabel} missing id`);
      if (!isNonEmptyString(choice.label)) errors.push(`${cLabel} missing label`);
      if (!isNonEmptyString(choice.summary)) errors.push(`${cLabel} missing summary`);

      if (
        choice.conceptTag !== undefined &&
        !VALID_CONCEPT_TAGS.has(choice.conceptTag as ConceptTag)
      ) {
        errors.push(`${cLabel} has invalid conceptTag "${String(choice.conceptTag)}"`);
      }

      if (!isRecord(choice.deltas)) {
        errors.push(`${cLabel} missing deltas object`);
        continue;
      }

      for (const [key, val] of Object.entries(choice.deltas)) {
        if (!ALLOWED_DELTA_KEYS.has(key)) {
          errors.push(`${cLabel} has unknown delta key "${key}"`);
          continue;
        }
        if (key === "suspendGold") {
          if (typeof val !== "boolean") {
            errors.push(`${cLabel}.deltas.suspendGold must be boolean`);
          }
        } else if (typeof val !== "number" || !Number.isFinite(val)) {
          errors.push(`${cLabel}.deltas.${key} must be a finite number`);
        }
      }

      if (ev.phase === "AUTHORITARIAN_OVERTIME" && ev.kind === "routine") {
        const d = choice.deltas as PolicyDeltas;
        if ((d.pressCensoredTurns ?? 0) > 0) hasCensorship = true;
        if ((d.goldReserves ?? 0) > 0 && (d.realCapital ?? 0) < 0) {
          hasGoldConfiscation = true;
        }
        if ((d.blackMarketSeverity ?? 0) > 0 && (d.realCapital ?? 0) < 0) {
          hasPricePolice = true;
        }
        if (
          typeof choice.id === "string" &&
          choice.id.includes("decree") &&
          ((d.treasuryCash ?? 0) > 0 || (d.approval ?? 0) > 0) &&
          (d.realCapital ?? 0) < 0
        ) {
          hasEmergencyDecree = true;
        }
      }
    }
  }

  const expectedPhaseKinds: Array<[string, number]> = [
    ["TERM_1:routine", 14],
    ["TERM_1:shock", 8],
    ["TERM_1:crisis", 6],
    ["AUTHORITARIAN_OVERTIME:routine", 10],
    ["AUTHORITARIAN_OVERTIME:crisis", 6],
  ];
  for (const [key, expected] of expectedPhaseKinds) {
    const actual = phaseKindCounts.get(key) ?? 0;
    if (actual !== expected) {
      errors.push(`Expected ${expected} events for ${key}, found ${actual}`);
    }
  }

  for (const phase of VALID_PHASES) {
    for (const crisisType of VALID_CRISIS_TYPES) {
      const key = `${phase}:${crisisType}`;
      const actual = crisisCounts.get(key) ?? 0;
      if (actual !== 2) {
        errors.push(`Expected 2 crisis events for ${key}, found ${actual}`);
      }
    }
  }

  if (!hasCensorship) errors.push("Authoritarian Overtime missing censorship policy choice");
  if (!hasGoldConfiscation) errors.push("Authoritarian Overtime missing gold confiscation policy choice");
  if (!hasPricePolice) errors.push("Authoritarian Overtime missing price police/rationing policy choice");
  if (!hasEmergencyDecree) errors.push("Authoritarian Overtime missing emergency decree policy choice");

  return errors;
}

function validateBriefings(briefings: unknown): string[] {
  const errors: string[] = [];
  if (!Array.isArray(briefings)) {
    return ["Briefings catalog must be an array"];
  }
  if (briefings.length !== 66) {
    errors.push(`Expected 66 briefings, found ${briefings.length}`);
  }

  const seenIds = new Set<string>();
  const channelRegimeCounts = new Map<string, number>();

  for (let i = 0; i < briefings.length; i++) {
    const raw = briefings[i];
    const prefix = `Briefing[${i}]`;
    if (!isRecord(raw)) {
      errors.push(`${prefix} must be an object`);
      continue;
    }

    const doc = raw as Partial<RegimeBriefingDoc>;
    if (!isNonEmptyString(doc.id)) {
      errors.push(`${prefix} missing non-empty id`);
    } else if (seenIds.has(doc.id)) {
      errors.push(`${prefix} duplicate id "${doc.id}"`);
    } else {
      seenIds.add(doc.id);
    }

    const label = isNonEmptyString(doc.id) ? doc.id : prefix;

    if (!doc.channel || !VALID_CHANNELS.includes(doc.channel)) {
      errors.push(`${label} has invalid channel "${String(doc.channel)}"`);
    }
    if (!doc.regime || !ALL_REGIMES.has(doc.regime)) {
      errors.push(`${label} has invalid regime "${String(doc.regime)}"`);
    }

    if (doc.channel && doc.regime) {
      const expectedKey = `${doc.channel}:${doc.regime}`;
      if (doc.channelRegime !== expectedKey) {
        errors.push(
          `${label} channelRegime "${String(doc.channelRegime)}" !== "${expectedKey}"`,
        );
      }
      channelRegimeCounts.set(
        expectedKey,
        (channelRegimeCounts.get(expectedKey) ?? 0) + 1,
      );
    }

    if (!isNonEmptyString(doc.body)) errors.push(`${label} missing body`);

    if (doc.channel === "press") {
      if (!isNonEmptyString(doc.headline)) errors.push(`${label} missing headline`);
      if (!isNonEmptyString(doc.subhead)) errors.push(`${label} missing subhead`);
    } else if (doc.channel === "treasury" || doc.channel === "guild") {
      if (!isNonEmptyString(doc.subject)) errors.push(`${label} missing subject`);
    }
  }

  for (const channel of VALID_CHANNELS) {
    const inaugKey = `${channel}:inauguration`;
    const inaugCount = channelRegimeCounts.get(inaugKey) ?? 0;
    if (inaugCount !== 1) {
      errors.push(`Expected 1 briefing for ${inaugKey}, found ${inaugCount}`);
    }
    for (const regime of ACTIVE_REGIMES) {
      const key = `${channel}:${regime}`;
      const count = channelRegimeCounts.get(key) ?? 0;
      if (count !== 3) {
        errors.push(`Expected 3 briefings for ${key}, found ${count}`);
      }
    }
  }

  return errors;
}

/**
 * Validates the extracted fiat-trap-4y events and briefings catalogs against
 * src/types.ts constraints and Issue #4 completeness requirements.
 */
export function validateFiatTrapCatalog(
  events: unknown,
  briefings: unknown,
): string[] {
  return [...validateEvents(events), ...validateBriefings(briefings)];
}
