/**
 * Round-trip check: read each post body, PATCH it back unchanged, read it
 * again, and report any difference.
 *
 * This catches server-side normalisation. Client-side normalisation by the
 * WYSIWYG (Tiptap) only happens when a field is opened and saved in the
 * Studio, so the official test still needs a human in the editor.
 */

import { api } from "./client.mjs";

const posts = await api("/items/blog_posts?limit=-1&fields=id,slug,body");

let failures = 0;

for (const post of posts.data) {
  const before = post.body ?? "";
  await api(`/items/blog_posts/${post.id}`, {
    method: "PATCH",
    body: { body: before },
  });
  const after = (await api(`/items/blog_posts/${post.id}?fields=body`)).data.body ?? "";

  if (before === after) {
    console.log(`ok    ${post.slug} (${before.length} chars)`);
    continue;
  }

  failures += 1;
  let index = 0;
  while (index < before.length && before[index] === after[index]) index += 1;
  console.log(`DIFF  ${post.slug}`);
  console.log(`      before ${before.length}, after ${after.length}, first diff at ${index}`);
  console.log(`      before: ${JSON.stringify(before.slice(Math.max(0, index - 60), index + 60))}`);
  console.log(`      after : ${JSON.stringify(after.slice(Math.max(0, index - 60), index + 60))}`);
}

if (failures > 0) {
  console.log(`\n${failures} post(s) changed on save.`);
  process.exit(1);
}

console.log("\nAll bodies survived a server-side save unchanged.");
