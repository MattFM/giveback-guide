#!/usr/bin/env node
/**
 * Stage 3, step 2 — verify the canonical dataset.
 *
 * Exits non-zero on any hard failure, so this can gate the import. Every check
 * compares the canonical output back to the raw cache rather than trusting the
 * builder's own bookkeeping.
 *
 * Usage: node scripts/migration/verify-canonical.mjs
 */

import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const rawDir = path.join(root, ".cache", "notion", "raw");
const canonicalDir = path.join(root, ".cache", "canonical");

const readRaw = (name) => JSON.parse(readFileSync(path.join(rawDir, `${name}.json`), "utf8"));
const readCanonical = (name) => JSON.parse(readFileSync(path.join(canonicalDir, `${name}.json`), "utf8"));

const failures = [];
const warnings = [];
const fail = (message) => failures.push(message);
const warn = (message) => warnings.push(message);

const COLLECTIONS = [
  { key: "projects", expected: 1089, title: "Projects" },
  { key: "stays", expected: 104, title: "Stays" },
  { key: "trips", expected: 21, title: "Trips" },
];

const plain = (rich) => (rich ?? []).map((part) => part.plain_text ?? "").join("").trim();
const multi = (prop) => (prop?.multi_select ?? []).map((option) => option.name.trim()).filter(Boolean);

for (const collection of COLLECTIONS) {
  const raw = readRaw(collection.key);
  const canonical = readCanonical(collection.key);

  // ---- 1. no rows lost, none invented -------------------------------------
  if (raw.length !== collection.expected) {
    fail(`${collection.key}: raw has ${raw.length} rows, expected ${collection.expected}`);
  }
  if (canonical.length !== raw.length) {
    fail(`${collection.key}: canonical has ${canonical.length} rows, raw has ${raw.length}`);
  }
  const rawIds = new Set(raw.map((row) => row.notionId));
  const canonicalIds = new Set(canonical.map((row) => row.notionId));
  for (const id of rawIds) if (!canonicalIds.has(id)) fail(`${collection.key}: row missing from canonical: ${id}`);
  for (const id of canonicalIds) if (!rawIds.has(id)) fail(`${collection.key}: row invented by canonical: ${id}`);

  // ---- 2. slugs and references unique --------------------------------------
  const slugCount = new Map();
  for (const record of canonical) {
    if (!record.slug) continue;
    slugCount.set(record.slug, (slugCount.get(record.slug) ?? 0) + 1);
  }
  for (const [slug, count] of slugCount) {
    if (count > 1) fail(`${collection.key}: duplicate slug "${slug}" ×${count}`);
  }
  const malformed = canonical.filter((record) => record.slug && !/^[a-z0-9-]+$/.test(record.slug));
  if (malformed.length) fail(`${collection.key}: ${malformed.length} malformed slugs, e.g. ${malformed[0].slug}`);
  const missingSlug = canonical.filter((record) => !record.slug);
  const publishedWithoutSlug = missingSlug.filter((record) => record.status === "Published");
  if (publishedWithoutSlug.length) {
    fail(`${collection.key}: ${publishedWithoutSlug.length} published without a slug`);
  }
  if (missingSlug.length) {
    console.log(`${collection.key}: ${missingSlug.length} rows deliberately without a slug (no title)`);
  }
  if (canonical.some((record) => !record.reference)) fail(`${collection.key}: rows without a reference`);

  // ---- 3. a published slug never moved ------------------------------------
  for (const record of canonical) {
    if (record.status !== "Published") continue;
    const supplied = (record.slugSource ?? "").trim();
    if (supplied && record.slug !== supplied) {
      fail(`${collection.key}: published slug changed "${supplied}" → "${record.slug}" (${record.title})`);
    }
  }

  // ---- 4. every row keeps required fields --------------------------------
  for (const record of canonical) {
    if (!record.title || record.title === "(untitled)") warn(`${collection.key}: untitled row ${record.notionId}`);
    if (!record.status) warn(`${collection.key}: no status on ${record.slug}`);
    if (record.status === "Published" && !record.published_at) {
      // Not a hard failure: the live site already serves this row without a
      // date and sorts it last. Backfilling would change its position silently.
      warn(`${collection.key}: published without published_at: ${record.slug} (sorts last, as today)`);
    }
    if (record.status === "Published" && !record.body) {
      fail(`${collection.key}: published without a body: ${record.slug}`);
    }
  }

  // ---- 5. relation parity with the raw source -----------------------------
  const rawById = new Map(raw.map((row) => [row.notionId, row]));
  const typeProp = collection.key === "projects" ? "pTypes" : null;
  const impactProp = collection.key === "projects" ? "pImpacts" : collection.key === "stays" ? "sImpacts" : null;

  for (const record of canonical) {
    const row = rawById.get(record.notionId);
    if (!row) continue;

    if (typeProp) {
      const source = row.properties[typeProp]?.relation?.length ?? 0;
      if ((record.types ?? []).length !== source) {
        warn(`${collection.key}: ${record.slug} has ${record.types.length}/${source} types (unmatched target?)`);
      }
    }
    if (impactProp) {
      const source = row.properties[impactProp]?.relation?.length ?? 0;
      if ((record.impact_areas ?? []).length !== source) {
        warn(`${collection.key}: ${record.slug} has ${record.impact_areas.length}/${source} impact areas`);
      }
    }
  }

  // ---- 6. location coverage ----------------------------------------------
  // A row that names only non-places (Worldwide, Remote) is legitimately
  // untagged; anything else should resolve.
  const NON_PLACE = /^(worldwide|remote|nationwide|dutch caribbean)$/i;
  const countryProp = collection.key === "projects" ? "pCountry" : collection.key === "stays" ? "sCountry" : "tCountries";
  let untagged = 0;
  for (const record of canonical) {
    const row = rawById.get(record.notionId);
    const rawPlaces = [
      ...multi(row?.properties?.[countryProp]),
      ...(collection.key === "projects" ? multi(row?.properties?.pRegion) : []),
      ...(collection.key === "projects" ? multi(row?.properties?.pCity) : []),
      ...(collection.key === "stays" ? [] : multi(row?.properties?.pLocale)),
      ...(collection.key === "stays" ? multi(row?.properties?.sLocale) : []),
    ].filter((value) => !NON_PLACE.test(value));

    if (rawPlaces.length > 0 && record.locations.length === 0) {
      untagged += 1;
      fail(`${collection.key}: names ${rawPlaces.slice(0, 3).join(", ")} but has no location: ${record.slug}`);
    }
  }
  if (untagged === 0) console.log(`${collection.key}: every place value resolved to a location`);

  // ---- 7. body hygiene ----------------------------------------------------
  const dirty = canonical.filter(
    (record) =>
      /notion-/.test(record.body) ||
      /<b[\s>]/.test(record.body) ||
      /notion\.so/.test(record.body) ||
      /\[object Object\]/.test(record.body),
  );
  if (dirty.length) {
    for (const record of dirty.slice(0, 10)) {
      fail(`${collection.key}: body still contains Notion leftovers: ${record.slug}`);
    }
  }
}

