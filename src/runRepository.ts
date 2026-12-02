import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  where,
} from "firebase/firestore/lite";
import {
  fetchEventForTurn,
  fetchInaugurationBriefing,
} from "./contentRepository.ts";
import { createInitialRunState } from "./engine.ts";
import { getDb } from "./firebase.ts";
import type { GameRun, ScenarioId } from "./types.ts";

export const ACTIVE_SCENARIO_ID: ScenarioId = "fiat-trap-4y";

export async function loadLatestRun(
  uid: string,
  scenarioId: ScenarioId = ACTIVE_SCENARIO_ID,
): Promise<GameRun | null> {
  const db = getDb();
  const runsRef = collection(db, "users", uid, "runs");
  const q = query(
    runsRef,
    where("scenarioId", "==", scenarioId),
    orderBy("updatedAt", "desc"),
    limit(1),
  );
  const snap = await getDocs(q);
  if (snap.empty) {
    return null;
  }
  return snap.docs[0].data() as GameRun;
}

export async function saveRun(uid: string, run: GameRun): Promise<void> {
  const db = getDb();
  const runRef = doc(db, "users", uid, "runs", run.id);
  await setDoc(runRef, run);
}

export async function createNewRun(
  uid: string,
  scenarioId: ScenarioId = ACTIVE_SCENARIO_ID,
): Promise<GameRun> {
  const runId = crypto.randomUUID();
  const baseRun = createInitialRunState(runId, scenarioId);

  const [inauguration, firstEvent] = await Promise.all([
    fetchInaugurationBriefing(scenarioId),
    fetchEventForTurn(scenarioId, "routine", [], undefined, baseRun.phase),
  ]);

  const initializedRun: GameRun = {
    ...baseRun,
    usedRoutineIds: [firstEvent.id],
    usedBriefingIds: inauguration.briefingIds,
    currentEvent: firstEvent,
    currentBriefings: inauguration.bundle,
    updatedAt: Date.now(),
  };

  await saveRun(uid, initializedRun);
  return initializedRun;
}
