/**
 * Sets sensible list displays for rich text and SEO fields.
 *
 * Body fields render their HTML in list cells; SEO fields show the plugin's
 * status chip.
 */

import { api } from "./client.mjs";

const TARGETS = [
  { collection: "blog_posts", field: "body", display: "formatted-html" },
  { collection: "projects", field: "body", display: "formatted-html" },
  { collection: "stays", field: "body", display: "formatted-html" },
  { collection: "blog_posts", field: "seo", display: "seo-display" },
  { collection: "projects", field: "seo", display: "seo-display" },
  { collection: "stays", field: "seo", display: "seo-display" },
  { collection: "globals", field: "seo", display: "seo-display" },
];

for (const target of TARGETS) {
  const current = (await api(`/fields/${target.collection}/${target.field}`)).data;
  await api(`/fields/${target.collection}/${target.field}`, {
    method: "PATCH",
    body: {
      meta: {
        ...current.meta,
        display: target.display,
        display_options: current.meta?.display_options ?? null,
      },
    },
  });
  console.log(`${target.collection}.${target.field}: display ${target.display}`);
}

console.log("Done.");
