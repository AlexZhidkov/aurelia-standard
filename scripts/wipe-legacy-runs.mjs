import { execSync } from "node:child_process";

const PROJECT_ID = "aurelia-standard";
const DB_PATH = `projects/${PROJECT_ID}/databases/(default)/documents`;
const BASE_URL = `https://firestore.googleapis.com/v1/${DB_PATH}`;
const QUERY_URL = `${BASE_URL}:runQuery`;
const COMMIT_URL = `${BASE_URL}:commit`;
const PAGE_SIZE = 300;
const BATCH_LIMIT = 20;
const MAX_RETRIES = 6;
const RUN_DOC_PATTERN = new RegExp(
  `^projects/${PROJECT_ID}/databases/\\(default\\)/documents/users/[^/]+/runs/[^/]+$`,
);

function getAccessToken() {
  return execSync("gcloud auth print-access-token", { encoding: "utf8" }).trim();
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function listAllUserRunNames(token) {
  const names = [];
  let lastName = null;

  while (true) {
    const structuredQuery = {
      from: [{ collectionId: "runs", allDescendants: true }],
      select: { fields: [{ fieldPath: "__name__" }] },
      orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
      limit: PAGE_SIZE,
    };
    if (lastName) {
      structuredQuery.startAt = {
        values: [{ referenceValue: lastName }],
        before: false,
      };
    }

    const res = await fetch(QUERY_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ structuredQuery }),
    });
    if (!res.ok) {
      throw new Error(`Query runs failed (${res.status}): ${await res.text()}`);
    }

    const rows = await res.json();
    const pageNames = rows
      .map((row) => row.document?.name)
      .filter((name) => typeof name === "string");

    if (pageNames.length === 0) break;

    for (const name of pageNames) {
      if (!RUN_DOC_PATTERN.test(name)) {
        throw new Error(`Refusing to target non-run document path: ${name}`);
      }
      names.push(name);
    }

    if (pageNames.length < PAGE_SIZE) break;
    lastName = pageNames[pageNames.length - 1];
  }

  return names;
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

async function commitDeletes(names, token) {
  const writes = names.map((name) => ({ delete: name }));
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
          `Delete batch ${i / BATCH_LIMIT + 1} hit ${res.status}, retrying in ${delayMs}ms...`,
        );
        await sleep(delayMs);
        attempt += 1;
        continue;
      }
      throw new Error(`Delete commit failed (${res.status}): ${body}`);
    }

    if (i + BATCH_LIMIT < writes.length) {
      await sleep(250);
    }
  }
}

async function verifyIntactCatalogs(token) {
  const checks = [
    ["scenarios/fiat-trap-4y/events", 44],
    ["scenarios/fiat-trap-4y/briefings", 66],
    ["content_concepts", 5],
    ["scenarios/mvp-first-cut-8y/events", 42],
    ["scenarios/mvp-first-cut-8y/briefings", 66],
  ];

  for (const [path, expected] of checks) {
    const names = await listCollectionDocNames(path, token);
    console.log(`[audit] ${path}: ${names.length} (expected ${expected})`);
    if (names.length !== expected) {
      throw new Error(`Catalog count mismatch for ${path}: got ${names.length}, expected ${expected}`);
    }
  }
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const token = getAccessToken();

  const runNames = await listAllUserRunNames(token);
  console.log(`[audit] Found ${runNames.length} player Game Run(s) under users/*/runs/*`);
  for (const name of runNames) {
    console.log(`[audit]  - ${name.replace(`${DB_PATH}/`, "")}`);
  }

  if (dryRun) {
    console.log("[audit] Dry run enabled; no documents deleted.");
    await verifyIntactCatalogs(token);
    return;
  }

  if (runNames.length > 0) {
    await commitDeletes(runNames, token);
    console.log(`[audit] Deleted ${runNames.length} legacy Game Run(s).`);
  }

  const remaining = await listAllUserRunNames(token);
  if (remaining.length !== 0) {
    throw new Error(`Expected 0 remaining Game Runs after wipe, found ${remaining.length}`);
  }
  console.log("[audit] Verified 0 remaining Game Runs under users/*/runs/*.");

  await verifyIntactCatalogs(token);
  console.log("[audit] Audited legacy Game Run wipe complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
