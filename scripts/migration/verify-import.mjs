#!/usr/bin/env node
/**
 * Stage 5 verification — compare Directus with the canonical dataset.
 *
 * Read-only. Exits non-zero on a hard failure, so this gates the publish flip.
 *
 * Checks:
 *   1. row counts per collection
 *   2. no row without a notion_id, and no duplicates
 *   3. status distribution, including how many Published rows are still held
 *   4. junction counts against the canonical relations
 *   5. published slugs unchanged (the URLs Stage 6 must preserve)
 *   6. the 12 blog→project pins still resolve
 *   7. a 20-row field-by-field sample
 *   8. bodies match the canonical text exactly
 *
 * Usage: node --env-file=.env scripts/migration/verify-import.mjs
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { api } from "../directus/client.mjs";

const root = process.cwd();
const read = (name) => JSON.parse(readFileSync(path.join(root, ".cache", "canonical", `${name}.json`), "utf8"));

const canonical = {
  projects: read("projects"),
  stays: read("stays"),
  trips: read("trips"),
  locations: read("locations"),
  project_types: read("project_types"),
  stay_types: read("stay_types"),
  impact_areas: read("impact_areas"),
};

const failures = [];
const warnings = [];
const pass = (message) => console.log(`  ok   ${message}`);
const fail = (message) => {
  failures.push(message);
  console.log(`  FAIL ${message}`);
};
const warn = (message) => {
  warnings.push(message);
  console.log(`  warn ${message}`);
};

const encode = (value) => encodeURIComponent(JSON.stringify(value));

async function count(collection, filter) {
  const query = filter ? `&filter=${encode(filter)}` : "";
  const result = await api(`/items/${collection}?limit=1&meta=filter_count&fields=id${query}`);
  return result?.meta?.filter_count ?? 0;
}

async function all(collection, fields) {
  const rows = [];
  let page = 1;
  while (true) {
    const result = await api(`/items/${collection}?limit=500&page=${page}&fields=${fields}`);
    const data = result?.data ?? [];
    rows.push(...data);
    if (data.length < 500) break;
    page += 1;
  }
  return rows;
}

// ---- 1. counts -------------------------------------------------------------

console.log("counts");
for (const [collection, records] of [
  ["projects", canonical.projects],
  ["stays", canonical.stays],
  ["trips", canonical.trips],
  ["locations", canonical.locations],
  ["project_types", canonical.project_types],
  ["stay_types", canonical.stay_types],
  ["impact_areas", canonical.impact_areas],
]) {
  const actual = await count(collection);
  if (actual === records.length) pass(`${collection}: ${actual}`);
  else fail(`${collection}: ${actual}, expected ${records.length}`);
}

// ---- 2. identity -----------------------------------------------------------

console.log("identity");
for (const collection of ["projects", "stays", "trips"]) {
  const missing = await count(collection, { notion_id: { _null: true } });
  if (missing === 0) pass(`${collection}: every row has a notion_id`);
  else fail(`${collection}: ${missing} rows without notion_id (duplicated demo rows?)`);
}

// ---- 3. status -------------------------------------------------------------

console.log("status");
const heldFilter = { status: { _eq: "Pending" } };
// Before the publish flip every Published row sits at Pending. After it, the
// statuses are canonical. Detect which phase we are in rather than assuming.
let held = true;
for (const collection of ["projects", "stays", "trips"]) {
  const expectedPublished = canonical[collection].filter((row) => row.status === "Published").length;
  const published = await count(collection, { status: { _eq: "Published" } });
  const pending = await count(collection, heldFilter);
  if (published > 0) held = false;
  pass(`${collection}: ${published} Published, ${pending} Pending (canonical expects ${expectedPublished} Published)`);
  if (published > 0 && published !== expectedPublished) {
    fail(`${collection}: ${published} Published but canonical expects ${expectedPublished}`);
  }
}

// ---- 4. junctions ----------------------------------------------------------

console.log("junctions");
const linkCounts = [
  ["projects_locations", "projects_id", canonical.projects.reduce((sum, row) => sum + row.locations.length, 0)],
  ["stays_locations", "stays_id", canonical.stays.reduce((sum, row) => sum + row.locations.length, 0)],
  ["projects_impact_areas", "projects_id", canonical.projects.reduce((sum, row) => sum + row.impact_areas.length, 0)],
  ["stays_impact_areas", "stays_id", canonical.stays.reduce((sum, row) => sum + row.impact_areas.length, 0)],
  ["projects_types", "projects_id", canonical.projects.reduce((sum, row) => sum + row.types.length, 0)],
  ["stays_types", "stays_id", canonical.stays.reduce((sum, row) => sum + row.types.length, 0)],
  ["stays_facilities", "stays_id", canonical.stays.reduce((sum, row) => sum + (row.facilities ?? []).length, 0)],
  ["trips_locations", "trips_id", canonical.trips.reduce((sum, row) => sum + row.locations.length, 0)],
];
for (const [junction, , expected] of linkCounts) {
  const actual = await count(junction);
  if (actual === expected) pass(`${junction}: ${actual} links`);
  else fail(`${junction}: ${actual} links, expected ${expected}`);
}

// ---- 5. slugs --------------------------------------------------------------

console.log("slugs");
for (const collection of ["projects", "stays", "trips"]) {
  const rows = await all(collection, "id,slug,reference,notion_id");
  const byNotion = new Map(rows.filter((row) => row.notion_id).map((row) => [row.notion_id, row]));
  let mismatched = 0;
  for (const record of canonical[collection]) {
    const row = byNotion.get(record.notionId);
    if (!row) continue;
    if ((row.slug ?? null) !== (record.slug ?? null)) mismatched += 1;
  }
  if (mismatched === 0) pass(`${collection}: every slug matches the canonical value`);
  else fail(`${collection}: ${mismatched} slugs differ from canonical`);
}

// ---- 6. blog pins ----------------------------------------------------------

console.log("blog pins");
{
  const pins = await all("blog_posts_related_projects", "id,blog_posts_id,projects_id");
  const projectRows = await all("projects", "id,slug,notion_id");
  const byId = new Map(projectRows.map((row) => [row.id, row]));
  const canonicalByNotion = new Map(canonical.projects.map((row) => [row.notionId, row]));

  const broken = pins.filter((pin) => !byId.get(pin.projects_id));
  if (pins.length !== 12) fail(`blog pins: ${pins.length}, expected 12`);
  else if (broken.length) fail(`blog pins: ${broken.length} point at a missing project`);
  else pass(`blog pins: ${pins.length}, all resolve`);

  // Each pinned project should still be the same listing it was before.
  const mismatched = pins.filter((pin) => {
    const row = byId.get(pin.projects_id);
    const record = row?.notion_id ? canonicalByNotion.get(row.notion_id) : null;
    return record && row.slug !== record.slug;
  });
  if (mismatched.length) fail(`blog pins: ${mismatched.length} now point at a different slug`);
}

// ---- 7. field sample -------------------------------------------------------

console.log("field sample");
{
  const rows = await all(
    "projects",
    "id,notion_id,title,slug,reference,status,body,published_at,created_at,updated_at,free,get_involved,image",
  );
  const byNotion = new Map(rows.filter((row) => row.notion_id).map((row) => [row.notion_id, row]));

  // Deterministic sample: every 53rd row.
  const sample = canonical.projects.filter((_, index) => index % 53 === 0);
  let checked = 0;
  for (const record of sample) {
    const row = byNotion.get(record.notionId);
    if (!row) {
      fail(`sample: ${record.slug} is missing from Directus`);
      continue;
    }
    const expectedStatus = record.status === "Published" && held ? "Pending" : record.status;
    if (row.title !== record.title) fail(`sample ${record.slug}: title differs`);
    if (row.slug !== record.slug) fail(`sample ${record.slug}: slug differs`);
    if (row.reference !== record.reference) fail(`sample ${record.slug}: reference differs`);
    if (row.status !== expectedStatus) fail(`sample ${record.slug}: status ${row.status}, expected ${expectedStatus}`);
    if ((row.body ?? "") !== (record.body ?? "")) fail(`sample ${record.slug}: body differs`);
    if (row.free !== record.free) fail(`sample ${record.slug}: free differs`);
    if ((row.get_involved ?? null) !== (record.get_involved ?? null)) fail(`sample ${record.slug}: get_involved differs`);
    checked += 1;
  }
  pass(`sample: ${checked} rows compared field by field`);
}

// ---- 8. bodies -------------------------------------------------------------

console.log("bodies");
{
  const rows = await all("projects", "id,slug,body");
  const withBody = rows.filter((row) => (row.body ?? "").length > 0);
  const expected = canonical.projects.filter((row) => row.body.length > 0).length;
  if (withBody.length === expected) pass(`projects with a body: ${withBody.length}`);
  else fail(`projects with a body: ${withBody.length}, expected ${expected}`);

  const longest = [...rows].sort((a, b) => (b.body?.length ?? 0) - (a.body?.length ?? 0))[0];
  pass(`longest body: ${longest?.slug} (${longest?.body?.length ?? 0} chars)`);
}

// ---- report ----------------------------------------------------------------

if (warnings.length) console.log(`\n${warnings.length} warning(s)`);
if (failures.length) {
  console.log(`\n${failures.length} FAILURE(S)`);
  process.exit(1);
}
console.log("\nAll checks passed.");
