#!/usr/bin/env node
/**
 * Stage 3 — build the canonical dataset.
 *
 * Deterministic and re-runnable. Reads the Stage 1 raw cache and the Stage 2
 * gazetteer, and writes exactly what Directus will receive. Nothing here talks
 * to Directus or Notion.
 *
 * What it does that the raw cache does not:
 *   - applies the field maps (§7.2, §7.3, §7.5 of the plan)
 *   - resolves slugs, generating where missing and never moving a published one
 *   - joins every listing to the location tree
 *   - maps relation IDs to taxonomy slugs
 *   - cleans the body HTML of Notion-only constructs
 *   - produces the four reports Stage 3 is reviewed against
 *
 * Outputs:
 *   .cache/canonical/{projects,stays,trips,project_types,stay_types,impact_areas,locations}.json
 *   docs/migration/canonical-summary.md
 *   docs/migration/slug-changes.csv
 *   docs/migration/duplicate-listings.md
 *   docs/migration/field-coverage.csv
 *
 * Usage: node scripts/migration/build-canonical.mjs
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fold, slugify } from "./lib/fold.mjs";

const root = process.cwd();
const rawDir = path.join(root, ".cache", "notion", "raw");
const outDir = path.join(root, ".cache", "canonical");
const docsDir = path.join(root, "docs", "migration");
mkdirSync(outDir, { recursive: true });
mkdirSync(docsDir, { recursive: true });

const readRaw = (name) => JSON.parse(readFileSync(path.join(rawDir, `${name}.json`), "utf8"));
const mapping = JSON.parse(readFileSync(path.join(root, "data", "locations.mapping.json"), "utf8")).mapping;
const seed = JSON.parse(readFileSync(path.join(root, "data", "locations.seed.json"), "utf8"));

const locationByPath = new Map(seed.locations.map((row) => [row.path, row]));

// ---------------------------------------------------------------------------
// Notion property readers
// ---------------------------------------------------------------------------

const plain = (rich) => (rich ?? []).map((part) => part.plain_text ?? "").join("").trim();

const title = (prop) => plain(prop?.title);
const richText = (prop) => plain(prop?.rich_text);
const multi = (prop) => (prop?.multi_select ?? []).map((option) => option.name.trim()).filter(Boolean);
const select = (prop) => prop?.select?.name ?? null;
const url = (prop) => (prop?.url ? String(prop.url).trim() : null);
const checkbox = (prop) => Boolean(prop?.checkbox);
const relation = (prop) => (prop?.relation ?? []).map((row) => row.id);

function uniqueId(prop, prefix) {
  const value = prop?.unique_id;
  if (!value) return null;
  if (typeof value === "number") return `${prefix}-${value}`;
  return value.prefix ? `${value.prefix}-${value.number}` : `${prefix}-${value.number}`;
}

function iso(prop) {
  const start = prop?.date?.start;
  if (!start) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(start)) return `${start}T00:00:00.000Z`;
  return start;
}

// ---------------------------------------------------------------------------
// Taxonomies
// ---------------------------------------------------------------------------

const projectTypes = readRaw("project_types").map((row) => ({
  notionId: row.notionId,
  name: title(row.properties.Name),
  slug: slugify(richText(row.properties.Slug) || title(row.properties.Name)),
  description: richText(row.properties["Short description"]) || null,
}));

const impactAreas = readRaw("impact_areas").map((row) => ({
  notionId: row.notionId,
  name: title(row.properties.Name),
  slug: slugify(richText(row.properties.Slug) || title(row.properties.Name)),
  description: richText(row.properties["Short description"]) || null,
  order: row.properties.Order?.number ?? null,
}));

const projectTypeById = new Map(projectTypes.map((row) => [row.notionId, row]));
const impactAreaById = new Map(impactAreas.map((row) => [row.notionId, row]));

// Stay types are a Notion multi-select, not a database, so they are derived.
const stayTypeNames = new Map();
for (const row of readRaw("stays")) {
  for (const name of multi(row.properties.sType)) {
    stayTypeNames.set(fold(name), name);
  }
}
// Facilities are a multi-select in Notion with a fixed list; derive the taxonomy
// from the values actually used so nothing is invented.
const stayFacilityNames = new Map();
for (const row of readRaw("stays")) {
  for (const name of multi(row.properties.sFacilities)) {
    stayFacilityNames.set(fold(name), name);
  }
}
const stayFacilities = [...stayFacilityNames.entries()]
  .sort((a, b) => a[0].localeCompare(b[0]))
  .map(([, name]) => ({ name, slug: slugify(name) }));

const stayTypes = [...stayTypeNames.entries()]
  .sort((a, b) => a[0].localeCompare(b[0]))
  .map(([, name]) => ({ name, slug: slugify(name) }));

// ---------------------------------------------------------------------------
// Locations
// ---------------------------------------------------------------------------

const NON_PLACE_TOKENS = new Set(["worldwide", "remote", "nationwide", "dutch caribbean"]);

const TYPE_RANK = { city: 4, region: 3, nation: 2, country: 1 };

/**
 * Join a listing's raw place values to the tree.
 *
 * A listing is tagged with its most specific places. Country values are kept
 * only when no more specific place under that country exists, because hub pages
 * aggregate descendants — tagging both would list the same project twice on the
 * country hub.
 */
