#!/usr/bin/env node
/**
 * Facilities become a taxonomy.
 *
 * They were free-form tags, which cannot be filtered or counted safely. Notion
 * had exactly 22 options and every value in the data is one of them, so the list
 * is already settled.
 *
 * `stays.facilities` is currently a JSON column, so it is dropped before the M2M
 * alias of the same name is created, and the values are restored from the
 * canonical import. Idempotent.
 *
 * Usage: node --env-file=.env scripts/directus/facilities-schema.mjs
 */

import { api, collectionExists, fieldExists } from "./client.mjs";
import { integer, listM2M, pk, str } from "./lib/fields.mjs";

const log = (message) => console.log(message);

const FACILITIES = [
  "100% Renewable Energy",
  "Accessible rooms",
  "Air Conditioning",
  "Bar",
  "Barbecue",
  "Bike Hire",
  "Breakfast included",
  "Dinner Included",
  "Fitness Centre",
  "Free Parking",
  "Free Wi-Fi",
  "Fridge",
  "Gardens",
  "Hot Tub",
  "Kitchen",
  "On-site Cafe",
  "Pool",
  "Restaurant",
  "Spa",
  "Tours/Hikes",
  "Underfloor Heating",
  "Vegan-Friendly",
];

const slugify = (value) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// ---- collection ------------------------------------------------------------

if (!(await collectionExists("stay_facilities"))) {
  await api("/collections", {
    method: "POST",
    body: {
      collection: "stay_facilities",
      meta: { icon: "checklist", display_template: "{{name}}", note: "Facilities a stay offers", sort_field: "name" },
      schema: {},
      fields: [pk(), str("name", { width: "half", required: true }), str("slug", { width: "half" })],
    },
  });
  log("collection stay_facilities: created");
}

for (const name of FACILITIES) {
  const slug = slugify(name);
  const existing = await api(
    `/items/stay_facilities?limit=1&fields=id&filter=${encodeURIComponent(JSON.stringify({ slug: { _eq: slug } }))}`,
  );
  if (existing?.data?.length) continue;
  await api("/items/stay_facilities", { method: "POST", body: { name, slug } });
}
const facilityRows = (await api("/items/stay_facilities?limit=-1&fields=id")).data ?? [];
log(`  facilities: ${facilityRows.length}`);

// ---- junction --------------------------------------------------------------

if (!(await collectionExists("stays_facilities"))) {
  await api("/collections", {
    method: "POST",
    body: {
      collection: "stays_facilities",
      meta: { hidden: true, icon: "import_export", note: "M2M junction" },
      schema: {},
      fields: [pk(), integer("stays_id", { hidden: true }), integer("stay_facilities_id", { hidden: true })],
    },
  });
  log("junction stays_facilities: created");
}

// The JSON column and the alias cannot share a name.
if (await fieldExists("stays", "facilities")) {
  const current = (await api("/fields/stays/facilities")).data;
  if (current.type !== "alias") {
    await api("/fields/stays/facilities", { method: "DELETE" });
    log("  dropped the free-form facilities column");
  }
}

if (!(await fieldExists("stays", "facilities"))) {
  await api("/fields/stays", {
    method: "POST",
    body: listM2M("facilities", "{{stay_facilities_id.name}}", { group: "tab_content" }),
  });
  log("  facilities alias created");
}

const relations = (await api("/relations?limit=-1&fields=collection,field")).data ?? [];
const has = (key) => relations.some((relation) => `${relation.collection}.${relation.field}` === key);

if (!has("stays_facilities.stays_id")) {
  await api("/relations", {
    method: "POST",
    body: {
      collection: "stays_facilities",
      field: "stays_id",
      related_collection: "stays",
      meta: { one_field: "facilities", junction_field: "stay_facilities_id" },
      schema: { on_delete: "CASCADE" },
    },
  });
  log("  relation stays_facilities.stays_id -> stays: created");
}
if (!has("stays_facilities.stay_facilities_id")) {
  await api("/relations", {
    method: "POST",
    body: {
      collection: "stays_facilities",
      field: "stay_facilities_id",
      related_collection: "stay_facilities",
      meta: { junction_field: "stays_id" },
      schema: { on_delete: "CASCADE" },
    },
  });
  log("  relation stays_facilities.stay_facilities_id -> stay_facilities: created");
}

log("Done.");
