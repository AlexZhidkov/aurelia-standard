import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { CrisisType, EventKind, GameEvent, GamePhase } from "../src/types.ts";

const PROJECT_ID = "aurelia-standard";
const DB_PATH = `projects/${PROJECT_ID}/databases/(default)/documents`;
const EVENTS_COLLECTION = "scenarios/fiat-trap-4y/events";
const BASE_URL = `https://firestore.googleapis.com/v1/${DB_PATH}`;

export const DEFAULT_FIXTURE_PATH = resolve(
  process.cwd(),
  "scripts/fixtures/fiat-trap-4y-events.json",
);
export const DEFAULT_SEED_PATH = resolve(
  process.cwd(),
  "scripts/seed/fiat-trap-4y-events.json",
);

interface FirestoreValue {
  nullValue?: null;
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

export interface FirestoreRawDoc {
  name: string;
  fields?: Record<string, FirestoreValue>;
}

function decodeValue(val: FirestoreValue): unknown {
  if ("nullValue" in val) return null;
  if ("stringValue" in val) return val.stringValue ?? "";
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("arrayValue" in val) {
    return (val.arrayValue?.values ?? []).map(decodeValue);
  }
  if ("mapValue" in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields ?? {})) {
      out[k] = decodeValue(v);
    }
    return out;
  }
  return null;
}

export function decodeFirestoreDoc(doc: FirestoreRawDoc): GameEvent {
  const fields: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(doc.fields ?? {})) {
    fields[key] = decodeValue(val);
  }
  const docId = doc.name.split("/").pop() ?? "";
  return {
    ...(fields as unknown as GameEvent),
    id: (fields.id as string | undefined) ?? docId,
  };
}

export function sortEventsDeterministically(events: readonly GameEvent[]): GameEvent[] {
  return [...events].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function makeSyntheticEvent(
  id: string,
  kind: EventKind,
  phase: GamePhase,
  crisisType?: CrisisType,
): GameEvent {
  return {
    id,
    kind,
    phase,
    ...(crisisType ? { crisisType } : {}),
    title: `Synthetic ${kind} (${id})`,
    description: `Synthetic fallback event ${id} for credential-free CI.`,
    choices: [
      {
        id: `${id}_austerity`,
        label: "Hold Fiscal Line",
        summary: "Preserves treasury discipline",
        deltas: { treasuryCash: 10, approval: kind === "shock" ? -12 : -4, timePreference: -1 },
        conceptTag: "SOUND_MONEY",
      },
      {
        id: `${id}_stimulus`,
        label: "Approve Relief Outlay",
        summary: "Supports immediate demand",
        deltas: { treasuryCash: -60, approval: 5, timePreference: 2 },
        conceptTag: "CANTILLON_EFFECT",
      },
      {
        id: `${id}_reform`,
        label: "Charter Private Syndicate",
        summary: "Boosts economic capacity",
        deltas: { treasuryCash: -15, approval: -2, realCapital: 3 },
        conceptTag: "TIME_PREFERENCE",
      },
    ],
  };
}

export function generateSyntheticFallbackEvents(): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 1; i <= 18; i++) {
    events.push(makeSyntheticEvent(`syn_t1_routine_${String(i).padStart(2, "0")}`, "routine", "TERM_1"));
  }
  for (let i = 1; i <= 12; i++) {
    events.push(makeSyntheticEvent(`syn_t1_shock_${String(i).padStart(2, "0")}`, "shock", "TERM_1"));
  }
  for (let i = 1; i <= 8; i++) {
    events.push(
      makeSyntheticEvent(
        `syn_ot_routine_${String(i).padStart(2, "0")}`,
        "routine",
        "AUTHORITARIAN_OVERTIME",
      ),
    );
  }
  const crises: Array<[CrisisType, number]> = [
    ["GOLD_RUN", 2],
    ["EMPTY_SHELVES", 2],
    ["DEBT_SQUEEZE", 2],
  ];
  for (const [crisisType, count] of crises) {
    for (let i = 1; i <= count; i++) {
      events.push(
        makeSyntheticEvent(
          `syn_crisis_${crisisType.toLowerCase()}_${String(i).padStart(2, "0")}`,
          "crisis",
          "TERM_1",
          crisisType,
        ),
      );
    }
  }
  return sortEventsDeterministically(events);
}

export function resolveFallbackEvents(seedPath: string = DEFAULT_SEED_PATH): {
  events: GameEvent[];
  source: "seed-json" | "synthetic";
} {
  if (existsSync(seedPath)) {
    const parsed = JSON.parse(readFileSync(seedPath, "utf8")) as GameEvent[];
    return {
      events: sortEventsDeterministically(parsed),
      source: "seed-json",
    };
  }
  return {
    events: generateSyntheticFallbackEvents(),
    source: "synthetic",
  };
}

function tryGetAccessToken(): string | null {
  const envToken = process.env.CLOUDSDK_AUTH_ACCESS_TOKEN?.trim();
  if (envToken) return envToken;
  try {
    const token = execSync("gcloud auth print-access-token", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return token.length > 0 ? token : null;
  } catch {
    return null;
  }
}

async function fetchEventsFromFirestore(token: string): Promise<GameEvent[]> {
  const docs: GameEvent[] = [];
  let pageToken = "";

  do {
    const params = new URLSearchParams({ pageSize: "300" });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(`${BASE_URL}/${EVENTS_COLLECTION}?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new Error(`Firestore list failed (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as {
      documents?: FirestoreRawDoc[];
      nextPageToken?: string;
    };
    for (const raw of data.documents ?? []) {
      docs.push(decodeFirestoreDoc(raw));
    }
    pageToken = data.nextPageToken ?? "";
  } while (pageToken);

  return sortEventsDeterministically(docs);
}

export async function exportFiatTrapEvents(options?: {
  outputPath?: string;
  seedPath?: string;
}): Promise<{ count: number; source: "firestore" | "seed-json" | "synthetic"; outputPath: string }> {
  const outputPath = options?.outputPath ?? DEFAULT_FIXTURE_PATH;
  const seedPath = options?.seedPath ?? DEFAULT_SEED_PATH;

  let events: GameEvent[];
  let source: "firestore" | "seed-json" | "synthetic";

  const token = tryGetAccessToken();
  if (token) {
    try {
      events = await fetchEventsFromFirestore(token);
      source = "firestore";
      mkdirSync(dirname(outputPath), { recursive: true });
      writeFileSync(outputPath, `${JSON.stringify(events, null, 2)}\n`, "utf8");
      return { count: events.length, source, outputPath };
    } catch (err) {
      console.warn(
        `Firestore fetch failed (${err instanceof Error ? err.message : String(err)}); using fallback.`,
      );
    }
  }

  const fallback = resolveFallbackEvents(seedPath);
  events = fallback.events;
  source = fallback.source;

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(events, null, 2)}\n`, "utf8");

  return { count: events.length, source, outputPath };
}

const isCli =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isCli) {
  exportFiatTrapEvents()
    .then((result) => {
      console.log(
        `Exported ${result.count} events from ${result.source} -> ${result.outputPath}`,
      );
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
