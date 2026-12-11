/**
 * Field builders shared by the Stage 4 schema scripts.
 *
 * Deliberately a copy of the shape used by scripts/directus/schema.mjs rather
 * than an import: that script is the record of how the pilot was built, and
 * refactoring it to export helpers risks changing history for no gain.
 */

export const pk = () => ({
  field: "id",
  type: "integer",
  meta: { hidden: true, interface: "input", readonly: true },
  schema: { is_primary_key: true, has_auto_increment: true },
});

export const str = (field, meta = {}, schema = {}) => ({
  field,
  type: "string",
  meta: { interface: "input", ...meta },
  schema,
});

export const text = (field, meta = {}) => ({
  field,
  type: "text",
  meta: { interface: "input-multiline", ...meta },
  schema: {},
});

export const rich = (field, meta = {}) => ({
  field,
  type: "text",
  meta: { interface: "input-rich-text-html", ...meta },
  schema: {},
});

export const json = (field, meta = {}) => ({
  field,
  type: "json",
  meta: { interface: "input-code", options: { language: "json" }, ...meta },
  schema: {},
});

/** JSON array edited as a tag list. */
export const tags = (field, meta = {}) => ({
  field,
  type: "json",
  meta: { interface: "tags", special: ["cast-json"], ...meta },
  schema: {},
});

export const bool = (field, meta = {}) => ({
  field,
  type: "boolean",
  meta: { interface: "boolean", width: "half", ...meta },
  schema: { default_value: false },
});

export const timestamp = (field, meta = {}) => ({
  field,
  type: "timestamp",
  meta: { interface: "datetime", width: "half", ...meta },
  schema: {},
});

export const date = (field, meta = {}) => ({
  field,
  type: "date",
  meta: { interface: "datetime", width: "half", ...meta },
  schema: {},
});

export const integer = (field, meta = {}, schema = {}) => ({
  field,
  type: "integer",
  meta: { interface: "input", ...meta },
  schema,
});

export const float = (field, meta = {}) => ({
  field,
  type: "float",
  meta: { interface: "input", width: "half", ...meta },
  schema: {},
});

export const status = (field = "status", choices, meta = {}) => ({
  field,
  type: "string",
  meta: {
    interface: "select-dropdown",
    width: "half",
    display: "labels",
    options: { choices, allowNone: false, allowOther: false },
    ...meta,
  },
  schema: { default_value: choices[0]?.value ?? "draft" },
});

export const seo = (meta = {}) => ({
  field: "seo",
  type: "json",
  meta: { interface: "seo-interface", options: {}, width: "full", ...meta },
  schema: {},
});

/** A raw group container, used inside the tabs group. */
export const rawGroup = (field, sort, meta = {}) => ({
  field,
  type: "alias",
  meta: { special: ["alias", "group", "no-data"], interface: "group-raw", sort, ...meta },
  schema: null,
});

/**
 * The tab container. A `rawGroup` here renders the child groups flat instead of
 * as tabs, which is silent and easy to miss.
 */
export const groupTabs = (sort = 1) => ({
  field: "tabs",
  type: "alias",
  meta: {
    interface: "group-tabs",
    special: ["alias", "group", "no-data"],
    options: { fillWidth: true },
    width: "full",
    sort,
  },
  schema: null,
});

/** A many-to-one integer column (the relation is created separately). */
export const m2oColumn = (field, meta = {}) => ({
  field,
  type: "integer",
  meta: { interface: "select-dropdown-m2o", special: ["m2o"], ...meta },
  schema: {},
});

export const listM2M = (field, template, meta = {}) => ({
  field,
  type: "alias",
  meta: {
    special: ["m2m"],
    interface: "list-m2m",
    options: { template },
    width: "full",
    ...meta,
  },
  schema: null,
});

export const listO2M = (field, template, meta = {}) => ({
  field,
  type: "alias",
  meta: {
    special: ["o2m"],
    interface: "list-o2m",
    options: { template },
    width: "full",
    ...meta,
  },
  schema: null,
});
