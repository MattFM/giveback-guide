/**
 * Restores blog post updated_at values from the migration cache.
 *
 * The created_at backfill touched every item, which triggered the
 * date-updated special. This temporarily removes that special, writes the
 * original values, then restores it.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { api } from "./client.mjs";

const cacheFile = path.join(
  process.cwd(),
  ".cache",
  "directus",
  "blog-import.json",
);

const records = JSON.parse(await readFile(cacheFile, "utf8"));
const bySlug = new Map(records.map((record) => [record.slug, record.updated_at]));

async function patchField(meta) {
  const current = (await api("/fields/blog_posts/updated_at")).data;
  await api("/fields/blog_posts/updated_at", {
    method: "PATCH",
    body: { meta: { ...current.meta, ...meta } },
  });
}

console.log("Temporarily disabling date-updated");
await patchField({ special: [] });

const posts = (
  await api("/items/blog_posts?limit=-1&fields=id,slug,updated_at")
).data;

let restored = 0;
for (const post of posts) {
  const value = bySlug.get(post.slug);
  if (!value || post.updated_at === value) continue;

  await api(`/items/blog_posts/${post.id}`, {
    method: "PATCH",
    body: { updated_at: value },
  });
  restored += 1;
}

console.log(`Restored ${restored} posts`);

console.log("Re-enabling date-updated");
await patchField({ special: ["date-updated"] });

const check = (
  await api(
    "/items/blog_posts?filter[slug][_eq]=is-lille-worth-visiting&fields=published_at,created_at,updated_at",
  )
).data[0];

console.log(JSON.stringify(check));
