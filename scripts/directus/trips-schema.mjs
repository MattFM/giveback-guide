#!/usr/bin/env node
/**
 * Stage 5b — create the trips collection and its location junction.
 *
 * Trips was scheduled for Stage 8, then pulled forward so every database leaves
 * Notion in one pass. No site code for trips exists yet; this is schema and data
 * only.
 *
 * Per decision 15, trips have no impact areas and no types. `group_size` stays a
 * string: all 21 rows are empty, so there is no data to constrain the choice.
 *
 * Idempotent. Schema only, no content.
 *
 * Usage: node --env-file=.env scripts/directus/trips-schema.mjs
 */

import { api, collectionExists, fieldExists } from "./client.mjs";
import { tags, rawGroup, groupTabs, str, text, integer, pk } from "./lib/fields.mjs";
import { statusFieldMeta } from "./lib/status-colours.mjs";

const log = (message) => console.log(message);

// The full Notion vocabulary, so nothing is reclassified on the way in.
const TRIP_STATUSES = [
  "Incomplete",
  "Pending",
  "To Check",
  "Not Sure",
  "Published",
  "Closed",
  "Rejected",
  "Repository",
  "AI Query",
  "AI Rejected",
  "AI Final",
  "AI Suitable",
  "AI Triage",
];

const IMAGE_SOURCE_CHOICES = ["Ours", "Theirs", "Stock", "Requested", "Requested by email", "Requested via IG"]
  .map((value) => ({ text: value, value }));

async function ensureField(collection, definition) {
  if (await fieldExists(collection, definition.field)) return false;
  await api(`/fields/${collection}`, { method: "POST", body: definition });
  log(`    field ${collection}.${definition.field}: created`);
  return true;
}

if (!(await collectionExists("trips"))) {
  await api("/collections", {
    method: "POST",
    body: {
      collection: "trips",
      meta: {
        icon: "luggage",
        display_template: "{{title}}",
        note: "Trips and tours. No public pages yet — see Stage 8.",
        archive_field: "status",
        archive_value: "Closed",
        unarchive_value: "Pending",
      },
      schema: {},
      fields: [
        pk(),
        str("title", { required: true }),
        str("slug", { width: "half" }),
        {
          ...str("reference", { width: "half", readonly: true, note: "TRIP-###. Assigned after import." }),
          schema: { is_unique: true, is_nullable: true },
        },
        {
          ...str("notion_id", { width: "half", readonly: true }),
          schema: { is_unique: true, is_nullable: true },
        },
        tags("previous_slugs", { note: "Former slugs, for redirects" }),
        {
          field: "status",
          type: "string",
          // One trip has no status in Notion; allow empty rather than invent one.
          meta: statusFieldMeta(TRIP_STATUSES, { allowNone: true }),
          schema: {},
        },
        text("url", { interface: "input" }),
        str("instagram_url", { width: "half" }),
        str("organisation"),
        str("group_size", { width: "half" }),
        text("image", { interface: "input" }),
        str("verified", {
          width: "half",
          interface: "select-dropdown",
          options: {
            choices: [
              { text: "Verified by Us", value: "Verified by Us" },
              { text: "Community Verified", value: "Community Verified" },
            ],
          },
        }),
        {
          field: "body",
          type: "text",
          meta: { interface: "input-rich-text-html" },
          schema: {},
        },
        {
          field: "published_at",
          type: "timestamp",
          meta: { interface: "datetime", width: "half" },
          schema: {},
        },
        {
          field: "created_at",
          type: "timestamp",
          meta: { interface: "datetime", width: "half" },
          schema: {},
        },
        {
          field: "updated_at",
          type: "timestamp",
          meta: { interface: "datetime", width: "half" },
          schema: {},
        },
        str("scope", {
          width: "half",
          interface: "select-dropdown",
          options: {
            choices: [
              { text: "Local", value: "local" },
              { text: "National", value: "national" },
              { text: "International", value: "international" },
              { text: "Online", value: "online" },
            ],
          },
        }),
        {
          field: "seo",
          type: "json",
          meta: {
            interface: "seo-interface",
            width: "full",
            options: {
              titleTemplate: "{{title}}",
              descriptionTemplate: "{{body}}",
              showFocusKeyphrase: true,
              slugField: "slug",
              contentFields: ["body"],
              showSearchControls: true,
              showSitemap: true,
              defaultChangeFrequency: "weekly",
              defaultPriority: "0.5",
            },
          },
          schema: {},
        },
        text("internal_notes", { group: "tab_internal" }),
        text("ai_notes", { group: "tab_internal" }),
        rawGroup("tab_content", 1, { group: "tabs" }),
        rawGroup("tab_relations", 2, { group: "tabs" }),
        rawGroup("tab_seo", 3, { group: "tabs" }),
        rawGroup("tab_internal", 4, { group: "tabs" }),
        groupTabs(1),
      ],
    },
  });
  log("collection trips: created");
} else {
  log("collection trips: exists");
}

