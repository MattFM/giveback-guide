#!/usr/bin/env node
/**
 * Stage 4c — permissions for the new collections, and field-level restrictions.
 *
 * Two things matter here:
 *
 * 1. The build token must be able to read every new collection and junction.
 *    A missing junction read is the silent failure that made the blog lose its
 *    tags and authors once: Directus simply omits the relation.
 *
 * 2. The editorial fields (internal notes, AI notes, outreach, last contacted)
 *    must not be readable by the build token or the MCP user. Directus enforces
 *    this through an explicit `fields` list on the permission, so the list is
 *    generated from the live schema rather than typed by hand.
 *
 * 3. The MCP user needs write access to the junctions, not just read. Directus
 *    writes a many-to-many assignment through the junction collection, so with
 *    read alone the item saves and the relations are silently dropped. It also
 *    needs to read comments, which are a second channel the editors use.
 *
 * Idempotent. Run after locations-schema.mjs and listings-schema.mjs.
 *
 * Usage: node --env-file=.env scripts/directus/stage4-permissions.mjs
 */

import { api } from "./client.mjs";

const log = (message) => console.log(message);

const INTERNAL_FIELDS = new Set(["internal_notes", "ai_notes", "outreach", "last_contacted"]);

const BUILD_POLICY = "Build read-only";
const MCP_POLICY = "MCP Policy";

const NEW_COLLECTIONS = [
  "locations",
  "stay_types",
  "projects_locations",
  "stays_locations",
  "stays_types",
  "stay_facilities",
  "stays_facilities",
  "blog_posts_locations",
  // Trips was pulled forward from Stage 8, so its junction lives here too. The
  // collection itself is handled with projects and stays below, where its
  // editorial fields are hidden; listing it here too would rewrite its fields
  // on every run.
  "trips_locations",
];

const EDITABLE = ["locations", "stay_types", "stay_facilities"];

// Edited with the editorial fields hidden, so their permissions carry an
// explicit field list and are handled separately, once, after the rest.
const FIELD_RESTRICTED = ["projects", "stays", "trips"];

// Every relation the content collections write through, including the blog's.
// Read is not enough: the junction row is created or removed on save.
const JUNCTIONS = [
  "blog_posts_authors",
  "blog_posts_locations",
  "blog_posts_related_projects",
  "blog_posts_related_stays",
  "blog_posts_tags",
  "projects_impact_areas",
  "projects_locations",
  "projects_types",
  "stays_facilities",
  "stays_impact_areas",
  "stays_locations",
  "stays_types",
  "trips_locations",
];

// Pre-existing gap found by the Stage 4 check: the MCP user could read the
// projects→types junction but not the taxonomy itself.
const MCP_READ_ONLY = ["project_types"];

const policies = (await api("/policies?limit=-1&fields=id,name")).data;
const policyId = (name) => {
  const match = policies.find((policy) => policy.name === name);
  if (!match) throw new Error(`Policy not found: ${name}`);
  return match.id;
};

const buildPolicy = policyId(BUILD_POLICY);
const mcpPolicy = policyId(MCP_POLICY);

/** Every real field of a collection except the editorial ones. */
async function readableFields(collection) {
  const fields = (await api(`/fields/${collection}`)).data ?? [];
  return fields
    .map((field) => field.field)
    .filter((name) => !INTERNAL_FIELDS.has(name));
}

async function permissionsFor(policy) {
  return (await api(`/permissions?limit=-1&filter[policy][_eq]=${policy}&fields=id,collection,action,fields`)).data ?? [];
}

async function ensurePermission(policy, collection, action, fields = ["*"]) {
  const existing = await permissionsFor(policy);
  const match = existing.find((permission) => permission.collection === collection && permission.action === action);

  if (match) {
    const current = JSON.stringify(match.fields ?? []);
    const next = JSON.stringify(fields);
    if (current === next) {
      log(`  ${action} ${collection}: unchanged`);
      return;
    }
    await api(`/permissions/${match.id}`, { method: "PATCH", body: { fields } });
    log(`  ${action} ${collection}: fields updated`);
    return;
  }

  await api("/permissions", {
    method: "POST",
    body: {
      policy,
      collection,
      action,
      fields,
      permissions: {},
      validation: {},
      presets: null,
    },
  });
  log(`  ${action} ${collection}: created`);
}

// ---------------------------------------------------------------------------
// Build token: read-only, and no editorial fields
// ---------------------------------------------------------------------------

log(`build token (${BUILD_POLICY})`);
for (const collection of NEW_COLLECTIONS) {
  await ensurePermission(buildPolicy, collection, "read");
}

for (const collection of FIELD_RESTRICTED) {
  const fields = await readableFields(collection);
  await ensurePermission(buildPolicy, collection, "read", fields);
  log(`    ${collection}: ${fields.length} readable fields (editorial fields hidden)`);
}

// ---------------------------------------------------------------------------
// MCP user: content editing, no editorial fields, no item deletes. Junction
// rows are the exception: they are how a relation is added or removed.
// ---------------------------------------------------------------------------

log(`MCP user (${MCP_POLICY})`);
for (const collection of EDITABLE) {
  await ensurePermission(mcpPolicy, collection, "read");
  await ensurePermission(mcpPolicy, collection, "create");
  await ensurePermission(mcpPolicy, collection, "update");
}
for (const collection of NEW_COLLECTIONS.filter(
  (name) =>
    !EDITABLE.includes(name) &&
    !FIELD_RESTRICTED.includes(name) &&
    !JUNCTIONS.includes(name),
)) {
  await ensurePermission(mcpPolicy, collection, "read");
}
for (const collection of MCP_READ_ONLY) {
  await ensurePermission(mcpPolicy, collection, "read");
}

for (const collection of JUNCTIONS) {
  for (const action of ["read", "create", "update", "delete"]) {
    await ensurePermission(mcpPolicy, collection, action);
  }
}

// Comments are a second channel the editors use; the agent should see them.
await ensurePermission(mcpPolicy, "directus_comments", "read");

for (const collection of FIELD_RESTRICTED) {
  const fields = await readableFields(collection);
  for (const action of ["read", "create", "update"]) {
    await ensurePermission(mcpPolicy, collection, action, fields);
  }
  log(`    ${collection}: editorial fields hidden from read/create/update`);
}

log("Done.");