// ---- 8. taxonomy integrity -------------------------------------------------
const projectTypes = readCanonical("project_types");
const stayTypes = readCanonical("stay_types");
const impactAreas = readCanonical("impact_areas");

const slugsOf = (rows) => new Set(rows.map((row) => row.slug));
const typeSlugs = slugsOf(projectTypes);
const stayTypeSlugs = slugsOf(stayTypes);
const impactSlugs = slugsOf(impactAreas);

if (projectTypes.length !== 12) fail(`project types: ${projectTypes.length}, expected 12`);
if (impactAreas.length !== 19) fail(`impact areas: ${impactAreas.length}, expected 19`);
if (stayTypes.length === 0) fail("stay types: none derived");

for (const record of readCanonical("projects")) {
  for (const slug of record.types) if (!typeSlugs.has(slug)) fail(`project type not in taxonomy: ${slug}`);
  for (const slug of record.impact_areas) if (!impactSlugs.has(slug)) fail(`impact area not in taxonomy: ${slug}`);
}
for (const record of readCanonical("stays")) {
  for (const slug of record.types) if (!stayTypeSlugs.has(slug)) fail(`stay type not in taxonomy: ${slug}`);
  for (const slug of record.impact_areas) if (!impactSlugs.has(slug)) fail(`impact area not in taxonomy: ${slug}`);
}

// ---- 9. report -------------------------------------------------------------
const totals = {
  projects: readCanonical("projects").length,
  stays: readCanonical("stays").length,
  trips: readCanonical("trips").length,
};
console.log(`rows: ${JSON.stringify(totals)}`);
console.log(`taxonomies: ${projectTypes.length} / ${stayTypes.length} / ${impactAreas.length}`);

if (warnings.length) {
  console.log(`\nwarnings (${warnings.length}):`);
  for (const message of warnings.slice(0, 25)) console.log(`  ! ${message}`);
}

if (failures.length) {
  console.log(`\nFAILURES (${failures.length}):`);
  for (const message of failures.slice(0, 40)) console.log(`  ✗ ${message}`);
  process.exit(1);
}

console.log("\nAll invariants hold.");
