#!/usr/bin/env node
/**
 * Stage 4a — create the locations collection, its self-relation, the stay-type
 * taxonomy and the blog→locations junction.
 *
 * Idempotent: every step checks first. Writes schema only, no content.
 *
 * `full_path` is stored and unique so duplicate places cannot be created by the
 * importer, but it is **derived**: the site computes a location's URL by walking
 * `parent`, so an editor can add a place in the Studio without filling it in, and
 * moving a place updates its descendants automatically. `pnpm directus:locations`
 * can recompute the stored column afterwards to keep the Studio tidy.
 *
 * Usage: node --env-file=.env scripts/directus/locations-schema.mjs
 */

import { api, collectionExists, fieldExists } from "./client.mjs";
import {
  bool,
  float,
  integer,
  json,
  listM2M,
  listO2M,
  m2oColumn,
  pk,
  rawGroup,
  rich,
  seo,
  status,
  str,
  tags,
  text,
} from "./lib/fields.mjs";

const log = (message) => console.log(message);

const LOCATION_TYPES = [
  { text: "Country", value: "country" },
  { text: "Nation", value: "nation" },
  { text: "Region", value: "region" },
  { text: "City", value: "city" },
  { text: "Area", value: "area" },
];

const LOCATION_STATUS = [
  { text: "Draft", value: "draft" },
  { text: "Published", value: "published" },
  { text: "Archived", value: "archived" },
];

async function ensureCollection(definition) {
  const { collection, meta, fields } = definition;
  if (await collectionExists(collection)) {
    log(`  collection ${collection}: exists`);
    return;
  }
  await api("/collections", {
    method: "POST",
    body: { collection, meta, schema: {}, fields },
  });
  log(`  collection ${collection}: created`);
}

async function ensureField(collection, definition) {
  if (await fieldExists(collection, definition.field)) return false;
  await api(`/fields/${collection}`, { method: "POST", body: definition });
  log(`    field ${collection}.${definition.field}: created`);
  return true;
}

// ---------------------------------------------------------------------------
// locations
// ---------------------------------------------------------------------------

log("locations");
await ensureCollection({
  collection: "locations",
  meta: {
    icon: "public",
    display_template: "{{name}}",
    note: "Shared places. Countries follow ISO 3166-1.",
    sort_field: "name",
    archive_field: "status",
    archive_value: "archived",
    unarchive_value: "draft",
  },
  fields: [
    pk(),
    str("name", { width: "half", required: true }),
    str("slug", { width: "half", note: "Unique within the parent" }),
    {
      ...str("full_path", {
        width: "half",
        readonly: true,
        note: "Derived from the parent chain. The site computes URLs from `parent`, so this is for reference only.",
      }),
      schema: { is_unique: true, is_nullable: true },
    },
    status("status", LOCATION_STATUS),
    str("type", {
      width: "half",
      interface: "select-dropdown",
      options: { choices: LOCATION_TYPES },
      required: true,
    }),
    str("country_code", {
      width: "half",
      note: "ISO 3166-1 alpha-2. Present on every row, including children.",
    }),
    str("iso_3166_2", { width: "half", note: "Optional subdivision code, e.g. GB-SCT" }),
    tags("aliases", { note: "Every other name this place has been called" }),
    float("latitude"),
    float("longitude"),
    rich("intro", { note: "Hub page introduction. Doubles as the meta description source." }),
    str("image"),
    bool("featured", { note: "Force a hub page even below the listing threshold" }),
    str("wikidata_id", { width: "half" }),
    seo(),
  ],
});

// Self-relation for the hierarchy.
log("  hierarchy");
// The M2O dropdown needs a template or it renders 900+ unlabelled rows.
await ensureField(
  "locations",
  m2oColumn("parent", {
    note: "Leave empty for a country",
    options: { template: "{{name}}" },
  }),
);
await api("/fields/locations/parent", {
  method: "PATCH",
  body: { meta: { options: { template: "{{name}}" } } },
});
await ensureField("locations", listO2M("children", "{{name}}"));

const relations = await api("/relations?limit=-1&fields=collection,field");
const hasParentRelation = (relations.data ?? []).some(
  (relation) => relation.collection === "locations" && relation.field === "parent",
);
if (!hasParentRelation) {
  await api("/relations", {
    method: "POST",
    body: {
      collection: "locations",
      field: "parent",
      related_collection: "locations",
      meta: { one_field: "children", one_deselect_action: "nullify" },
      schema: {},
    },
  });
  log("  relation locations.parent -> locations: created");
} else {
  log("  relation locations.parent -> locations: exists");
}

