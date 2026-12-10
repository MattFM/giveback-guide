#!/usr/bin/env node
/**
 * Stage 5 — publish the rows the canonical data says are Published.
 *
 * Deliberately narrow: it only changes `status`. The import already wrote every
 * other field, and re-running that to flip a status would rewrite 1,193 rows for
 * no reason.
 *
 * Usage: node --env-file=.env scripts/migration/publish-import.mjs
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { api } from "../directus/client.mjs";

const root = process.cwd();
const read = (name) => JSON.parse(readFileSync(path.join(root, ".cache", "canonical", `${name}.json`), "utf8"));

const encode = (value) => encodeURIComponent(JSON.stringify(value));

let total = 0;

for (const collection of ["projects", "stays"]) {
  const canonical = read(collection);
  const rows = (await api(`/items/${collection}?limit=-1&fields=id,notion_id,status,slug`)).data ?? [];
  const byNotion = new Map(rows.filter((row) => row.notion_id).map((row) => [row.notion_id, row]));

  const toPublish = [];
  for (const record of canonical) {
    if (record.status !== "Published") continue;
    const row = byNotion.get(record.notionId);
    if (!row) {
      console.log(`  MISSING ${collection} ${record.slug}`);
      continue;
    }
    if (row.status !== "Published") toPublish.push(row);
  }

  for (let i = 0; i < toPublish.length; i += 100) {
    await api(`/items/${collection}`, {
      method: "PATCH",
      body: toPublish.slice(i, i + 100).map((row) => ({ id: row.id, status: "Published" })),
    });
  }

  total += toPublish.length;
  console.log(`${collection}: ${toPublish.length} rows set to Published`);
}

console.log(`\n${total} rows published.`);

// Sanity: nothing else should have moved.
for (const collection of ["projects", "stays"]) {
  const published = (await api(`/items/${collection}?limit=1&meta=filter_count&filter=${encode({ status: { _eq: "Published" } })}`)).meta?.filter_count;
  const expected = read(collection).filter((row) => row.status === "Published").length;
  const state = published === expected ? "ok" : `MISMATCH (canonical ${expected})`;
  console.log(`${collection}: ${published} Published — ${state}`);
}
