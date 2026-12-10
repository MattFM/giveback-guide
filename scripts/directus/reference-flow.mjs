#!/usr/bin/env node
/**
 * Assign a reference automatically on creation.
 *
 * Attempt #2. The first attempt failed because it tried to query the database from
 * inside Run Script, which is deliberately impossible — the sandbox has no access
 * to services, filesystem or network. This version does the three things the
 * sandbox *does* allow:
 *
 *   1. Read Data   → every existing reference into the flow's data chain
 *   2. Run Script  → pure arithmetic: highest number + 1
 *   3. Update Data → write it onto the item the trigger created
 *
 * A flow per collection, because the trigger names one collection and the prefix
 * differs. Non-blocking, so the save completes first and the number lands a moment
 * later.
 *
 * Usage: node --env-file=.env scripts/directus/reference-flow.mjs
 */

import { api } from "./client.mjs";

const log = (message) => console.log(message);

const TARGETS = [
  { collection: "projects", prefix: "PRO" },
  { collection: "stays", prefix: "STA" },
  { collection: "trips", prefix: "TRIP" },
];

const SCRIPT = (prefix) => `module.exports = async function (data) {
  const rows = data.read_references ?? [];
  let max = 0;
  for (const row of rows) {
    const match = /([0-9]+)$/.exec(String(row && row.reference ? row.reference : ""));
    if (match) max = Math.max(max, Number(match[1]));
  }
  return { reference: "${prefix}-" + (max + 1), highest: max, count: rows.length };
};`;

const encode = (value) => encodeURIComponent(JSON.stringify(value));

async function findFlow(name) {
  const result = await api(`/flows?limit=1&filter=${encode({ name: { _eq: name } })}`);
  return result?.data?.[0] ?? null;
}

async function findOperation(flowId, key) {
  const result = await api(`/operations?limit=1&filter=${encode({ flow: { _eq: flowId }, key: { _eq: key } })}`);
  return result?.data?.[0] ?? null;
}

async function upsertOperation(flowId, { key, name, type, options, x, y }) {
  const existing = await findOperation(flowId, key);
  const body = { name, type, key, options, position_x: x, position_y: y };
  if (existing) {
    await api(`/operations/${existing.id}`, { method: "PATCH", body });
    return existing.id;
  }
  const created = await api("/operations", { method: "POST", body: { ...body, flow: flowId } });
  return created.data.id;
}

for (const target of TARGETS) {
  const name = `Assign reference — ${target.collection}`;
  log(name);

  const flowBody = {
    name,
    trigger: "event",
    // Action, not filter: the item must exist before the flow can write to it.
    options: { type: "action", scope: ["items.create"], collections: [target.collection] },
    status: "active",
  };

  const existing = await findFlow(name);
  let flowId = existing?.id;
  if (flowId) {
    await api(`/flows/${flowId}`, { method: "PATCH", body: flowBody });
  } else {
    flowId = (await api("/flows", { method: "POST", body: flowBody })).data.id;
  }

  // Replace any operations left from an earlier attempt. The chain is held
  // together by resolve references and by the flow's entry point, so both must
  // be cleared before anything can be deleted.
  const old = (await api(`/operations?limit=-1&filter=${encode({ flow: { _eq: flowId } })}`)).data ?? [];
  if (old.length) {
    await api(`/flows/${flowId}`, { method: "PATCH", body: { operation: null } });
    for (const operation of old) await api(`/operations/${operation.id}`, { method: "PATCH", body: { resolve: null } });
    for (const operation of old) await api(`/operations/${operation.id}`, { method: "DELETE" });
  }

  const readId = await upsertOperation(flowId, {
    key: "read_references",
    name: "Read references",
    type: "item-read",
    options: {
      collection: target.collection,
      query: { fields: ["reference"], limit: -1 },
      permissions: "$full",
      emitEvents: false,
    },
    x: 19,
    y: 1,
  });

  const scriptId = await upsertOperation(flowId, {
    key: "compute_reference",
    name: "Compute next reference",
    type: "exec",
    options: { code: SCRIPT(target.prefix) },
    x: 37,
    y: 1,
  });

  const updateId = await upsertOperation(flowId, {
    key: "set_reference",
    name: "Write reference",
    type: "item-update",
    options: {
      collection: target.collection,
      permissions: "$full",
      emitEvents: false,
      // Only touch rows that still have no reference, so a row created with one
      // (a bulk import, for example) is never overwritten by the next number.
      query: { filter: { id: { _eq: "{{$trigger.key}}" }, reference: { _null: true } } },
      payload: { reference: "{{ compute_reference.reference }}" },
    },
    x: 55,
    y: 1,
  });

  await api(`/flows/${flowId}`, { method: "PATCH", body: { operation: readId } });
  await api(`/operations/${readId}`, { method: "PATCH", body: { resolve: scriptId } });
  await api(`/operations/${scriptId}`, { method: "PATCH", body: { resolve: updateId } });
  await api(`/operations/${updateId}`, { method: "PATCH", body: { resolve: null } });
  log(`  wired: read → compute → write`);
}

// ---------------------------------------------------------------------------
// Prove it
// ---------------------------------------------------------------------------

log("test: row without a reference");

const before = (await api("/items/projects?limit=1&sort=-id&fields=id,reference")).data?.[0];
const created = await api("/items/projects", {
  method: "POST",
  body: { title: "Reference flow test", slug: `reference-flow-test-${Date.now()}`, status: "Pending" },
});
const testId = created.data.id;

// Non-blocking, so the flow runs after the response.
let reference = null;
for (let attempt = 0; attempt < 6 && !reference; attempt += 1) {
  await new Promise((resolve) => setTimeout(resolve, 1000));
  reference = (await api(`/items/projects/${testId}?fields=reference`)).data?.reference ?? null;
}

await api(`/items/projects/${testId}`, { method: "DELETE" });

if (reference) {
  log(`  working: new row got ${reference}`);
} else {
  log("  NOT assigned — check Settings → Flows → logs.");
}

log("test: row created WITH a reference");

const supplied = "PRO-9001";
const suppliedRow = await api("/items/projects", {
  method: "POST",
  body: { title: "Reference flow override test", slug: `reference-flow-override-${Date.now()}`, status: "Pending", reference: supplied },
});
await new Promise((resolve) => setTimeout(resolve, 6000));
const after = (await api(`/items/projects/${suppliedRow.data.id}?fields=reference`)).data?.reference ?? null;
await api(`/items/projects/${suppliedRow.data.id}`, { method: "DELETE" });

if (after === supplied) log(`  correct: an explicit ${supplied} was left alone`);
else log(`  PROBLEM: supplied ${supplied} was overwritten with ${after}`);
