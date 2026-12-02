/**
 * Groups each content collection into two editor tabs: Content and SEO.
 *
 * Structure required by the core `group-tabs` interface:
 *   tabs (group-tabs)
 *     tab_content (group-raw)  -> the content fields
 *     tab_seo     (group-raw)  -> the seo field
 *
 * Idempotent. Safe to re-run.
 */

import { api, fieldExists } from "./client.mjs";

const LAYOUTS = {
  blog_posts: {
    content: [
      "title",
      "slug",
      "description",
      "body",
      "created_at",
      "published_at",
      "updated_at",
      "cover_image",
      "destinations",
      "status",
      "tags",
      "authors",
      "related_projects",
      "related_stays",
    ],
    seo: ["seo"],
  },
  projects: {
    content: [
      "name",
      "title",
      "slug",
      "status",
      "country",
      "locale",
      "types",
      "impact_areas",
      "url",
      "maps_url",
      "instagram_url",
      "image",
      "free",
      "get_involved",
      "body",
      "created_at",
      "updated_at",
      "published_at",
      "review",
    ],
    seo: ["seo"],
  },
  stays: {
    content: [
      "title",
      "slug",
      "status",
      "summary",
      "body",
      "image",
      "review",
      "country",
      "locale",
      "booking_url",
      "impact_areas",
    ],
    seo: ["seo"],
  },
};

const label = (translation) => [
  { language: "en-GB", translation },
  { language: "en-US", translation },
];

async function ensureGroup(collection, field, meta) {
  if (await fieldExists(collection, field)) {
    await api(`/fields/${collection}/${field}`, {
      method: "PATCH",
      body: { meta },
    });
    console.log(`  ${collection}.${field}: updated`);
    return;
  }

  await api(`/fields/${collection}`, {
    method: "POST",
    body: { field, type: "alias", meta, schema: null },
  });
  console.log(`  ${collection}.${field}: created`);
}

async function assignGroup(collection, field, group) {
  const current = (await api(`/fields/${collection}/${field}`)).data;
  if (current.meta?.group === group) return;
  await api(`/fields/${collection}/${field}`, {
    method: "PATCH",
    body: { meta: { ...current.meta, group } },
  });
}

async function layout(collection, definition) {
  console.log(collection);

  await ensureGroup(collection, "tabs", {
    interface: "group-tabs",
    special: ["alias", "group", "no-data"],
    options: { fillWidth: true },
    width: "full",
    sort: -100,
    translations: label("Tabs"),
  });

  await ensureGroup(collection, "tab_content", {
    interface: "group-raw",
    special: ["alias", "group", "no-data"],
    group: "tabs",
    width: "full",
    sort: 1,
    translations: label("Content"),
  });

  await ensureGroup(collection, "tab_seo", {
    interface: "group-raw",
    special: ["alias", "group", "no-data"],
    group: "tabs",
    width: "full",
    sort: 2,
    translations: label("SEO"),
  });

  for (const field of definition.content) {
    await assignGroup(collection, field, "tab_content");
  }

  for (const field of definition.seo) {
    await assignGroup(collection, field, "tab_seo");
  }
}

for (const [collection, definition] of Object.entries(LAYOUTS)) {
  await layout(collection, definition);
}

console.log("Done.");