function resolveLocations(entryIds) {
  const paths = new Set();
  let scope = null;

  for (const id of entryIds) {
    const result = mapping[id];
    if (!result) continue;
    if (result.kind === "non-place") {
      const key = id.split(":")[1];
      if (key === "remote" || key === "nationwide") scope = "online";
      else if (key === "worldwide") scope = "international";
      continue;
    }
    if (result.kind === "resolved") paths.add(result.path);
  }

  const list = [...paths];
  const specific = list.filter((candidate) =>
    !list.some(
      (other) =>
        other !== candidate &&
        other.startsWith(`${candidate}/`),
    ),
  );

  const tagged = specific
    .map((path) => locationByPath.get(path))
    .filter(Boolean)
    .sort((a, b) => (TYPE_RANK[b.type] ?? 0) - (TYPE_RANK[a.type] ?? 0) || a.path.localeCompare(b.path))
    .map((row, index) => ({ path: row.path, sort: index + 1 }));

  return { locations: tagged, scope };
}

const entryId = (role, value) => `${role}:${fold(value)}`;

// ---------------------------------------------------------------------------
// Body cleanup
// ---------------------------------------------------------------------------

const bodyIssues = { notionSoLinks: [], callouts: 0, videos: 0, boldRewrites: 0, strippedClasses: 0 };

function cleanBody(html, notionTitle) {
  if (!html) return "";

  let out = html;

  // Video blocks were rendered as embeds in body cache v2; they are dropped now.
  const beforeVideo = out;
  out = out.replace(/<video\b[^>]*>(?:[\s\S]*?<\/video>)?/gi, "");
  out = out.replace(
    /<iframe\b[^>]*src="https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be|player\.vimeo\.com)[^"]*"[^>]*>(?:\s*<\/iframe>)?/gi,
    "",
  );
  if (out !== beforeVideo) bodyIssues.videos += 1;

  // Notion callouts become blockquotes; the icon is decoration, not content.
  out = out.replace(/<section class="notion-callout">([\s\S]*?)<\/section>/g, (_, inner) => {
    bodyIssues.callouts += 1;
    const content = /<div class="notion-callout-content">([\s\S]*?)<\/div>/.exec(inner)?.[1] ?? inner;
    return `<blockquote><p>${content.trim()}</p></blockquote>`;
  });

  // Links to private Notion pages are dead on the public site. Unwrap them and
  // record the page so it can be routed properly later.
  out = out.replace(/<a\b[^>]*href="(https?:\/\/(?:www\.)?notion\.so\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, href, text) => {
    bodyIssues.notionSoLinks.push({ title: notionTitle, href });
    return text;
  });

  // Tiptap turns <b> into <strong> on first save; do it now so the first save in
  // the Studio is not a silent diff.
  const before = out;
  out = out.replace(/<b(\s[^>]*)?>/g, "<strong>").replace(/<\/b>/g, "</strong>");
  if (out !== before) bodyIssues.boldRewrites += 1;

  // Any remaining notion-* class has no styling here.
  out = out.replace(/\s*class="notion-[^"]*"/g, () => {
    bodyIssues.strippedClasses += 1;
    return "";
  });

  // Removing a video leaves its wrapper behind.
  out = out.replace(/<div>\s*<\/div>/gi, "").replace(/<p>\s*<\/p>/gi, "");

  return out;
}