// ---------------------------------------------------------------------------
// stay_types
// ---------------------------------------------------------------------------

log("stay_types");
await ensureCollection({
  collection: "stay_types",
  meta: { icon: "hotel", display_template: "{{name}}", note: "Stay types (hostel, homestay, …)" },
  fields: [pk(), str("name", { width: "half", required: true }), str("slug", { width: "half" }), text("description")],
});

// ---------------------------------------------------------------------------
// blog → locations
// ---------------------------------------------------------------------------

log("blog_posts_locations");
if (!(await collectionExists("blog_posts_locations"))) {
  await api("/collections", {
    method: "POST",
    body: {
      collection: "blog_posts_locations",
      meta: { hidden: true, icon: "import_export", note: "M2M junction" },
      schema: {},
      fields: [pk(), integer("blog_posts_id", { hidden: true }), integer("locations_id", { hidden: true })],
    },
  });
  log("  junction created");
} else {
  log("  junction exists");
}

await ensureField("blog_posts", listM2M("locations", "{{locations_id.name}}"));

const refreshedRelations = await api("/relations?limit=-1&fields=collection,field");
const hasBlogJunction = (key) => (refreshedRelations.data ?? []).some((r) => `${r.collection}.${r.field}` === key);

for (const [collection, field, related, meta] of [
  ["blog_posts_locations", "blog_posts_id", "blog_posts", { one_field: "locations", junction_field: "locations_id" }],
  ["blog_posts_locations", "locations_id", "locations", { junction_field: "blog_posts_id" }],
]) {
  if (hasBlogJunction(`${collection}.${field}`)) {
    log(`  relation ${collection}.${field}: exists`);
    continue;
  }
  await api("/relations", {
    method: "POST",
    body: {
      collection,
      field,
      related_collection: related,
      meta,
      schema: { on_delete: "CASCADE" },
    },
  });
  log(`  relation ${collection}.${field} -> ${related}: created`);
}

log("Done.");

// SEO interface for hub pages. Same shape as the other collections so the
// editor behaves predictably.
await api("/fields/locations/seo", {
  method: "PATCH",
  body: {
    meta: {
      interface: "seo-interface",
      options: {
        titleTemplate: "{{name}}",
        showFocusKeyphrase: true,
        slugField: "slug",
        contentFields: ["intro"],
        showSearchControls: true,
        showSitemap: true,
        defaultChangeFrequency: "monthly",
        defaultPriority: "0.6",
      },
    },
  },
});
log("  seo interface configured");

// The stored path is a duplicate detector, not something an editor should fill
// in: the site derives the URL from `parent`. Hide it from the Studio.
await api("/fields/locations/full_path", {
  method: "PATCH",
  body: { meta: { hidden: true, readonly: true } },
});
log("  full_path hidden in the Studio");

// ---- layout: Content / Relations / SEO -------------------------------------

// The top-level `tabs` field must use the group-tabs interface; anything else
// renders as a single collapsible block rather than a tab bar.
await ensureField("locations", {
  field: "tabs",
  type: "alias",
  meta: {
    special: ["alias", "group", "no-data"],
    interface: "group-tabs",
    sort: -100,
    hidden: false,
  },
  schema: null,
});

for (const [field, sort] of [
  ["tab_content", 1],
  ["tab_relations", 2],
  ["tab_seo", 3],
]) {
  await ensureField("locations", rawGroup(field, sort, { group: "tabs" }));
  await api(`/fields/locations/${field}`, { method: "PATCH", body: { meta: { group: "tabs", sort } } });
}

const CONTENT_FIELDS = [
  "name",
  "slug",
  "status",
  "type",
  "country_code",
  "iso_3166_2",
  "aliases",
  "latitude",
  "longitude",
  "intro",
  "image",
  "featured",
  "wikidata_id",
];

for (const [index, field] of CONTENT_FIELDS.entries()) {
  await api(`/fields/locations/${field}`, {
    method: "PATCH",
    body: { meta: { group: "tab_content", sort: index + 1 } },
  });
}

for (const [field, sort] of [
  ["parent", 1],
  ["children", 2],
]) {
  await api(`/fields/locations/${field}`, {
    method: "PATCH",
    body: { meta: { group: "tab_relations", sort } },
  });
}

await api("/fields/locations/seo", {
  method: "PATCH",
  body: { meta: { group: "tab_seo", sort: 1 } },
});
log("  tabs: content / relations / seo");
