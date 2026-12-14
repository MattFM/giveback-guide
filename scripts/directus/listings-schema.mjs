#!/usr/bin/env node
/**
 * Stage 4b — reshape projects and stays for the location model.
 *
 * Adds: reference, notion_id, previous_slugs, scope, verified, organisation,
 * affiliate URLs, three stay images, facilities, stay types, the locations
 * relation, and an internal tab.
 *
 * Removes: country, locale (replaced by the locations relation), and stays.summary
 * (not in the source). Removal runs last, so a failure earlier in the script
 * leaves the old columns intact.
 *
 * Idempotent. Schema only, no content.
 *
 * Usage: node --env-file=.env scripts/directus/listings-schema.mjs
 */

import { api, collectionExists, fieldExists } from "./client.mjs";
import { bool, date, integer, json, listM2M, pk, rawGroup, str, tags, text, timestamp } from "./lib/fields.mjs";
import { statusFieldMeta } from "./lib/status-colours.mjs";

const log = (message) => console.log(message);

const PROJECT_STATUSES = ["Published", "Pending", "Incomplete", "To Check", "Repository", "Closed", "AI Query", "Rejected", "AI Rejected", "Not Sure"];
const STAY_STATUSES = ["Published", "Incomplete", "Pending", "Rejected", "Closed", "To Check", "Repository", "AI Query"];

const SCOPE_CHOICES = [
  { text: "Local", value: "local" },
  { text: "National", value: "national" },
  { text: "International", value: "international" },
  { text: "Online", value: "online" },
];

const IMAGE_SOURCE_CHOICES = ["Ours", "Theirs", "Stock", "Requested", "Requested by email", "Requested via IG"]
  .map((value) => ({ text: value, value }));

const OUTREACH_CHOICES = ["Emailed (T1)", "Replied (T1)"].map((value) => ({ text: value, value }));

const VERIFY_CHOICES = [
  { text: "Verified by Us", value: "Verified by Us" },
  { text: "Community Verified", value: "Community Verified" },
];

async function ensureField(collection, definition) {
  if (await fieldExists(collection, definition.field)) return false;
  await api(`/fields/${collection}`, { method: "POST", body: definition });
  log(`    field ${collection}.${definition.field}: created`);
  return true;
}

/**
 * Create a JSON multi-select, replacing an existing field of another type.
 *
 * A Directus column type cannot be changed in place — attempting it destroys the
 * column — so a differing type is dropped and recreated, then the value is
 * restored from the canonical import.
 */
async function ensureMultiSelect(collection, field, choices, meta = {}) {
  const definition = {
    field,
    type: "json",
    meta: {
      interface: "select-multiple-dropdown",
      special: ["cast-json"],
      options: { choices },
      width: "half",
      ...meta,
    },
    schema: {},
  };

  let existing = null;
  try {
    existing = (await api(`/fields/${collection}/${field}`)).data;
  } catch {
    existing = null;
  }

  if (!existing) {
    await api(`/fields/${collection}`, { method: "POST", body: definition });
    log(`    field ${collection}.${field}: created as multi-select`);
    return;
  }
  if (existing.type !== "json") {
    await api(`/fields/${collection}/${field}`, { method: "DELETE" });
    await api(`/fields/${collection}`, { method: "POST", body: definition });
    log(`    field ${collection}.${field}: replaced (was ${existing.type})`);
    return;
  }
  await api(`/fields/${collection}/${field}`, { method: "PATCH", body: { meta: definition.meta } });
  log(`    field ${collection}.${field}: multi-select settings updated`);
}

async function patchField(collection, field, body) {
  await api(`/fields/${collection}/${field}`, { method: "PATCH", body });
}

async function removeField(collection, field) {
  if (!(await fieldExists(collection, field))) return;
  await api(`/fields/${collection}/${field}`, { method: "DELETE" });
  log(`    field ${collection}.${field}: removed`);
}

async function ensureGroups(collection, tabSort) {
  // Relations and internal tabs are added alongside the existing content/seo
  // tabs. Every tab must be re-parented to `tabs` explicitly: a group created
  // without a parent renders as a standalone section, not a tab.
  await ensureField(collection, rawGroup("tab_relations", 2));
  await ensureField(collection, rawGroup("tab_internal", 4));
  for (const [field, sort] of [
    ["tab_content", 1],
    ["tab_relations", 2],
    ["tab_seo", 3],
    ["tab_internal", 4],
  ]) {
    await patchField(collection, field, { meta: { group: "tabs", sort } });
  }
  log(`    tabs ordered (${tabSort})`);
}