// Fields were created flat; put the content fields in the content tab.
for (const field of ["title", "slug", "status", "body", "image", "url", "instagram_url", "organisation", "group_size", "verified", "created_at", "updated_at", "published_at", "scope", "reference", "notion_id", "previous_slugs"]) {
  await api(`/fields/trips/${field}`, { method: "PATCH", body: { meta: { group: "tab_content" } } });
}
await api("/fields/trips/seo", { method: "PATCH", body: { meta: { group: "tab_seo" } } });
log("  tabs populated");

// The tab container must carry the group-tabs interface. The first version of
// this script created it as a raw group, which renders the four groups flat
// instead of as tabs. Patching on every run keeps an existing collection right.
await api("/fields/trips/tabs", {
  method: "PATCH",
  body: {
    meta: {
      interface: "group-tabs",
      options: { fillWidth: true },
      width: "full",
      sort: 1,
    },
  },
});
log("  tab container set to group-tabs");

// Labels, so the tabs read like the other collections rather than falling back
// to the field name. The first version of this script set none of them.
const TAB_LABELS = {
  tabs: "Tabs",
  tab_content: "Content",
  tab_relations: "Taxonomy",
  tab_seo: "SEO",
  tab_internal: "Internal",
};
for (const [field, label] of Object.entries(TAB_LABELS)) {
  await api(`/fields/trips/${field}`, {
    method: "PATCH",
    body: {
      meta: { translations: [{ language: "en-GB", translation: label }] },
    },
  });
}
log("  tab labels set");

// Status colours must be written on an existing collection too: the labels
// display reads display_options.choices, which creation alone does not cover
// when the collection already exists.
await api("/fields/trips/status", {
  method: "PATCH",
  body: {
    meta: statusFieldMeta(TRIP_STATUSES, { allowNone: true }),
    schema: { default_value: "Incomplete" },
  },
});
log("  status colours set");

await ensureField("trips", {
  field: "image_source",
  type: "json",
  meta: {
    interface: "select-multiple-dropdown",
    special: ["cast-json"],
    options: { choices: IMAGE_SOURCE_CHOICES },
    width: "half",
    group: "tab_content",
  },
  schema: {},
});

// ---- junction --------------------------------------------------------------

const junction = "trips_locations";
if (!(await collectionExists(junction))) {
  await api("/collections", {
    method: "POST",
    body: {
      collection: junction,
      meta: { hidden: true, icon: "import_export", note: "M2M junction" },
      schema: {},
      fields: [
        pk(),
        integer("trips_id", { hidden: true }),
        integer("locations_id", { hidden: true }),
        integer("sort", { hidden: true }),
        {
          field: "role",
          type: "string",
          meta: {
            interface: "select-dropdown",
            width: "half",
            options: {
              choices: [
                { text: "Operates in", value: "operates_in" },
                { text: "Based in", value: "based_in" },
                { text: "Serves", value: "serves" },
              ],
            },
          },
          schema: { default_value: "operates_in" },
        },
      ],
    },
  });
  log("junction trips_locations: created");
}

await ensureField("trips", {
  field: "locations",
  type: "alias",
  meta: {
    special: ["m2m"],
    interface: "list-m2m",
    options: { template: "{{locations_id.name}}" },
    width: "full",
    group: "tab_relations",
  },
  schema: null,
});

const relations = (await api("/relations?limit=-1&fields=collection,field")).data ?? [];
const has = (key) => relations.some((relation) => `${relation.collection}.${relation.field}` === key);

if (!has(`${junction}.trips_id`)) {
  await api("/relations", {
    method: "POST",
    body: {
      collection: junction,
      field: "trips_id",
      related_collection: "trips",
      meta: { one_field: "locations", junction_field: "locations_id", sort_field: "sort" },
      schema: { on_delete: "CASCADE" },
    },
  });
  log("  relation trips_locations.trips_id -> trips: created");
}
if (!has(`${junction}.locations_id`)) {
  await api("/relations", {
    method: "POST",
    body: {
      collection: junction,
      field: "locations_id",
      related_collection: "locations",
      meta: { junction_field: "trips_id" },
      schema: { on_delete: "CASCADE" },
    },
  });
  log("  relation trips_locations.locations_id -> locations: created");
}

log("Done.");
