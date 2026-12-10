#!/usr/bin/env node
/**
 * Assign references to any row that lacks one.
 *
 * `reference` (PRO-777 / STA-12) is the saved-list identity. Every imported row
 * has one; this covers rows created later.
 *
 * Why a script rather than a Flow: a Flow was built and tested, and this Directus
 * build does not expose `ItemsService` to Run Script, so the flow ran and silently
 * wrote nothing. A script that can be run and verified is better than a Flow that
 * appears to work.
 *
 * Run it after creating content by API or in bulk. It is safe to run at any time
 * and does nothing when every row already has a reference.
 *
 * Usage: node --env-file=.env scripts/directus/assign-references.mjs
 */

import { api } from "./client.mjs";

const COLLECTIONS = [
  { collection: "projects", prefix: "PRO" },
  { collection: "stays", prefix: "STA" },
  { collection: "trips", prefix: "TRIP" },
];

for (const { collection, prefix } of COLLECTIONS) {
  let rows;
  try {
    rows = (await api(`/items/${collection}?limit=-1&fields=id,reference&sort=id`)).data ?? [];
  } catch (error) {
    console.log(`${collection}: skipped (${error.status ?? "error"})`);
    continue;
  }

  const missing = rows.filter((row) => !row.reference);
  const used = new Set(
    rows.map((row) => Number(/([0-9]+)$/.exec(String(row.reference ?? ""))?.[1] ?? 0)).filter((n) => n > 0),
  );
  let next = used.size ? Math.max(...used) : 0;

  if (missing.length === 0) {
    console.log(`${collection}: all ${rows.length} rows have a reference (highest ${prefix}-${next})`);
    continue;
  }

  for (const row of missing) {
    next += 1;
    const reference = `${prefix}-${next}`;
    await api(`/items/${collection}/${row.id}`, { method: "PATCH", body: { reference } });
    console.log(`  ${collection} ${row.id} → ${reference}`);
  }
  console.log(`${collection}: assigned ${missing.length} reference(s)`);
}
