import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore/lite";
import { getDb } from "./firebase.ts";
import type {
  BriefingBundle,
  BriefingChannel,
  ConceptExplanation,
  ConceptTag,
  CrisisType,
  EventKind,
  GameEvent,
  GamePhase,
  RegimeBriefingDoc,
  RegimeKey,
  ScenarioId,
} from "./types.ts";

function pickUnused<T extends { id: string }>(
  items: T[],
  usedIds: string[],
  rng: () => number = Math.random,
): T | null {
  if (items.length === 0) return null;
  const usedSet = new Set(usedIds);
  const unused = items.filter((item) => !usedSet.has(item.id));
  const pool = unused.length > 0 ? unused : items;
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[idx];
}

export function selectEventCandidate(
  events: GameEvent[],
  usedIds: string[],
  phase?: GamePhase,
  rng: () => number = Math.random,
): GameEvent | null {
  const phaseFiltered = phase ? events.filter((e) => e.phase === phase) : [];
  const candidates = phaseFiltered.length > 0 ? phaseFiltered : events;
  return pickUnused(candidates, usedIds, rng);
}

export async function fetchEventForTurn(
  scenarioId: ScenarioId,
  kind: EventKind,
  usedIds: string[],
  crisisType?: CrisisType,
  phase?: GamePhase,
): Promise<GameEvent> {
  const db = getDb();
  const eventsRef = collection(db, "scenarios", scenarioId, "events");

  const q =
    kind === "crisis" && crisisType
      ? query(eventsRef, where("crisisType", "==", crisisType))
      : query(eventsRef, where("kind", "==", kind));

  const snap = await getDocs(q);
  const events = snap.docs.map((d) => ({ ...(d.data() as GameEvent), id: d.id }));
  const chosen = selectEventCandidate(events, usedIds, phase);

  if (!chosen) {
    throw new Error(
      `No Firestore event found for scenario=${scenarioId} kind=${kind} crisisType=${crisisType ?? "none"}`,
    );
  }
  return chosen;
}

async function fetchChannelBriefing(
  scenarioId: ScenarioId,
  channel: BriefingChannel,
  regime: RegimeKey,
  usedBriefingIds: string[],
): Promise<RegimeBriefingDoc> {
  const db = getDb();
  const briefingsRef = collection(db, "scenarios", scenarioId, "briefings");
  const primaryKey = `${channel}:${regime}`;

  let snap = await getDocs(query(briefingsRef, where("channelRegime", "==", primaryKey)));
  if (snap.empty && regime !== "gold_calm") {
    snap = await getDocs(query(briefingsRef, where("channelRegime", "==", `${channel}:gold_calm`)));
  }

  const docs = snap.docs.map((d) => ({ ...(d.data() as RegimeBriefingDoc), id: d.id }));
  const chosen = pickUnused(docs, usedBriefingIds);
  if (!chosen) {
    throw new Error(`No Firestore briefing found for scenario=${scenarioId} ${primaryKey}`);
  }
  return chosen;
}

export async function fetchInaugurationBriefing(scenarioId: ScenarioId): Promise<{
  bundle: BriefingBundle;
  briefingIds: string[];
}> {
  const [press, treasury, guild] = await Promise.all([
    fetchChannelBriefing(scenarioId, "press", "inauguration", []),
    fetchChannelBriefing(scenarioId, "treasury", "inauguration", []),
    fetchChannelBriefing(scenarioId, "guild", "inauguration", []),
  ]);

  return {
    bundle: {
      press: { headline: press.headline, subhead: press.subhead, body: press.body },
      treasury: { subject: treasury.subject, body: treasury.body },
      guild: { subject: guild.subject, body: guild.body },
    },
    briefingIds: [press.id, treasury.id, guild.id],
  };
}

export async function fetchRegimeBriefing(
  scenarioId: ScenarioId,
  regime: RegimeKey,
  usedBriefingIds: string[],
): Promise<{
  bundle: BriefingBundle;
  briefingIds: string[];
}> {
  const [press, treasury, guild] = await Promise.all([
    fetchChannelBriefing(scenarioId, "press", regime, usedBriefingIds),
    fetchChannelBriefing(scenarioId, "treasury", regime, usedBriefingIds),
    fetchChannelBriefing(scenarioId, "guild", regime, usedBriefingIds),
  ]);

  return {
    bundle: {
      press: { headline: press.headline, subhead: press.subhead, body: press.body },
      treasury: { subject: treasury.subject, body: treasury.body },
      guild: { subject: guild.subject, body: guild.body },
    },
    briefingIds: [press.id, treasury.id, guild.id],
  };
}

export async function fetchConceptExplanations(
  tags: ConceptTag[],
): Promise<ConceptExplanation[]> {
  if (tags.length === 0) return [];
  const db = getDb();
  const uniqueTags = Array.from(new Set(tags));

  const docs = await Promise.all(
    uniqueTags.map(async (tag) => {
      const ref = doc(db, "content_concepts", tag);
      const snap = await getDoc(ref);
      if (!snap.exists()) return null;
      return { ...(snap.data() as ConceptExplanation), id: snap.id as ConceptTag };
    }),
  );

  return docs.filter((item): item is ConceptExplanation => item !== null);
}
