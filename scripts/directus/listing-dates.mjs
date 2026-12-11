#!/usr/bin/env node
/**
 * Listing dates: the three content dates fill themselves.
 *
 * The blog got this treatment via `created-at.mjs` and the "Set first published
 * date" flow; projects, stays and trips were imported with dates written by the
 * import script, so a listing created by hand in the Studio had `created_at`
 * and `updated_at` left null and `published_at` empty.
 *
 *   - `created_at`  -> special `date-created`,  read-only in the Studio
 *   - `updated_at`  -> special `date-updated`,  moves on every save
 *   - `published_at` -> Flow "Set first published date — listings", which
 *                       stamps it when status first becomes Published.
 *
 * Neither special rewrites existing rows, so no backfill is needed. Beware a
 * future bulk import: `date-created` overwrites any supplied `created_at`, so
 * the special must be removed before re-importing Notion dates. This is the
 * same trap documented in `created-at.mjs`.
 *
 * The Flow filters the whole collection rather than the triggering item, like
 * the blog's, so it also repairs published rows that were saved without a date.
 * At the time of writing that was one project and nothing else.
 *
 * Status values here are capitalised ("Published"), unlike the blog's.
 *
 * Idempotent. Usage: node --env-file=.env scripts/directus/listing-dates.mjs
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { api } from "./client.mjs";

const log = (message) => console.log(message);

const COLLECTIONS = ["projects", "stays", "trips"];
const STATUS_PUBLISHED = "Published";
const FLOW_NAME = "Set first published date — listings";

// ---------------------------------------------------------------------------
// Snapshot of the field definitions being changed
// ---------------------------------------------------------------------------

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const snapshotDir = path.join(process.cwd(), ".cache", "directus");
await mkdir(snapshotDir, { recursive: true });

const fieldsBefore = [];
for (const collection of COLLECTIONS) {
  const fields = (await api(`/fields/${collection}?limit=-1`)).data ?? [];
  fieldsBefore.push({ collection, fields });
}
const snapshotPath = path.join(snapshotDir, `listing-fields-before-${stamp}.json`);
await writeFile(snapshotPath, JSON.stringify(fieldsBefore, null, 2));
log(`Snapshot: ${path.relative(process.cwd(), snapshotPath)}`);

// ---------------------------------------------------------------------------
// Date specials
// ---------------------------------------------------------------------------

async function ensureField(collection, field, meta) {
  const current = (await api(`/fields/${collection}/${field}`)).data;
  const next = { ...current.meta, ...meta };
  const compared = ["special", "readonly", "note", "interface", "width"];
  const same = compared.every(
    (key) =>
      JSON.stringify(current.meta?.[key] ?? null) ===
      JSON.stringify(next[key] ?? null),
  );
  if (same) return "unchanged";

  await api(`/fields/${collection}/${field}`, {
    method: "PATCH",
    body: { meta: next },
  });
  return "updated";
}

log("Date fields");
for (const collection of COLLECTIONS) {
  const created = await ensureField(collection, "created_at", {
    special: ["date-created"],
    readonly: true,
    interface: "datetime",
    width: "half",
    note: "Set automatically when the item is created.",
  });
  log(`  ${collection}.created_at: ${created}`);

  const updated = await ensureField(collection, "updated_at", {
    // date-updated alone leaves it null until the first edit, which reads as a
    // bug on a brand-new listing. Both specials set it on create and on save.
    special: ["date-created", "date-updated"],
    interface: "datetime",
    width: "half",
    note: "Set automatically when the item is created and each time it is saved.",
  });
  log(`  ${collection}.updated_at: ${updated}`);
}

// ---------------------------------------------------------------------------
// Flow: stamp published_at on first publication
// ---------------------------------------------------------------------------

const flowBody = {
  name: FLOW_NAME,
  icon: "event_available",
  color: "#2ECC71",
  description:
    "Stamps published_at the first time a project, stay or trip becomes Published, including items created as Published.",
  status: "active",
  trigger: "event",
  accountability: "$trigger",
  options: {
    type: "action",
    scope: ["items.create", "items.update"],
    collections: COLLECTIONS,
  },
};

const existingFlow = (
  await api(
    `/flows?limit=1&fields=id&filter=${encodeURIComponent(
      JSON.stringify({ name: { _eq: FLOW_NAME } }),
    )}`,
  )
).data?.[0];

let flowId;
if (existingFlow) {
  flowId = existingFlow.id;
  await api(`/flows/${flowId}`, { method: "PATCH", body: flowBody });
  log(`Flow: ${FLOW_NAME} (updated)`);
} else {
  flowId = (await api("/flows", { method: "POST", body: flowBody })).data.id;
  log(`Flow: ${FLOW_NAME} (created)`);
}

async function ensureOperation(key, body) {
  const existing = (
    await api(
      `/operations?limit=1&fields=id&filter=${encodeURIComponent(
        JSON.stringify({ flow: { _eq: flowId }, key: { _eq: key } }),
      )}`,
    )
  ).data?.[0];

  if (existing) {
    await api(`/operations/${existing.id}`, {
      method: "PATCH",
      body: { type: body.type, options: body.options },
    });
    return existing.id;
  }

  return (
    await api("/operations", {
      method: "POST",
      body: { ...body, flow: flowId },
    })
  ).data.id;
}

const scriptId = await ensureOperation("set-now", {
  name: "Get current time",
  key: "set-now",
  type: "exec",
  options: {
    code: "module.exports = async function(data) {\n\treturn { now: new Date().toJSON() };\n};",
  },
  position_x: 20,
  position_y: 1,
});

const updateIds = [];
for (const [index, collection] of COLLECTIONS.entries()) {
  const id = await ensureOperation(`set-${collection}`, {
    name: `Set ${collection} published_at`,
    key: `set-${collection}`,
    type: "item-update",
    options: {
      collection,
      permissions: "$full",
      emitEvents: false,
      query: {
        filter: {
          status: { _eq: STATUS_PUBLISHED },
          published_at: { _null: true },
        },
        limit: -1,
      },
      payload: { published_at: "{{set-now.now}}" },
    },
    position_x: 20,
    position_y: 1 + index,
  });
  updateIds.push(id);
}

// Chain: script -> projects -> stays -> trips
const chain = [scriptId, ...updateIds];
for (const [index, id] of chain.entries()) {
  await api(`/operations/${id}`, {
    method: "PATCH",
    body: { resolve: chain[index + 1] ?? null },
  });
}

await api(`/flows/${flowId}`, {
  method: "PATCH",
  body: { operation: scriptId },
});

log(`  operations: ${chain.length} chained from the trigger`);
log("Done.");
