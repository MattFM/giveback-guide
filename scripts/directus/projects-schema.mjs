/**
 * Completes the Projects schema for the pilot:
 * - removes summary and booking_url (both empty)
 * - adds the properties Jade needs to assess a full record
 * - adds a project_types taxonomy and M2M
 * - updates display templates and the SEO template
 *
 * Idempotent and additive, except for the two deliberate deletions.
 */

import { api, collectionExists, fieldExists } from "./client.mjs";

const log = (message) => console.log(message);

const str = (field, meta = {}) => ({
  field,
  type: "string",
  meta: { interface: "input", ...meta },
  schema: {},
});

const text = (field, meta = {}) => ({
  field,
  type: "text",
  meta: { interface: "input-multiline", ...meta },
  schema: {},
});

const timestamp = (field, meta = {}) => ({
  field,
  type: "timestamp",
  meta: { interface: "datetime", width: "half", ...meta },
  schema: {},
});

const NEW_FIELDS = [
  str("name", { width: "half", note: "Short organisation name" }),
  str("url", { width: "half", note: "Project website" }),
  str("maps_url", { width: "half" }),
  str("instagram_url", { width: "half" }),
  text("get_involved"),
  timestamp("created_at"),
  timestamp("updated_at"),
  timestamp("published_at"),
];

async function deleteField(collection, field) {
  if (!(await fieldExists(collection, field))) {
    log(`  ${collection}.${field}: already absent`);
    return;
  }
  await api(`/fields/${collection}/${field}`, { method: "DELETE" });
  log(`  ${collection}.${field}: deleted`);
}

async function ensureField(collection, definition) {
  if (await fieldExists(collection, definition.field)) {
    await api(`/fields/${collection}/${definition.field}`, {
      method: "PATCH",
      body: { meta: definition.meta },
    });
    log(`  ${collection}.${definition.field}: updated`);
    return;
  }
  await api(`/fields/${collection}`, {
    method: "POST",
    body: { ...definition, schema: definition.schema ?? {} },
  });
  log(`  ${collection}.${definition.field}: created`);
}

async function ensureCollection(collection, meta, fields) {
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

async function ensureAlias() {
  if (await fieldExists("projects", "types")) {
    await api("/fields/projects/types", {
      method: "PATCH",
      body: {
        meta: {
          special: ["m2m"],
          interface: "list-m2m",
          options: { template: "{{project_types_id.name}}" },
          width: "full",
        },
      },
    });
    log("  alias projects.types: updated");
    return;
  }
  await api("/fields/projects", {
    method: "POST",
    body: {
      field: "types",
      type: "alias",
      meta: {
        special: ["m2m"],
        interface: "list-m2m",
        options: { template: "{{project_types_id.name}}" },
        width: "full",
      },
      schema: null,
    },
  });
  log("  alias projects.types: created");
}

async function loadRelationKeys() {
  const result = await api("/relations?limit=-1&fields=collection,field");
  return new Set((result?.data ?? []).map((r) => `${r.collection}.${r.field}`));
}

async function ensureRelations() {
  const keys = await loadRelationKeys();
  const relations = [
    {
      collection: "projects_types",
      field: "projects_id",
      related_collection: "projects",
      meta: { one_field: "types", junction_field: "project_types_id" },
      schema: { on_delete: "CASCADE" },
    },
    {
      collection: "projects_types",
      field: "project_types_id",
      related_collection: "project_types",
      meta: { junction_field: "projects_id" },
      schema: { on_delete: "CASCADE" },
    },
  ];

  for (const relation of relations) {
    const key = `${relation.collection}.${relation.field}`;
    if (keys.has(key)) {
      log(`  relation ${key}: exists`);
      continue;
    }
    await api("/relations", { method: "POST", body: relation });
    log(`  relation ${key}: created`);
  }
}

async function setDisplayTemplate() {
  await api("/collections/projects", {
    method: "PATCH",
    body: { meta: { display_template: "{{name}}" } },
  });
  log("  projects display template: {{name}}");

  const current = (await api("/fields/blog_posts/related_projects")).data;
  await api("/fields/blog_posts/related_projects", {
    method: "PATCH",
    body: {
      meta: {
        ...current.meta,
        options: { ...(current.meta?.options ?? {}), template: "{{projects_id.name}}" },
      },
    },
  });
  log("  blog_posts.related_projects template: {{projects_id.name}}");
}

async function clearSeoDescriptionTemplate() {
  const current = (await api("/fields/projects/seo")).data;
  const options = { ...(current.meta?.options ?? {}) };
  delete options.descriptionTemplate;
  await api("/fields/projects/seo", {
    method: "PATCH",
    body: { meta: { ...current.meta, options } },
  });
  log("  projects seo description template: cleared");
}

log("Removing obsolete fields");
await deleteField("projects", "summary");
await deleteField("projects", "booking_url");

log("Adding fields");
for (const field of NEW_FIELDS) {
  await ensureField("projects", field);
}

log("Project types");
await ensureCollection(
  "project_types",
  { icon: "category", display_template: "{{name}}", note: "Project types" },
  [
    {
      field: "id",
      type: "integer",
      meta: { hidden: true, interface: "input", readonly: true },
      schema: { is_primary_key: true, has_auto_increment: true },
    },
    str("name", { width: "half" }),
    {
      field: "slug",
      type: "string",
      meta: { interface: "input", width: "half" },
      schema: { is_unique: true },
    },
  ],
);

if (!(await collectionExists("projects_types"))) {
  await api("/collections", {
    method: "POST",
    body: {
      collection: "projects_types",
      meta: { hidden: true, icon: "import_export", note: "M2M junction" },
      schema: {},
      fields: [
        {
          field: "id",
          type: "integer",
          meta: { hidden: true, interface: "input", readonly: true },
          schema: { is_primary_key: true, has_auto_increment: true },
        },
        {
          field: "projects_id",
          type: "integer",
          meta: { hidden: true },
          schema: {},
        },
        {
          field: "project_types_id",
          type: "integer",
          meta: { hidden: true },
          schema: {},
        },
      ],
    },
  });
  log("  junction projects_types: created");
} else {
  log("  junction projects_types: exists");
}

await ensureAlias();
await ensureRelations();
await setDisplayTemplate();
await clearSeoDescriptionTemplate();

console.log("Done.");
