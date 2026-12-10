#!/usr/bin/env node
/**
 * Stage 5 — import the canonical dataset into Directus.
 *
 * Phased so nothing goes live by accident:
 *
 *   default        import everything, with Published rows held at Pending
 *   --publish      flip the rows the canonical data says are Published
 *   --only=taxonomy | locations | listings   run one phase
 *
 * Matching is by `notion_id`, which makes re-runs idempotent and lets the 20 demo
 * projects and 2 demo stays be updated in place — preserving their database IDs,
 * revisions and the 12 blog pins.
 *
 * Junction writes are bulk-diffed against what is already there rather than
 * cleared and rebuilt, so a re-run is cheap.
 *
 * Usage:
 *   node --env-file=.env scripts/migration/import-canonical.mjs
 *   node --env-file=.env scripts/migration/import-canonical.mjs --publish
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { api } from "../directus/client.mjs";

const args = process.argv.slice(2);
const publish = args.includes("--publish");
const only = args.find((arg) => arg.startsWith("--only="))?.split("=")[1] ?? null;

const root = process.cwd();
const canonicalDir = path.join(root, ".cache", "canonical");
const read = (name) => JSON.parse(readFileSync(path.join(canonicalDir, `${name}.json`), "utf8"));

const projects = read("projects");
const stays = read("stays");
const trips = read("trips");
const stayTypes = read("stay_types");
const projectTypes = read("project_types");
const impactAreas = read("impact_areas");
const locations = read("locations");

const log = (message) => console.log(message);
const fail = (message) => {
  console.error(`FAILED: ${message}`);
  process.exit(1);
};

const encode = (value) => encodeURIComponent(JSON.stringify(value));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function upsertBy(collection, field, value, body) {
  const existing = await api(`/items/${collection}?limit=1&fields=id&filter=${encode({ [field]: { _eq: value } })}`);
  const id = existing?.data?.[0]?.id;
  if (id) {
    await api(`/items/${collection}/${id}`, { method: "PATCH", body });
    return id;
  }
  const created = await api(`/items/${collection}`, { method: "POST", body });
  return created.data.id;
}

/** Bulk read of a junction, keyed by `${parentId}:${childId}` → junction row id. */
async function loadJunction(junction, parentField, childField, hasSort = false) {
  const fields = ["id", parentField, childField, ...(hasSort ? ["sort"] : [])].join(",");
  const rows = [];
  let page = 1;
  while (true) {
    const result = await api(
      `/items/${junction}?limit=500&page=${page}&fields=${fields}`,
    );
    const data = result?.data ?? [];
    rows.push(...data);
    if (data.length < 500) break;
    page += 1;
  }
  const map = new Map();
  for (const row of rows) map.set(`${row[parentField]}:${row[childField]}`, row);
  return map;
}

/**
 * Reconcile a junction against a desired set, in bulk.
 * `desired` is [{ parentId, childId, sort }].
 */
async function reconcileJunction({ junction, parentField, childField, existing, desired, hasSort }) {
  const wanted = new Map(desired.map((row) => [`${row.parentId}:${row.childId}`, row]));
  const toCreate = [];
  const toUpdate = [];
  const toDelete = [];

  for (const [key, row] of wanted) {
    const current = existing.get(key);
    if (!current) {
      toCreate.push({ [parentField]: row.parentId, [childField]: row.childId, ...(hasSort ? { sort: row.sort } : {}) });
    } else if (hasSort && current.sort !== row.sort) {
      toUpdate.push({ id: current.id, sort: row.sort });
    }
  }
  for (const [key, row] of existing) {
    if (!wanted.has(key)) toDelete.push(row.id);
  }

  for (let i = 0; i < toCreate.length; i += 100) {
    await api(`/items/${junction}`, { method: "POST", body: toCreate.slice(i, i + 100) });
  }
  for (const row of toUpdate) {
    await api(`/items/${junction}/${row.id}`, { method: "PATCH", body: { sort: row.sort } });
  }
  for (let i = 0; i < toDelete.length; i += 100) {
    await api(`/items/${junction}`, { method: "DELETE", body: toDelete.slice(i, i + 100) });
  }
  return { created: toCreate.length, updated: toUpdate.length, deleted: toDelete.length };
}

// ---------------------------------------------------------------------------
// Phase 1: taxonomies
// ---------------------------------------------------------------------------

async function checkTaxonomies() {
  // Writing taxonomies is reconcile-taxonomies.mjs's job: the pilot rows use
  // design codes and one differing slug, so a naive upsert duplicates them.
  log("taxonomies (read-only check)");
  for (const [collection, expected] of [
    ["project_types", projectTypes.length],
    ["stay_types", stayTypes.length],
    ["impact_areas", impactAreas.length],
  ]) {
    const rows = (await api(`/items/${collection}?limit=-1&fields=id`)).data ?? [];
    log(`  ${collection}: ${rows.length}/${expected}` + (rows.length === expected ? "" : " — run reconcile-taxonomies.mjs"));
  }
}

