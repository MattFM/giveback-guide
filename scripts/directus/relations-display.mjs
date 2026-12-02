/**
 * Sets the Related Values display on every M2M alias so table columns and
 * detail views resolve names instead of raw ids.
 */

import { api } from "./client.mjs";

const TARGETS = [
  {
    collection: "projects",
    field: "impact_areas",
    template: "{{impact_areas_id.name}}",
  },
  {
    collection: "stays",
    field: "impact_areas",
    template: "{{impact_areas_id.name}}",
  },
  {
    collection: "projects",
    field: "types",
    template: "{{project_types_id.name}}",
  },
  {
    collection: "blog_posts",
    field: "tags",
    template: "{{blog_tags_id.name}}",
  },
  {
    collection: "blog_posts",
    field: "authors",
    template: "{{authors_id.name}}",
  },
  {
    collection: "blog_posts",
    field: "related_projects",
    template: "{{projects_id.name}}",
  },
  {
    collection: "blog_posts",
    field: "related_stays",
    template: "{{stays_id.title}}",
  },
];

for (const target of TARGETS) {
  const current = (await api(`/fields/${target.collection}/${target.field}`)).data;

  await api(`/fields/${target.collection}/${target.field}`, {
    method: "PATCH",
    body: {
      meta: {
        ...current.meta,
        display: "related-values",
        display_options: {
          ...(current.meta?.display_options ?? {}),
          template: target.template,
        },
      },
    },
  });

  console.log(`${target.collection}.${target.field}: related-values ${target.template}`);
}

console.log("Done.");
