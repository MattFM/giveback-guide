/**
 * Adds `created_at` to blog posts, backfills it from the published date, and
 * makes it auto-fill on creation.
 *
 * The special is added after the backfill so existing values are not
 * overwritten by the "date-created" behaviour.
 */

import { api } from "./client.mjs";

const COLLECTION = "blog_posts";

async function patchField(field, meta) {
  const current = (await api(`/fields/${COLLECTION}/${field}`)).data;
  await api(`/fields/${COLLECTION}/${field}`, {
    method: "PATCH",
    body: { meta: { ...current.meta, ...meta } },
  });
}

console.log("Field");
try {
  await api(`/fields/${COLLECTION}/created_at`);
  await patchField("created_at", {
    interface: "datetime",
    width: "half",
    sort: 6,
    readonly: true,
    note: "Set automatically when the post is created.",
  });
  console.log("  created_at: updated");
} catch (error) {
  if (error.status !== 404 && error.status !== 403) throw error;
  await api(`/fields/${COLLECTION}`, {
    method: "POST",
    body: {
      field: "created_at",
      type: "timestamp",
      meta: {
        interface: "datetime",
        width: "half",
        sort: 6,
        readonly: true,
        note: "Set automatically when the post is created.",
      },
      schema: {},
    },
  });
  console.log("  created_at: created");
}

console.log("Making room in the form order");
const SORTS = {
  published_at: 7,
  updated_at: 8,
  cover_image: 9,
  destinations: 10,
  tags: 11,
  seo: 12,
  authors: 13,
  related_projects: 14,
  related_stays: 15,
};

for (const [field, sort] of Object.entries(SORTS)) {
  await patchField(field, { sort });
}

console.log("Backfilling from published_at");
const posts = (
  await api(
    `/items/${COLLECTION}?limit=-1&fields=id,slug,published_at,updated_at,created_at`,
  )
).data;

let updated = 0;
for (const post of posts) {
  if (post.created_at) continue;
  const value = post.published_at ?? post.updated_at;
  if (!value) continue;

  await api(`/items/${COLLECTION}/${post.id}`, {
    method: "PATCH",
    body: { created_at: value },
  });
  updated += 1;
}

console.log(`  ${updated} posts backfilled`);

console.log("Enabling auto-fill");
await patchField("created_at", { special: ["date-created"] });

const check = (
  await api(`/items/${COLLECTION}?limit=-1&fields=created_at`)
).data;
console.log(
  `  ${check.filter((post) => post.created_at).length}/${check.length} have created_at`,
);
console.log("Done.");
