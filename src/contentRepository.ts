import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { getDb } from "./firebase.ts";
import type {
  BriefingBundle,
  BriefingChannel,
  ConceptExplanation,
  ConceptTag,
  CrisisType,
  EventKind,
  GameEvent,
  RegimeBriefingDoc,
  RegimeKey,
} from "./types.ts";

function pickUnused<T extends { id: string }>(items: T[], usedIds: string[]): T | null {
  if (items.length === 0) return null;
  const usedSet = new Set(usedIds);
  const unused = items.filter((item) => !usedSet.has(item.id));
  const pool = unused.length > 0 ? unused : items;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx];
}

export async function fetchEventForTurn(
  kind: EventKind,
  usedIds: string[],
  crisisType?: CrisisType,
): Promise<GameEvent> {
  const db = getDb();
  const eventsRef = collection(db, "content_events");

  const q =
    kind === "crisis" && crisisType
      ? query(eventsRef, where("crisisType", "==", crisisType))
      : query(eventsRef, where("kind", "==", kind));

  const snap = await getDocs(q);
  const events = snap.docs.map((d) => ({ ...(d.data() as GameEvent), id: d.id }));
  const chosen = pickUnused(events, usedIds);

  if (!chosen) {
    throw new Error(`No Firestore event found for kind=${kind} crisisType=${crisisType ?? "none"}`);
  }
  return chosen;
}

async function fetchChannelBriefing(
  channel: BriefingChannel,
  regime: RegimeKey,
  usedBriefingIds: string[],
): Promise<RegimeBriefingDoc> {
  const db = getDb();
  const briefingsRef = collection(db, "content_briefings");
  const primaryKey = `${channel}:${regime}`;

  let snap = await getDocs(query(briefingsRef, where("channelRegime", "==", primaryKey)));
  if (snap.empty && regime !== "gold_calm") {
    snap = await getDocs(query(briefingsRef, where("channelRegime", "==", `${channel}:gold_calm`)));
  }

  const docs = snap.docs.map((d) => ({ ...(d.data() as RegimeBriefingDoc), id: d.id }));
  const chosen = pickUnused(docs, usedBriefingIds);
  if (!chosen) {
    throw new Error(`No Firestore briefing found for ${primaryKey}`);
  }
  return chosen;
}

export async function fetchInaugurationBriefing(): Promise<{
  bundle: BriefingBundle;
  briefingIds: string[];
}> {
  const [press, treasury, guild] = await Promise.all([
    fetchChannelBriefing("press", "inauguration", []),
    fetchChannelBriefing("treasury", "inauguration", []),
    fetchChannelBriefing("guild", "inauguration", []),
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
  regime: RegimeKey,
  usedBriefingIds: string[],
): Promise<{
  bundle: BriefingBundle;
  briefingIds: string[];
}> {
  const [press, treasury, guild] = await Promise.all([
    fetchChannelBriefing("press", regime, usedBriefingIds),
    fetchChannelBriefing("treasury", regime, usedBriefingIds),
    fetchChannelBriefing("guild", regime, usedBriefingIds),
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
