#!/usr/bin/env node
/**
 * Stage 2, step 3 — verify the locations seed.
 *
 * Enforces the invariants the plan relies on, so a hand edit to the seed cannot
 * quietly break them. Exits non-zero on a hard failure, which makes it usable as
 * a gate before Stage 4 imports anything.
 *
 * Usage: node scripts/migration/verify-locations.mjs
 */

import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const seed = JSON.parse(readFileSync(path.join(root, "data", "locations.seed.json"), "utf8"));
const mapping = JSON.parse(readFileSync(path.join(root, "data", "locations.mapping.json"), "utf8"));

const failures = [];
const warnings = [];
const fail = (message) => failures.push(message);
const warn = (message) => warnings.push(message);

const byPath = new Map(seed.locations.map((row) => [row.path, row]));
const knownCodes = new Set(seed.locations.filter((row) => row.type === "country").map((row) => row.countryCode));

// ---- 1. ISO invariant ------------------------------------------------------

for (const row of seed.locations) {
  if (row.type === "country") {
    if (!/^[A-Z]{2}$/.test(row.countryCode ?? "")) fail(`country without an alpha-2 code: ${row.path}`);
    if (row.parent) fail(`country with a parent: ${row.path}`);
  } else if (row.countryCode && !/^[A-Z]{2}$/.test(row.countryCode)) {
    fail(`non-country with a malformed code: ${row.path} (${row.countryCode})`);
  }
}

// Kosovo is the documented exception and must stay documented.
const kosovo = seed.locations.find((row) => row.countryCode === "XK");
if (!kosovo) warn("Kosovo (XK) is not in the seed");

// ---- 2. Parent integrity and code inheritance ------------------------------

for (const row of seed.locations) {
  if (!row.parent) continue;
  const parent = byPath.get(row.parent);
  if (!parent) {
    fail(`orphan: ${row.path} → missing parent ${row.parent}`);
    continue;
  }
  if (parent.countryCode !== row.countryCode) {
    fail(`code mismatch: ${row.path} (${row.countryCode}) under ${parent.path} (${parent.countryCode})`);
  }
  if (parent.type === "city") fail(`city cannot contain another place: ${row.path} under ${parent.path}`);
}

// ---- 3. Duplicates ---------------------------------------------------------

const byParentName = new Map();
for (const row of seed.locations) {
  const key = `${row.parent ?? "root"}|${row.name.toLowerCase()}`;
  if (byParentName.has(key)) fail(`duplicate sibling: ${byParentName.get(key)} and ${row.path}`);
  else byParentName.set(key, row.path);
}

// ---- 4. Every mapping target exists ---------------------------------------

let mapped = 0;
let excluded = 0;
let unresolved = 0;
for (const [id, result] of Object.entries(mapping.mapping)) {
  if (result.kind === "resolved") {
    mapped += 1;
    if (!byPath.has(result.path)) fail(`mapping points at a missing row: ${id} → ${result.path}`);
  } else if (result.kind === "non-place") excluded += 1;
  else unresolved += 1;
}

// ---- 5. Nations are only under GB -----------------------------------------

for (const row of seed.locations.filter((r) => r.type === "nation")) {
  if (row.parent !== "united-kingdom") fail(`nation outside the UK: ${row.path}`);
}

// ---- 6. Nothing implausibly deep -------------------------------------------

const maxDepth = 5;
for (const row of seed.locations) {
  const depth = row.path.split("/").length;
  if (depth > maxDepth) warn(`depth ${depth}: ${row.path}`);
}

// ---- Report ---------------------------------------------------------------

const byType = seed.locations.reduce((acc, row) => ({ ...acc, [row.type]: (acc[row.type] ?? 0) + 1 }), {});
const depths = seed.locations.reduce((acc, row) => {
  const depth = row.path.split("/").length;
  acc[depth] = (acc[depth] ?? 0) + 1;
  return acc;
}, {});

console.log(`locations: ${seed.locations.length}`, byType);
console.log(`depth distribution:`, depths);
console.log(`values: ${mapped} mapped · ${excluded} excluded · ${unresolved} unresolved`);
console.log(`countries: ${knownCodes.size}`);

if (warnings.length) {
  console.log(`\nwarnings (${warnings.length}):`);
  for (const message of warnings.slice(0, 20)) console.log(`  ! ${message}`);
}

if (failures.length) {
  console.log(`\nFAILURES (${failures.length}):`);
  for (const message of failures.slice(0, 40)) console.log(`  ✗ ${message}`);
  process.exit(1);
}

console.log("\nAll invariants hold.");
