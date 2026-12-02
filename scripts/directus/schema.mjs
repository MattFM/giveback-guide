/**
 * Creates the pilot schema on the Directus instance.
 *
 * Idempotent: existing collections, fields and relations are skipped, so it is
 * safe to re-run after a failure. No content is written here.
 */

import { api, collectionExists, fieldExists } from "./client.mjs";

const log = (message) => console.log(message);

const pk = () => ({
  field: "id",
  type: "integer",
  meta: { hidden: true, interface: "input", readonly: true },
  schema: { is_primary_key: true, has_auto_increment: true },
});

const str = (field, meta = {}, schema = {}) => ({
  field,
  type: "string",
  meta: { interface: "input", ...meta },
  schema,
});

const text = (field, meta = {}) => ({
  field,
  type: "text",
  meta: { interface: "input-multiline", ...meta },
  schema: {},
});

const rich = (field, meta = {}) => ({
  field,
  type: "text",
  meta: { interface: "input-rich-text-html", ...meta },
  schema: {},
});

const json = (field, meta = {}) => ({
  field,
  type: "json",
  meta: { interface: "input-code", options: { language: "json" }, ...meta },
  schema: {},
});

const bool = (field, meta = {}) => ({
  field,
  type: "boolean",
  meta: { interface: "boolean", width: "half", ...meta },
  schema: { default_value: false },
});

const timestamp = (field) => ({
  field,
  type: "timestamp",
  meta: { interface: "datetime", width: "half" },
  schema: {},
});

const integer = (field, meta = {}, schema = {}) => ({
  field,
  type: "integer",
  meta: { interface: "input", ...meta },
  schema,
});

const status = () => ({
  field: "status",
  type: "string",
  meta: {
    interface: "select-dropdown",
    options: {
      choices: [
        { text: "Draft", value: "draft" },
        { text: "Published", value: "published" },
      ],
    },
    width: "half",
  },
  schema: { default_value: "draft" },
});

const slug = () => str("slug", {}, { is_unique: true });

const seo = () => ({
  field: "seo",
  type: "json",
  meta: {
    interface: "seo-interface",
    options: {},
    width: "full",
  },
  schema: {},
});

const collections = [
  {
    collection: "authors",
    meta: { icon: "person", display_template: "{{name}}", note: "Pilot authors" },
    fields: [
      pk(),
      str("name", { width: "half" }),
      slug(),
      text("bio"),
      str("avatar"),
      json("links"),
    ],
  },
  {
    collection: "blog_tags",
    meta: { icon: "label", display_template: "{{name}}", note: "Pilot blog tags" },
    fields: [pk(), str("name", { width: "half" }), slug(), text("description")],
  },
  {
    collection: "impact_areas",
    meta: { icon: "eco", display_template: "{{name}}", note: "Shared impact areas" },
    fields: [
      pk(),
      str("name", { width: "half" }),
      str("code", { width: "half" }),
      text("description"),
      str("category", { width: "half" }),
      status(),
    ],
  },
  {
    collection: "projects",
    meta: { icon: "work", display_template: "{{title}}", note: "Pilot projects" },
    fields: [
      pk(),
      str("title"),
      slug(),
      status(),
      text("summary"),
      rich("body"),
      str("image"),
      text("review"),
      str("country", { width: "half" }),
      str("locale", { width: "half" }),
      bool("free"),
      str("booking_url"),
      seo(),
    ],
  },
  {
    collection: "stays",
    meta: { icon: "hotel", display_template: "{{title}}", note: "Pilot stays" },
    fields: [
      pk(),
      str("title"),
      slug(),
      status(),
      text("summary"),
      rich("body"),
      str("image"),
      text("review"),
      str("country", { width: "half" }),
      str("locale", { width: "half" }),
      str("booking_url"),
      seo(),
    ],
  },
  {
    collection: "blog_posts",
    meta: { icon: "article", display_template: "{{title}}", note: "Pilot blog posts" },
    fields: [
      pk(),
      str("title"),
      slug(),
      text("description"),
      rich("body"),
      timestamp("published_at"),
      timestamp("updated_at"),
      str("cover_image"),
      json("destinations"),
      status(),
      seo(),
    ],
  },
  {
    collection: "globals",
    meta: {
      icon: "settings",
      singleton: true,
      note: "Site-wide settings",
      display_template: "{{site_name}}",
    },
    fields: [
      pk(),
      str("site_name"),
      text("site_description"),
      json("social_profiles"),
      str("default_seo_title"),
      text("default_seo_description"),
      str("contact_email"),
      bool("needs_rebuild"),
    ],
  },
  {
    collection: "redirects",
    meta: { icon: "alt_route", display_template: "{{from}} -> {{to}}" },
    fields: [
      pk(),
      str("from"),
      str("to"),
      integer("status_code", {}, { default_value: 301 }),
      str("note"),
    ],
  },
];

/**
 * Many-to-many junctions. `parent` owns the alias field, `child` is the other
 * side. The junction is created first, then the alias field, then relations.
 */