// ---------------------------------------------------------------------------
// Phase 2: locations, level by level so parents exist first
// ---------------------------------------------------------------------------

async function importLocations() {
  log("locations");
  const byPath = new Map();
  const depth = (row) => row.path.split("/").length;
  const ordered = [...locations].sort((a, b) => depth(a) - depth(b) || a.path.localeCompare(b.path));

  for (const row of ordered) {
    const parentId = row.parent ? byPath.get(row.parent) : null;
    if (row.parent && !parentId) fail(`location ${row.path}: parent ${row.parent} not imported yet`);

    const id = await upsertBy("locations", "full_path", row.path, {
      name: row.name,
      slug: row.slug,
      full_path: row.path,
      type: row.type,
      parent: parentId ?? null,
      country_code: row.countryCode,
      iso_3166_2: row.iso31662 ?? null,
      aliases: row.aliases ?? [],
      latitude: row.lat,
      longitude: row.lng,
      featured: Boolean(row.featured),
      status: "published",
    });
    byPath.set(row.path, id);
  }

  log(`  ${byPath.size} locations imported`);
  return byPath;
}

// ---------------------------------------------------------------------------
// Phase 3: listings
// ---------------------------------------------------------------------------

async function importListings(locationIds) {
  log("listings");

  const typeIdBySlug = new Map(
    ((await api("/items/project_types?limit=-1&fields=id,slug")).data ?? []).map((row) => [row.slug, row.id]),
  );
  const stayTypeIdBySlug = new Map(
    ((await api("/items/stay_types?limit=-1&fields=id,slug")).data ?? []).map((row) => [row.slug, row.id]),
  );
  // Match on `slug`, never `code`: the code is the site's design key (E01, S01).
  const facilityIdByName = new Map(
    ((await api("/items/stay_facilities?limit=-1&fields=id,name")).data ?? []).map((row) => [row.name, row.id]),
  );
  const impactIdBySlug = new Map(
    ((await api("/items/impact_areas?limit=-1&fields=id,slug")).data ?? []).map((row) => [row.slug, row.id]),
  );

  // Existing junction state, read once.
  const projectLocationsExisting = await loadJunction("projects_locations", "projects_id", "locations_id", true);
  const projectTypesExisting = await loadJunction("projects_types", "projects_id", "project_types_id");
  const projectImpactsExisting = await loadJunction("projects_impact_areas", "projects_id", "impact_areas_id");
  const stayLocationsExisting = await loadJunction("stays_locations", "stays_id", "locations_id", true);
  const stayTypesExisting = await loadJunction("stays_types", "stays_id", "stay_types_id");
  const staysFacilitiesExisting = await loadJunction("stays_facilities", "stays_id", "stay_facilities_id");
  const stayImpactsExisting = await loadJunction("stays_impact_areas", "stays_id", "impact_areas_id");

  // Existing listings, keyed by notion_id and by slug, so demo rows join up.
  const existingProjects = (await api("/items/projects?limit=-1&fields=id,slug,notion_id,status")).data ?? [];
  const existingStays = (await api("/items/stays?limit=-1&fields=id,slug,notion_id,status")).data ?? [];

  const projectByNotion = new Map(existingProjects.filter((r) => r.notion_id).map((r) => [r.notion_id, r]));
  const projectBySlug = new Map(existingProjects.map((r) => [r.slug, r]));
  const stayByNotion = new Map(existingStays.filter((r) => r.notion_id).map((r) => [r.notion_id, r]));
  const stayBySlug = new Map(existingStays.map((r) => [r.slug, r]));

  const locationPathToId = locationIds;
  const missingLocations = new Set();
  const missingTypes = new Set();
  const missingImpacts = new Set();

  const desiredProjectLocations = [];
  const desiredProjectTypes = [];
  const desiredProjectImpacts = [];
  const desiredStayLocations = [];
  const desiredStayTypes = [];
  const desiredStayFacilities = [];
  const desiredStayImpacts = [];

  let created = 0;
  let updated = 0;
  let held = 0;

  async function importRow({ record, collection, existingByNotion, existingBySlug }) {
    const heldStatus = record.status === "Published" && !publish ? "Pending" : record.status;
    if (record.status === "Published" && !publish) held += 1;

    const body = {
      notion_id: record.notionId,
      reference: record.reference,
      title: record.title,
      slug: record.slug,
      status: heldStatus,
      body: record.body || null,
      published_at: record.published_at,
      created_at: record.created_at,
      updated_at: record.updated_at,
      scope: record.scope ?? null,
      verified: record.verified ?? null,
      seo: record.seo,
      internal_notes: record.internal?.internalNotes ?? null,
      ai_notes: record.internal?.aiNotes ?? null,
      outreach: record.internal?.outreach ?? null,
    };

    if (collection === "projects") {
      Object.assign(body, {
        name: record.name,
        url: record.url,
        maps_url: record.maps_url,
        instagram_url: record.instagram_url,
        gyg_url: record.gyg_url,
        viator_url: record.viator_url,
        klook_url: record.klook_url,
        image: record.image,
        image_source: record.image_source,
        free: record.free,
        get_involved: record.get_involved,
        review: record.review,
        organisation: record.organisation,
        last_contacted: record.internal?.lastContacted ?? null,
      });
    } else {
      Object.assign(body, {
        name: record.name,
        url: record.url,
        other_url: record.other_url,
        booking_url: record.booking_url,
        hotels_url: record.hotels_url,
        agoda_url: record.agoda_url,
        maps_url: record.maps_url,
        instagram_url: record.instagram_url,
        image: record.image,
        image_2: record.image_2,
        image_3: record.image_3,
        stock_photo: record.stock_photo,
        image_source: record.image_source,
        review: record.review,
      });
    }

    // Match on notion_id first; then by slug, which is how the demo rows are
    // adopted rather than duplicated.
    let existing = existingByNotion.get(record.notionId);
    if (!existing && record.slug) {
      const bySlug = existingBySlug.get(record.slug);
      if (bySlug && !bySlug.notion_id) existing = bySlug;
    }

    let id;
    if (existing) {
      // Never silently un-publish a row that is already live.
      if (existing.status === "Published" && !publish && heldStatus !== "Published") body.status = "Published";
      await api(`/items/${collection}/${existing.id}`, { method: "PATCH", body });
      id = existing.id;
      updated += 1;
    } else {
      const result = await api(`/items/${collection}`, { method: "POST", body });
      id = result.data.id;
      created += 1;
    }
    return id;
  }

  for (const [index, record] of projects.entries()) {
    const id = await importRow({
      record,
      collection: "projects",
      existingByNotion: projectByNotion,
      existingBySlug: projectBySlug,
    });

    record.locations.forEach((tagged) => {
      const locationId = locationPathToId.get(tagged.path);
      if (!locationId) missingLocations.add(tagged.path);
      else desiredProjectLocations.push({ parentId: id, childId: locationId, sort: tagged.sort });
    });

    for (const slug of record.types) {
      const typeId = typeIdBySlug.get(slug);
      if (!typeId) missingTypes.add(slug);
      else desiredProjectTypes.push({ parentId: id, childId: typeId });
    }
    for (const slug of record.impact_areas) {
      const impactId = impactIdBySlug.get(slug);
      if (!impactId) missingImpacts.add(slug);
      else desiredProjectImpacts.push({ parentId: id, childId: impactId });
    }

    if ((index + 1) % 100 === 0) log(`  projects ${index + 1}/${projects.length}`);
  }

  for (const [index, record] of stays.entries()) {
    const id = await importRow({
      record,
      collection: "stays",
      existingByNotion: stayByNotion,
      existingBySlug: stayBySlug,
    });

    record.locations.forEach((tagged) => {
      const locationId = locationPathToId.get(tagged.path);
      if (!locationId) missingLocations.add(tagged.path);
      else desiredStayLocations.push({ parentId: id, childId: locationId, sort: tagged.sort });
    });

    for (const slug of record.types) {
      const typeId = stayTypeIdBySlug.get(slug);
      if (!typeId) missingTypes.add(slug);
      else desiredStayTypes.push({ parentId: id, childId: typeId });
    }
    for (const name of record.facilities ?? []) {
      const facilityId = facilityIdByName.get(name);
      if (!facilityId) missingTypes.add(`facility:${name}`);
      else desiredStayFacilities.push({ parentId: id, childId: facilityId });
    }
    for (const slug of record.impact_areas) {
      const impactId = impactIdBySlug.get(slug);
      if (!impactId) missingImpacts.add(slug);
      else desiredStayImpacts.push({ parentId: id, childId: impactId });
    }

    if ((index + 1) % 50 === 0) log(`  stays ${index + 1}/${stays.length}`);
  }

  log(`  rows: ${created} created, ${updated} updated` + (held ? `, ${held} published rows held at Pending` : ""));

  const results = {};
  results.projectLocations = await reconcileJunction({
    junction: "projects_locations",
    parentField: "projects_id",
    childField: "locations_id",
    existing: projectLocationsExisting,
    desired: desiredProjectLocations,
    hasSort: true,
  });
  results.projectTypes = await reconcileJunction({
    junction: "projects_types",
    parentField: "projects_id",
    childField: "project_types_id",
    existing: projectTypesExisting,
    desired: desiredProjectTypes,
  });
  results.projectImpacts = await reconcileJunction({
    junction: "projects_impact_areas",
    parentField: "projects_id",
    childField: "impact_areas_id",
    existing: projectImpactsExisting,
    desired: desiredProjectImpacts,
  });
  results.stayLocations = await reconcileJunction({
    junction: "stays_locations",
    parentField: "stays_id",
    childField: "locations_id",
    existing: stayLocationsExisting,
    desired: desiredStayLocations,
    hasSort: true,
  });
  results.stayTypes = await reconcileJunction({
    junction: "stays_types",
    parentField: "stays_id",
    childField: "stay_types_id",
    existing: stayTypesExisting,
    desired: desiredStayTypes,
  });
  results.stayFacilities = await reconcileJunction({
    junction: "stays_facilities",
    parentField: "stays_id",
    childField: "stay_facilities_id",
    existing: staysFacilitiesExisting,
    desired: desiredStayFacilities,
  });
  results.stayImpacts = await reconcileJunction({
    junction: "stays_impact_areas",
    parentField: "stays_id",
    childField: "impact_areas_id",
    existing: stayImpactsExisting,
    desired: desiredStayImpacts,
  });

  for (const [name, counts] of Object.entries(results)) {
    log(`  ${name}: +${counts.created} ~${counts.updated} -${counts.deleted}`);
  }

  if (missingLocations.size) log(`  WARNING unmatched location paths: ${[...missingLocations].slice(0, 10).join(", ")}`);
  if (missingTypes.size) log(`  WARNING unmatched types: ${[...missingTypes].join(", ")}`);
  if (missingImpacts.size) log(`  WARNING unmatched impact areas: ${[...missingImpacts].join(", ")}`);
}