const RELATION_TEMPLATE = "{{locations_id.name}}";

async function ensureLocationJunction({ junction, parent, parentField, childField }) {
  if (!(await collectionExists(junction))) {
    await api("/collections", {
      method: "POST",
      body: {
        collection: junction,
        meta: { hidden: true, icon: "import_export", note: "M2M junction" },
        schema: {},
        fields: [
          pk(),
          integer(parentField, { hidden: true }),
          integer(childField, { hidden: true }),
          integer("sort", { hidden: true }),
          str("role", {
            width: "half",
            interface: "select-dropdown",
            options: {
              choices: [
                { text: "Operates in", value: "operates_in" },
                { text: "Based in", value: "based_in" },
                { text: "Serves", value: "serves" },
              ],
            },
            note: "Optional. Ordering above decides which place appears on the card.",
          }),
        ],
      },
    });
    await api(`/fields/${junction}/role`, {
      method: "PATCH",
      body: { schema: { default_value: "operates_in" } },
    });
    log(`    junction ${junction}: created`);
  } else {
    log(`    junction ${junction}: exists`);
  }

  await ensureField(parent, listM2M("locations", RELATION_TEMPLATE, { group: "tab_relations" }));

  const existing = (await api("/relations?limit=-1&fields=collection,field")).data ?? [];
  const has = (key) => existing.some((relation) => `${relation.collection}.${relation.field}` === key);

  if (!has(`${junction}.${parentField}`)) {
    await api("/relations", {
      method: "POST",
      body: {
        collection: junction,
        field: parentField,
        related_collection: parent,
        meta: { one_field: "locations", junction_field: childField, sort_field: "sort" },
        schema: { on_delete: "CASCADE" },
      },
    });
    log(`    relation ${junction}.${parentField} -> ${parent}: created`);
  }

  if (!has(`${junction}.${childField}`)) {
    await api("/relations", {
      method: "POST",
      body: {
        collection: junction,
        field: childField,
        related_collection: "locations",
        meta: { junction_field: parentField },
        schema: { on_delete: "CASCADE" },
      },
    });
    log(`    relation ${junction}.${childField} -> locations: created`);
  }
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

log("projects");
await ensureGroups("projects", "content, relations, seo, internal");

const projectFields = [
  {
    ...str("reference", {
      width: "half",
      readonly: true,
      note: "PRO-###. The saved-list identity. Assigned on creation; never edit.",
    }),
    schema: { is_unique: true, is_nullable: true },
  },
  {
    ...str("notion_id", { width: "half", readonly: true, note: "Provenance. Used to match rows during the migration." }),
    schema: { is_unique: true, is_nullable: true },
  },
  tags("previous_slugs", { note: "Former slugs, for redirects" }),
  str("scope", {
    width: "half",
    interface: "select-dropdown",
    options: { choices: SCOPE_CHOICES },
    note: "How far a listing reaches. A listing with no physical place is usually online or international.",
  }),
  str("verified", {
    width: "half",
    interface: "select-dropdown",
    options: { choices: VERIFY_CHOICES },
  }),
  str("organisation"),
  str("gyg_url", { width: "half", note: "GetYourGuide affiliate link" }),
  str("viator_url", { width: "half", note: "Viator affiliate link" }),
  str("klook_url", { width: "half", note: "Klook affiliate link" }),
  str("image_source", { width: "half", note: "Stock / Ours / Theirs / Requested" }),
  text("internal_notes", { group: "tab_internal" }),
  text("ai_notes", { group: "tab_internal" }),
  date("last_contacted", { group: "tab_internal" }),
];
for (const field of projectFields) await ensureField("projects", field);

await ensureMultiSelect("projects", "image_source", IMAGE_SOURCE_CHOICES);
await ensureMultiSelect("projects", "outreach", OUTREACH_CHOICES, { group: "tab_internal" });

await ensureLocationJunction({
  junction: "projects_locations",
  parent: "projects",
  parentField: "projects_id",
  childField: "locations_id",
});

// `readonly` is UI-only; the API can still write, which the import needs.
for (const field of ["reference", "notion_id"]) {
  await patchField("projects", field, { meta: { readonly: true } });
}

// New listings start as Incomplete: the editorial workflow treats a row as
// unfinished until someone has checked it. "draft" was the pilot default and is
// not even one of the options.
await patchField("projects", "status", {
  meta: statusFieldMeta(PROJECT_STATUSES),
  schema: { default_value: "Incomplete" },
});
log("    status choices set to the 10 Notion values");

// ---------------------------------------------------------------------------
// Stays
// ---------------------------------------------------------------------------

log("stays");
await ensureGroups("stays", "content, relations, seo, internal");

const stayFields = [
  {
    ...str("reference", {
      width: "half",
      readonly: true,
      note: "STA-###. The saved-list identity. Assigned on creation; never edit.",
    }),
    schema: { is_unique: true, is_nullable: true },
  },
  {
    ...str("notion_id", { width: "half", readonly: true }),
    schema: { is_unique: true, is_nullable: true },
  },
  tags("previous_slugs", { note: "Former slugs, for redirects" }),
  str("name", { width: "half" }),
  str("scope", {
    width: "half",
    interface: "select-dropdown",
    options: { choices: SCOPE_CHOICES },
  }),
  str("verified", {
    width: "half",
    interface: "select-dropdown",
    options: { choices: VERIFY_CHOICES },
  }),
  str("other_url", { width: "half" }),
  str("hotels_url", { width: "half" }),
  str("agoda_url", { width: "half" }),
  str("maps_url", { width: "half" }),
  str("instagram_url", { width: "half" }),
  str("image_2", { width: "half" }),
  str("image_3", { width: "half" }),
  bool("stock_photo"),
  tags("facilities", { note: "Superseded by the stay_facilities taxonomy" }),
  // The pilot stays collection had no dates, so publishing order had nothing to
  // sort by. Added here to match projects and trips.
  timestamp("published_at"),
  timestamp("created_at"),
  timestamp("updated_at"),
  text("internal_notes", { group: "tab_internal" }),
  text("ai_notes", { group: "tab_internal" }),
];
for (const field of stayFields) await ensureField("stays", field);

await ensureMultiSelect("stays", "image_source", IMAGE_SOURCE_CHOICES);

await ensureLocationJunction({
  junction: "stays_locations",
  parent: "stays",
  parentField: "stays_id",
  childField: "locations_id",
});

// Stay types: a taxonomy collection rather than a multi-select, so they carry
// slugs and can grow descriptions later.
if (!(await collectionExists("stays_types"))) {
  await api("/collections", {
    method: "POST",
    body: {
      collection: "stays_types",
      meta: { hidden: true, icon: "import_export", note: "M2M junction" },
      schema: {},
      fields: [pk(), integer("stays_id", { hidden: true }), integer("stay_types_id", { hidden: true })],
    },
  });
  log("    junction stays_types: created");
}
await ensureField("stays", listM2M("types", "{{stay_types_id.name}}", { group: "tab_relations" }));

const relationsAfter = (await api("/relations?limit=-1&fields=collection,field")).data ?? [];
const hasRelation = (key) => relationsAfter.some((relation) => `${relation.collection}.${relation.field}` === key);

if (!hasRelation("stays_types.stays_id")) {
  await api("/relations", {
    method: "POST",
    body: {
      collection: "stays_types",
      field: "stays_id",
      related_collection: "stays",
      meta: { one_field: "types", junction_field: "stay_types_id" },
      schema: { on_delete: "CASCADE" },
    },
  });
  log("    relation stays_types.stays_id -> stays: created");
}
if (!hasRelation("stays_types.stay_types_id")) {
  await api("/relations", {
    method: "POST",
    body: {
      collection: "stays_types",
      field: "stay_types_id",
      related_collection: "stay_types",
      meta: { junction_field: "stays_id" },
      schema: { on_delete: "CASCADE" },
    },
  });
  log("    relation stays_types.stay_types_id -> stay_types: created");
}

for (const field of ["reference", "notion_id"]) {
  await patchField("stays", field, { meta: { readonly: true } });
}

await patchField("stays", "status", {
  meta: statusFieldMeta(STAY_STATUSES),
  schema: { default_value: "Incomplete" },
});
log("    status choices set to the 8 Notion values");

// ---------------------------------------------------------------------------
// Retire the interim columns last
// ---------------------------------------------------------------------------

log("retire interim columns");
for (const field of ["country", "locale"]) {
  await removeField("projects", field);
  await removeField("stays", field);
}
await removeField("stays", "summary");

log("Done.");