const junctions = [
  {
    junction: "blog_posts_tags",
    parent: "blog_posts",
    child: "blog_tags",
    alias: "tags",
    sort: true,
  },
  {
    junction: "blog_posts_authors",
    parent: "blog_posts",
    child: "authors",
    alias: "authors",
    sort: false,
  },
  {
    junction: "projects_impact_areas",
    parent: "projects",
    child: "impact_areas",
    alias: "impact_areas",
    sort: false,
  },
  {
    junction: "stays_impact_areas",
    parent: "stays",
    child: "impact_areas",
    alias: "impact_areas",
    sort: false,
  },
  {
    junction: "blog_posts_related_projects",
    parent: "blog_posts",
    child: "projects",
    alias: "related_projects",
    sort: false,
    templateField: "title",
  },
  {
    junction: "blog_posts_related_stays",
    parent: "blog_posts",
    child: "stays",
    alias: "related_stays",
    sort: false,
    templateField: "title",
  },
];

async function createCollection(definition) {
  const { collection, meta, fields } = definition;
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

async function createJunction(definition) {
  const { junction, parent, child, sort } = definition;
  if (await collectionExists(junction)) {
    log(`  junction ${junction}: exists`);
    return;
  }
  const fields = [
    pk(),
    integer(`${parent}_id`, { hidden: true }, {}),
    integer(`${child}_id`, { hidden: true }, {}),
  ];
  if (sort) fields.push(integer("sort", { hidden: true }, {}));

  await api("/collections", {
    method: "POST",
    body: {
      collection: junction,
      meta: { hidden: true, icon: "import_export", note: "M2M junction" },
      schema: {},
      fields,
    },
  });
  log(`  junction ${junction}: created`);
}

async function createAlias(definition) {
  const { parent, child, alias, templateField = "name" } = definition;
  const template = `{{${child}_id.${templateField}}}`;
  const meta = {
    special: ["m2m"],
    interface: "list-m2m",
    options: { template },
    width: "full",
  };

  if (await fieldExists(parent, alias)) {
    await api(`/fields/${parent}/${alias}`, {
      method: "PATCH",
      body: { meta },
    });
    log(`  alias ${parent}.${alias}: template ${template}`);
    return;
  }

  await api(`/fields/${parent}`, {
    method: "POST",
    body: {
      field: alias,
      type: "alias",
      meta,
      schema: null,
    },
  });
  log(`  alias ${parent}.${alias}: created`);
}

const relationKeys = new Set();

async function loadRelations() {
  const result = await api("/relations?limit=-1&fields=collection,field");
  for (const relation of result?.data ?? []) {
    relationKeys.add(`${relation.collection}.${relation.field}`);
  }
}

async function createRelations(definition) {
  const { junction, parent, child, alias, sort } = definition;
  const parentField = `${parent}_id`;
  const childField = `${child}_id`;

  if (!relationKeys.has(`${junction}.${parentField}`)) {
    await api("/relations", {
      method: "POST",
      body: {
        collection: junction,
        field: parentField,
        related_collection: parent,
        meta: {
          one_field: alias,
          junction_field: childField,
          ...(sort ? { sort_field: "sort" } : {}),
        },
        schema: { on_delete: "CASCADE" },
      },
    });
    relationKeys.add(`${junction}.${parentField}`);
    log(`  relation ${junction}.${parentField} -> ${parent}: created`);
  } else {
    log(`  relation ${junction}.${parentField}: exists`);
  }

  if (!relationKeys.has(`${junction}.${childField}`)) {
    await api("/relations", {
      method: "POST",
      body: {
        collection: junction,
        field: childField,
        related_collection: child,
        meta: { junction_field: parentField },
        schema: { on_delete: "CASCADE" },
      },
    });
    relationKeys.add(`${junction}.${childField}`);
    log(`  relation ${junction}.${childField} -> ${child}: created`);
  } else {
    log(`  relation ${junction}.${childField}: exists`);
  }
}

const SEO_OPTIONS = {
  blog_posts: {
    titleTemplate: "{{title}}",
    descriptionTemplate: "{{description}}",
    showFocusKeyphrase: true,
    slugField: "slug",
    contentFields: ["body"],
    showSearchControls: true,
    showSitemap: true,
    defaultChangeFrequency: "weekly",
    defaultPriority: "0.5",
  },
  projects: {
    titleTemplate: "{{title}}",
    showFocusKeyphrase: true,
    slugField: "slug",
    contentFields: ["body"],
    showSearchControls: true,
    showSitemap: true,
    defaultChangeFrequency: "weekly",
    defaultPriority: "0.5",
  },
  stays: {
    titleTemplate: "{{title}}",
    descriptionTemplate: "{{summary}}",
    showFocusKeyphrase: true,
    slugField: "slug",
    contentFields: ["body"],
    showSearchControls: true,
    showSitemap: true,
    defaultChangeFrequency: "weekly",
    defaultPriority: "0.5",
  },
  globals: {
    titleTemplate: "{{site_name}}",
    descriptionTemplate: "{{site_description}}",
    showFocusKeyphrase: false,
    showSearchControls: false,
    showSitemap: false,
  },
};

async function configureSeo() {
  for (const [collection, options] of Object.entries(SEO_OPTIONS)) {
    await api(`/fields/${collection}/seo`, {
      method: "PATCH",
      body: { meta: { interface: "seo-interface", options, note: null } },
    });
    log(`  seo ${collection}: configured`);
  }
}

async function main() {
  log("Collections");
  for (const definition of collections) {
    await createCollection(definition);
  }

  log("Junctions");
  for (const definition of junctions) {
    await createJunction(definition);
  }

  log("Alias fields");
  for (const definition of junctions) {
    await createAlias(definition);
  }

  log("Relations");
  await loadRelations();
  for (const definition of junctions) {
    await createRelations(definition);
  }

  log("SEO fields");
  await configureSeo();

  log("Done.");
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