// ---------------------------------------------------------------------------
// Phase 3b: trips
// ---------------------------------------------------------------------------

async function importTrips(locationIds) {
  log("trips");

  const existingTrips = (await api("/items/trips?limit=-1&fields=id,slug,notion_id,status")).data ?? [];
  const byNotion = new Map(existingTrips.filter((row) => row.notion_id).map((row) => [row.notion_id, row]));
  const bySlug = new Map(existingTrips.map((row) => [row.slug, row]));

  const existingLinks = await loadJunction("trips_locations", "trips_id", "locations_id", true);
  const desired = [];
  const missing = new Set();
  let imported = 0;

  for (const record of trips) {
    const body = {
      notion_id: record.notionId,
      reference: record.reference,
      title: record.title,
      slug: record.slug,
      status: record.status ?? null,
      url: record.url,
      instagram_url: record.instagram_url,
      organisation: record.organisation,
      group_size: record.group_size,
      image: record.image,
      image_source: record.image_source ?? [],
      verified: record.verified ?? null,
      body: record.body || null,
      published_at: record.published_at,
      created_at: record.created_at,
      updated_at: record.updated_at,
      scope: record.scope ?? null,
      seo: record.seo,
      internal_notes: record.internal?.internalNotes ?? null,
      ai_notes: record.internal?.aiNotes ?? null,
    };

    let existing = byNotion.get(record.notionId);
    if (!existing && record.slug) {
      const match = bySlug.get(record.slug);
      if (match && !match.notion_id) existing = match;
    }

    let id;
    if (existing) {
      await api(`/items/trips/${existing.id}`, { method: "PATCH", body });
      id = existing.id;
    } else {
      const created = await api("/items/trips", { method: "POST", body });
      id = created.data.id;
    }

    for (const tagged of record.locations) {
      const locationId = locationIds.get(tagged.path);
      if (!locationId) missing.add(tagged.path);
      else desired.push({ parentId: id, childId: locationId, sort: tagged.sort });
    }
    imported += 1;
  }

  const counts = await reconcileJunction({
    junction: "trips_locations",
    parentField: "trips_id",
    childField: "locations_id",
    existing: existingLinks,
    desired,
    hasSort: true,
  });

  log(`  rows: ${imported}`);
  log(`  trips_locations: +${counts.created} ~${counts.updated} -${counts.deleted}`);
  if (missing.size) log(`  WARNING unmatched locations: ${[...missing].slice(0, 10).join(", ")}`);
}

// ---------------------------------------------------------------------------

const step = only ?? "all";

if (step === "taxonomy" || step === "all") await checkTaxonomies();

let locationIds = new Map();
if (step === "locations" || step === "all") {
  locationIds = await importLocations();
} else {
  // Reuse what is already there when running listings on their own.
  const rows = (await api("/items/locations?limit=-1&fields=id,full_path")).data ?? [];
  locationIds = new Map(rows.map((row) => [row.full_path, row.id]));
}

if (step === "listings" || step === "all") await importListings(locationIds);
if (step === "trips" || step === "all") await importTrips(locationIds);

log(publish ? "Import complete (Published rows set live)." : "Import complete (Published rows held at Pending).");