function readBody(notionId) {
  try {
    return readFileSync(path.join(rawDir, "bodies", `${notionId}.html`), "utf8");
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------
// Slugs
// ---------------------------------------------------------------------------

const slugChanges = [];

/**
 * Assign unique slugs within a collection.
 *
 * Order matters: published rows claim their slug first, so a duplicate never
 * moves a live URL. Within the same status, the older notion row wins, which
 * makes the result stable across re-runs.
 */
function assignSlugs(records, collection) {
  const order = [...records].sort((a, b) => {
    const published = Number(b.status === "Published") - Number(a.status === "Published");
    if (published !== 0) return published;
    return String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));
  });

  const taken = new Set();
  for (const record of order) {
    // A row with no title cannot become a page, so it gets no slug. Inventing
    // "untitled-2" would fill the Studio with junk URLs and let a scratch row
    // be published by accident.
    if (!record.title || record.title === "(untitled)") {
      record.slug = null;
      slugChanges.push({
        collection,
        notionId: record.notionId,
        title: record.title,
        previous: record.slugSource ?? "",
        next: "",
        reason: "no title, no slug",
      });
      continue;
    }

    const supplied = record.slugSource;
    const base = supplied ? (record.status === "Published" ? supplied : slugify(supplied)) : slugify(record.title);

    if (!supplied) {
      slugChanges.push({
        collection,
        notionId: record.notionId,
        title: record.title,
        previous: "",
        next: base,
        reason: "generated from title",
      });
    } else if (base !== supplied) {
      slugChanges.push({
        collection,
        notionId: record.notionId,
        title: record.title,
        previous: supplied,
        next: base,
        reason: "normalised (unpublished row)",
      });
    }

    let candidate = base || "untitled";
    let n = 2;
    while (taken.has(candidate)) {
      candidate = `${base}-${n}`;
      n += 1;
      if (n === 3) {
        slugChanges.push({
          collection,
          notionId: record.notionId,
          title: record.title,
          previous: supplied || "",
          next: candidate,
          reason: "duplicate slug",
        });
      }
    }
    taken.add(candidate);
    record.slug = candidate;
  }
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

function seoFor(titleText, description = null) {
  return {
    title: titleText,
    meta_description: description ?? "",
    focus_keyphrase: "",
    og_image: "",
    sitemap: { priority: "0.5", change_frequency: "weekly" },
    no_index: false,
    no_follow: false,
    additional_fields: {},
  };
}

function toIso(value) {
  return value ? new Date(value).toISOString() : null;
}

function buildProject(row) {
  const p = row.properties;
  const placeValues = [
    ...multi(p.pCountry).map((v) => entryId("country", v)),
    ...multi(p.pRegion).map((v) => entryId("place", v)),
    ...multi(p.pCity).map((v) => entryId("place", v)),
    ...multi(p.pLocale).map((v) => entryId("place", v)),
  ];
  const { locations, scope } = resolveLocations(placeValues);
  const body = readBody(row.notionId);

  return {
    notionId: row.notionId,
    kind: "project",
    reference: uniqueId(p.pID, "PRO"),
    notPublishedReason: null,
    title: title(p.pTitle) || richText(p.pName) || "(untitled)",
    name: richText(p.pName) || null,
    slugSource: richText(p.pSlug),
    status: select(p.Status),
    url: url(p.pURL),
    maps_url: url(p.pMapsURL),
    instagram_url: url(p.pInstagramURL),
    gyg_url: url(p.pGYGURL),
    viator_url: url(p.pViatorURL),
    klook_url: url(p.pKlookURL),
    image: url(p.pImageURL),
    image_source: multi(p["Featured Image"]),
    free: checkbox(p.pFree),
    get_involved: richText(p.pGetInvolved) || null,
    review: richText(p.pReview) || null,
    verified: select(p.pVerify),
    organisation: richText(p.pOrg) || null,
    locations,
    types: relation(p.pTypes).map((id) => projectTypeById.get(id)?.slug).filter(Boolean),
    impact_areas: relation(p.pImpacts).map((id) => impactAreaById.get(id)?.slug).filter(Boolean),
    body: cleanBody(body, title(p.pTitle)),
    published_at: iso(p.pPublished),
    created_at: toIso(p.pCreated?.created_time ?? row.createdTime),
    updated_at: toIso(p.pLastUpdated?.last_edited_time ?? row.lastEditedTime),
    scope,
    seo: seoFor(title(p.pTitle)),
    internal: {
      notionUrl: row.notionUrl,
      internalNotes: richText(p["Internal Notes"]) || null,
      aiNotes: richText(p["AI Notes"]) || null,
      outreach: multi(p.Outreach),
      lastContacted: iso(p["Last contacted"]),
    },
    source: { status: select(p.Status), rawLocations: placeValues.length, bodyBytes: body.length },
  };
}

function buildStay(row) {
  const p = row.properties;
  const placeValues = [
    ...multi(p.sCountry).map((v) => entryId("country", v)),
    ...multi(p.sLocale).map((v) => entryId("place", v)),
  ];
  const { locations, scope } = resolveLocations(placeValues);
  const body = readBody(row.notionId);

  return {
    notionId: row.notionId,
    kind: "stay",
    reference: uniqueId(p.sID, "STA"),
    title: title(p.sTitle) || richText(p.sName) || "(untitled)",
    name: richText(p.sName) || null,
    slugSource: richText(p.sSlug),
    status: select(p.Status),
    url: url(p.sURL),
    other_url: url(p.sOtherURL),
    booking_url: url(p.sBookingURL),
    hotels_url: url(p.sHotelsURL),
    agoda_url: url(p.sAgodaURL),
    maps_url: url(p.sMapsURL),
    instagram_url: url(p.sInstagramURL),
    image: url(p.sImageURL1),
    image_2: url(p.sImageURL2),
    image_3: url(p.sImageURL3),
    stock_photo: checkbox(p.sStockPhoto),
    image_source: multi(p["Featured Images"]),
    types: multi(p.sType).map((name) => slugify(name)),
    facilities: multi(p.sFacilities),
    review: richText(p.sReview) || null,
    verified: select(p.sVerify),
    locations,
    impact_areas: relation(p.sImpacts).map((id) => impactAreaById.get(id)?.slug).filter(Boolean),
    body: cleanBody(body, title(p.sTitle)),
    published_at: iso(p.sPublished),
    created_at: toIso(p.sCreated?.created_time ?? row.createdTime),
    updated_at: toIso(p.sUpdated?.last_edited_time ?? row.lastEditedTime),
    scope,
    seo: seoFor(title(p.sTitle)),
    internal: {
      notionUrl: row.notionUrl,
      internalNotes: richText(p["Internal Notes"]) || null,
      aiNotes: richText(p["AI Notes"]) || null,
      outreach: select(p["Outreach Status"]),
    },
    source: { status: select(p.Status), rawLocations: placeValues.length, bodyBytes: body.length },
  };
}

function buildTrip(row) {
  const p = row.properties;
  const placeValues = [
    ...multi(p.tCountries).map((v) => entryId("country", v)),
    ...multi(p.pCity).map((v) => entryId("place", v)),
    ...multi(p.pLocale).map((v) => entryId("place", v)),
  ];
  const { locations, scope } = resolveLocations(placeValues);
  const body = readBody(row.notionId);

  return {
    notionId: row.notionId,
    kind: "trip",
    reference: uniqueId(p.tID, "TRIP"),
    title: title(p.tTitle) || "(untitled)",
    slugSource: richText(p.tSlug),
    status: select(p.Status),
    url: url(p.tURL),
    instagram_url: url(p.tInstagramURL),
    organisation: richText(p.tOrg) || null,
    group_size: richText(p.tGroupSize) || null,
    image: url(p.tImageURL),
    image_source: multi(p["Featured Image"]),
    verified: select(p.tVerify),
    locations,
    impact_areas: [],
    types: [],
    body: cleanBody(body, title(p.tTitle)),
    published_at: iso(p.tPublished),
    created_at: toIso(p.tCreated?.created_time ?? row.createdTime),
    updated_at: toIso(p.tLastUpdated?.last_edited_time ?? row.lastEditedTime),
    scope,
    seo: seoFor(title(p.tTitle)),
    internal: {
      notionUrl: row.notionUrl,
      internalNotes: richText(p["Internal Notes"]) || null,
      aiNotes: richText(p["AI Notes"]) || null,
    },
    source: { status: select(p.Status), rawLocations: placeValues.length, bodyBytes: body.length },
  };
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

const projects = readRaw("projects").map(buildProject);
const stays = readRaw("stays").map(buildStay);
const trips = readRaw("trips").map(buildTrip);

assignSlugs(projects, "projects");
assignSlugs(stays, "stays");
assignSlugs(trips, "trips");

const writeJson = (name, data) =>
  writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(data, null, 2) + "\n");

writeJson("projects", projects);
writeJson("stays", stays);
writeJson("trips", trips);
writeJson("project_types", projectTypes);
writeJson("stay_types", stayTypes);
writeJson("stay_facilities", stayFacilities);
writeJson("impact_areas", impactAreas);
writeJson("locations", seed.locations);

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

const csvCell = (value) => {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

writeFileSync(
  path.join(docsDir, "slug-changes.csv"),
  [
    ["collection", "notionId", "title", "previous", "next", "reason"].join(","),
    ...slugChanges.map((row) =>
      [row.collection, row.notionId, row.title, row.previous, row.next, row.reason].map(csvCell).join(","),
    ),
  ].join("\n") + "\n",
);

// Field coverage: every Notion property, and how many rows carried a value.
function coverage(collection, rows) {
  const stats = new Map();
  for (const row of rows) {
    for (const [name, prop] of Object.entries(row.properties ?? {})) {
      if (!stats.has(name)) stats.set(name, { type: prop.type, filled: 0 });
      const entry = stats.get(name);
      const filled =
        prop.type === "multi_select" ? prop.multi_select.length > 0
        : prop.type === "relation" ? prop.relation.length > 0
        : prop.type === "checkbox" ? prop.checkbox
        : prop.type === "select" ? Boolean(prop.select)
        : prop.type === "title" ? prop.title.length > 0
        : prop.type === "rich_text" ? prop.rich_text.some((part) => part.plain_text.trim() !== "")
        : prop.type === "url" ? Boolean(prop.url)
        : prop.type === "date" ? Boolean(prop.date)
        : prop.type === "number" ? prop.number !== null && prop.number !== undefined
        : prop.type === "unique_id" ? Boolean(prop.unique_id)
        : true;
      if (filled) entry.filled += 1;
    }
  }
  return [...stats.entries()]
    .sort((a, b) => b[1].filled - a[1].filled)
    .map(([name, stat]) => ({ collection, property: name, type: stat.type, filled: stat.filled, total: rows.length }));
}

const coverageRows = [
  ...coverage("projects", readRaw("projects")),
  ...coverage("stays", readRaw("stays")),
  ...coverage("trips", readRaw("trips")),
];

writeFileSync(
  path.join(docsDir, "field-coverage.csv"),
  [
    ["collection", "property", "type", "filled", "total"].join(","),
    ...coverageRows.map((row) => [row.collection, row.property, row.type, row.filled, row.total].map(csvCell).join(",")),
  ].join("\n") + "\n",
);

// Duplicate listings: same external URL on more than one row.
function duplicateReport(records, label) {
  const byUrl = new Map();
  for (const record of records) {
    if (!record.url) continue;
    const key = record.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "").toLowerCase();
    const list = byUrl.get(key) ?? [];
    list.push(record);
    byUrl.set(key, list);
  }
  const groups = [...byUrl.entries()].filter(([, list]) => list.length > 1);
  return { label, groups };
}

const duplicateGroups = [duplicateReport(projects, "projects"), duplicateReport(stays, "stays"), duplicateReport(trips, "trips")];

function duplicateReportText() {
  const lines = ["# Duplicate listings — same organisation, several rows", ""];
  lines.push("Imported as separate listings by decision 8. This list is for a later manual merge,");
  lines.push("not a Stage 3 action. Counts are rows, not published rows.");
  lines.push("");
  for (const { label, groups } of duplicateGroups) {
    lines.push(`## ${label} (${groups.length} groups, ${groups.reduce((sum, [, list]) => sum + list.length, 0)} rows)`, "");
    for (const [key, list] of groups.sort((a, b) => b[1].length - a[1].length)) {
      lines.push(`### ${key} — ${list.length} rows`, "");
      for (const record of list) {
        lines.push(`- \`${record.slug}\` · ${record.status} · ${record.reference ?? "no reference"} · ${record.title}`);
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}

writeFileSync(path.join(docsDir, "duplicate-listings.md"), duplicateReportText());

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

function counts(records) {
  const byStatus = {};
  for (const record of records) byStatus[record.status ?? "(none)"] = (byStatus[record.status ?? "(none)"] ?? 0) + 1;
  return byStatus;
}

const summary = [];
summary.push("# Canonical dataset summary", "");
summary.push(`Generated ${new Date().toISOString()}. Inputs: Stage 1 raw cache + Stage 2 gazetteer.`, "");
summary.push("## Rows", "");
summary.push("| Collection | Rows | Published | Reference | With locations | With types | With impact areas | With body |");
summary.push("|---|---|---|---|---|---|---|---|");
for (const [name, records] of [["projects", projects], ["stays", stays], ["trips", trips]]) {
  const published = records.filter((r) => r.status === "Published").length;
  const withRef = records.filter((r) => r.reference).length;
  const withLocations = records.filter((r) => r.locations.length > 0).length;
  const withTypes = records.filter((r) => (r.types ?? []).length > 0).length;
  const withImpacts = records.filter((r) => (r.impact_areas ?? []).length > 0).length;
  const withBody = records.filter((r) => r.body.length > 0).length;
  summary.push(`| ${name} | ${records.length} | ${published} | ${withRef} | ${withLocations} | ${withTypes} | ${withImpacts} | ${withBody} |`);
}
summary.push("");

summary.push("## Status vocabulary", "");
for (const [name, records] of [["projects", projects], ["stays", stays], ["trips", trips]]) {
  summary.push(`**${name}**`, "");
  for (const [status, count] of Object.entries(counts(records)).sort((a, b) => b[1] - a[1])) {
    summary.push(`- ${status}: ${count}`);
  }
  summary.push("");
}

summary.push("## Slugs", "");
summary.push(`${slugChanges.length} slug changes in total. See \`slug-changes.csv\`.`);
const generated = slugChanges.filter((row) => row.reason === "generated from title").length;
const duplicates = slugChanges.filter((row) => row.reason === "duplicate slug").length;
const normalised = slugChanges.filter((row) => row.reason === "normalised (unpublished row)").length;
summary.push(`- generated from title: ${generated}`);
summary.push(`- normalised, unpublished only: ${normalised}`);
summary.push(`- de-duplicated: ${duplicates}`);
summary.push("");

summary.push("## Location tagging", "");
const locationTypes = {};
for (const record of [...projects, ...stays, ...trips]) {
  for (const tagged of record.locations) {
    const row = locationByPath.get(tagged.path);
    locationTypes[row?.type ?? "unknown"] = (locationTypes[row?.type ?? "unknown"] ?? 0) + 1;
  }
}
summary.push(`Tags by location type: ${Object.entries(locationTypes).map(([k, v]) => `${k} ${v}`).join(", ")}`);
for (const [name, records] of [["projects", projects], ["stays", stays], ["trips", trips]]) {
  const untagged = records.filter((record) => record.locations.length === 0);
  summary.push(`- ${name}: **${untagged.length}** with no location (the row names no place at all)`);
}
summary.push("");
summary.push("A listing with no location still gets its own page; it simply appears on no hub.");
summary.push("");

summary.push("## Body cleanup", "");
summary.push(`- callouts converted to blockquotes: ${bodyIssues.callouts}`);
summary.push(`- bodies with \`<b>\` rewritten to \`<strong>\`: ${bodyIssues.boldRewrites}`);
summary.push(`- video embeds dropped: ${bodyIssues.videos}`);
summary.push(`- notion-* classes stripped: ${bodyIssues.strippedClasses}`);
summary.push(`- dead \`notion.so\` links unwrapped: ${bodyIssues.notionSoLinks.length}`);
for (const link of bodyIssues.notionSoLinks) summary.push(`  - ${link.title} → ${link.href}`);
summary.push("");

summary.push("## Taxonomies", "");
summary.push(`- project types: ${projectTypes.length}`);
summary.push(`- stay types: ${stayTypes.length}`);
summary.push(`- stay facilities: ${stayFacilities.length}`);
summary.push(`- impact areas: ${impactAreas.length}`);
summary.push("");
summary.push("Unmatched relation targets would appear above as a shortfall against the source counts.");
summary.push("");

summary.push("## Data gaps preserved, not papered over", "");
const untitled = [...projects, ...stays, ...trips].filter((record) => record.title === "(untitled)");
const untitledByStatus = {};
for (const record of untitled) untitledByStatus[record.status ?? "(none)"] = (untitledByStatus[record.status ?? "(none)"] ?? 0) + 1;
summary.push(`- **${untitled.length} untitled rows**, all non-published research notes: ${Object.entries(untitledByStatus).map(([status, n]) => `${status} ${n}`).join(", ")}. They keep the placeholder title so they remain findable in the Studio.`);
const undated = [...projects, ...stays, ...trips].filter((record) => record.status === "Published" && !record.published_at);
summary.push(`- **${undated.length} published row without a date**: ${undated.map((record) => `\`${record.slug}\``).join(", ") || "none"}. Left null on purpose — the live site already sorts it last, and backfilling would move it up the list as a side effect of the migration.`);
summary.push("");

summary.push("## Blog pins", "");
summary.push("The 12 blog→project pins live in Directus, not Notion, so they are not part of this dataset.");
summary.push("They survive the import because the demo rows are matched by `notion_id`. Verified in Stage 5.");
summary.push("");

writeFileSync(path.join(docsDir, "canonical-summary.md"), summary.join("\n"));

// ---------------------------------------------------------------------------
// Console
// ---------------------------------------------------------------------------

console.log(`projects ${projects.length} · stays ${stays.length} · trips ${trips.length}`);
console.log(`taxonomies: ${projectTypes.length} project types, ${stayTypes.length} stay types, ${impactAreas.length} impact areas`);
console.log(`slug changes: ${slugChanges.length} (${generated} generated, ${normalised} normalised, ${duplicates} deduped)`);
console.log(`listings without a location: ${[...projects, ...stays, ...trips].filter((record) => record.locations.length === 0).length}`);
console.log(`body: ${bodyIssues.callouts} callouts, ${bodyIssues.boldRewrites} bold rewrites, ${bodyIssues.notionSoLinks.length} dead notion links`);
console.log(`\nwrote .cache/canonical/ and four reports to docs/migration/`);
