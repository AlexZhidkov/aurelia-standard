import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const PROJECT_ID = "aurelia-standard";
const DB_PATH = `projects/${PROJECT_ID}/databases/(default)/documents`;
const BASE_URL = `https://firestore.googleapis.com/v1/${DB_PATH}`;
const COMMIT_URL = `${BASE_URL}:commit`;
const BATCH_LIMIT = 20;
const MAX_RETRIES = 6;

function getAccessToken() {
  return execSync("gcloud auth print-access-token", { encoding: "utf8" }).trim();
}

function encodeValue(value) {
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(encodeValue) } };
  }
  if (typeof value === "object") {
    return { mapValue: { fields: encodeFields(value) } };
  }
  throw new Error(`Unsupported Firestore value type: ${typeof value}`);
}

function encodeFields(obj) {
  const fields = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      fields[key] = encodeValue(value);
    }
  }
  return fields;
}

async function listCollectionDocNames(collectionPath, token) {
  const names = [];
  let pageToken = "";

  do {
    const params = new URLSearchParams({ pageSize: "300" });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(`${BASE_URL}/${collectionPath}?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new Error(`List ${collectionPath} failed (${res.status}): ${await res.text()}`);
    }
    const data = await res.json();
    for (const doc of data.documents ?? []) {
      names.push(doc.name);
    }
    pageToken = data.nextPageToken ?? "";
  } while (pageToken);

  return names;
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function commitWrites(writes, token) {
  for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
    const chunk = writes.slice(i, i + BATCH_LIMIT);
    let attempt = 0;

    while (true) {
      const res = await fetch(COMMIT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ writes: chunk }),
      });
      if (res.ok) break;

      const body = await res.text();
      if ((res.status === 429 || res.status === 503) && attempt < MAX_RETRIES) {
        const delayMs = 1000 * 2 ** attempt;
        console.warn(
          `Commit batch ${i / BATCH_LIMIT + 1} hit ${res.status}, retrying in ${delayMs}ms...`,
        );
        await sleep(delayMs);
        attempt += 1;
        continue;
      }
      throw new Error(`Commit failed (${res.status}): ${body}`);
    }

    if (i + BATCH_LIMIT < writes.length) {
      await sleep(250);
    }
  }
}

async function main() {
  const eventsPath = resolve(process.cwd(), "scripts/seed/fiat-trap-4y-events.json");
  const briefingsPath = resolve(process.cwd(), "scripts/seed/fiat-trap-4y-briefings.json");

  const events = JSON.parse(readFileSync(eventsPath, "utf8"));
  const briefings = JSON.parse(readFileSync(briefingsPath, "utf8"));

  if (events.length !== 44 || briefings.length !== 66) {
    throw new Error(
      `Unexpected seed counts: events=${events.length}, briefings=${briefings.length}`,
    );
  }

  const token = getAccessToken();

  const existingEvents = await listCollectionDocNames("scenarios/fiat-trap-4y/events", token);
  const existingBriefings = await listCollectionDocNames(
    "scenarios/fiat-trap-4y/briefings",
    token,
  );

  console.log(
    `Deleting ${existingEvents.length} existing events and ${existingBriefings.length} existing briefings in scenarios/fiat-trap-4y...`,
  );

  const deleteWrites = [...existingEvents, ...existingBriefings].map((name) => ({
    delete: name,
  }));
  await commitWrites(deleteWrites, token);

  const upsertWrites = [
    ...events.map((ev) => ({
      update: {
        name: `${DB_PATH}/scenarios/fiat-trap-4y/events/${ev.id}`,
        fields: encodeFields(ev),
      },
    })),
    ...briefings.map((doc) => ({
      update: {
        name: `${DB_PATH}/scenarios/fiat-trap-4y/briefings/${doc.id}`,
        fields: encodeFields(doc),
      },
    })),
  ];

  console.log(`Writing ${events.length} events and ${briefings.length} briefings...`);
  await commitWrites(upsertWrites, token);

  const checks = [
    ["scenarios/fiat-trap-4y/events", 44],
    ["scenarios/fiat-trap-4y/briefings", 66],
    ["content_concepts", 5],
    ["scenarios/mvp-first-cut-8y/events", 42],
    ["scenarios/mvp-first-cut-8y/briefings", 66],
  ];

  for (const [path, expected] of checks) {
    const names = await listCollectionDocNames(path, token);
    console.log(`${path}: ${names.length} (expected ${expected})`);
    if (names.length !== expected) {
      throw new Error(`Count mismatch for ${path}: got ${names.length}, expected ${expected}`);
    }
  }

  console.log("Seeding and verification complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
