#!/usr/bin/env node
/**
 * Access control for a human editor: three policies and one role.
 *
 * The goal is subtraction, not lockdown: everything an editor does not need
 * (Settings, taxonomies, blog, Flows, Users) is absent from the Studio because
 * it is not permitted, rather than present-but-disabled.
 *
 *   1. "Studio app access"  — app_access, comments, user names, notifications,
 *                             saved layouts. No admin access.
 *   2. "Listings editor"    — create/read/update/delete on projects, stays and
 *                             trips. The junctions need the same, because
 *                             Directus writes many-to-many assignments through
 *                             them: with read alone the item saves and the
 *                             relations silently fail.
 *   3. "Taxonomy read-only" — read on the five taxonomies so the relation
 *                             pickers work. They stay browse-only.
 *   4. "Locations editor" — add, edit and remove a location, without parent,
 *                             status or the derived path, so a new place waits
 *                             as a draft for the administrator.
 *
 * The role "Editor" is the lane a user is put in. This script does not create
 * the user; apply the role to the account in the Studio.
 *
 * Idempotent: policies and permissions are matched by name and by
 * (policy, collection, action), and updated in place. It never touches the
 * Administrator, Build read-only, MCP Policy or Public policies.
 *
 * Usage: node --env-file=.env scripts/directus/editor-access.mjs
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { api } from "./client.mjs";

const log = (message) => console.log(message);

const ROLE_NAME = "Editor";

const STUDIO_POLICY = "Studio app access";
const LISTINGS_POLICY = "Listings editor";
const TAXONOMY_POLICY = "Taxonomy read-only";
const LOCATIONS_POLICY = "Locations editor";
const LOCATIONS_POLICY_LEGACY = "Locations: add and remove";

const LISTINGS = ["projects", "stays", "trips"];

// Every many-to-many the three listing collections own.
const JUNCTIONS = [
  "projects_types",
  "projects_locations",
  "projects_impact_areas",
  "stays_types",
  "stays_locations",
  "stays_impact_areas",
  "stays_facilities",
  "trips_locations",
];

const TAXONOMIES = [
  "locations",
  "project_types",
  "impact_areas",
  "stay_types",
  "stay_facilities",
];

// ---------------------------------------------------------------------------
// Snapshot, so a change can be reasoned about afterwards
// ---------------------------------------------------------------------------

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const snapshotDir = path.join(process.cwd(), ".cache", "directus");
await mkdir(snapshotDir, { recursive: true });

const snapshot = {
  captured_at: new Date().toISOString(),
  roles: (await api("/roles?limit=-1&fields=id,name,description,policies.policy")).data,
  policies: (await api("/policies?limit=-1&fields=id,name,description,app_access,admin_access")).data,
  permissions: (await api("/permissions?limit=-1&fields=id,policy,collection,action,fields,permissions")).data,
  users: (await api("/users?limit=-1&fields=id,email,role.name")).data,
};

const snapshotPath = path.join(snapshotDir, `access-before-${stamp}.json`);
await writeFile(snapshotPath, JSON.stringify(snapshot, null, 2));
log(`Snapshot: ${path.relative(process.cwd(), snapshotPath)}`);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function collectionsExist(names) {
  const known = new Set(
    (await api("/collections?limit=-1&fields=collection")).data.map(
      (row) => row.collection,
    ),
  );
  const missing = names.filter((name) => !known.has(name));
  if (missing.length) {
    throw new Error(`Unknown collections: ${missing.join(", ")}`);
  }
}

async function ensurePolicy({ name, description, appAccess, adminAccess }) {
  const existing = (
    await api(
      `/policies?limit=1&fields=id,name,app_access,admin_access&filter=${encodeURIComponent(
        JSON.stringify({ name: { _eq: name } }),
      )}`,
    )
  ).data?.[0];

  if (existing) {
    if (
      existing.app_access !== appAccess ||
      existing.admin_access !== adminAccess
    ) {
      await api(`/policies/${existing.id}`, {
        method: "PATCH",
        body: { app_access: appAccess, admin_access: adminAccess },
      });
      log(`  ${name}: app/admin access updated`);
    }
    return existing.id;
  }

  const created = await api("/policies", {
    method: "POST",
    body: {
      name,
      description,
      icon: "badge",
      app_access: appAccess,
      admin_access: adminAccess,
    },
  });
  log(`  ${name}: created`);
  return created.data.id;
}

async function permissionsFor(policy) {
  return (
    await api(
      `/permissions?limit=-1&fields=id,collection,action,fields,permissions,validation&filter=${encodeURIComponent(
        JSON.stringify({ policy: { _eq: policy } }),
      )}`,
    )
  ).data ?? [];
}

async function ensurePermission(
  policy,
  existing,
  collection,
  action,
  { fields = ["*"], permissions = {} } = {},
) {
  const match = existing.find(
    (row) => row.collection === collection && row.action === action,
  );

  if (match) {
    const same =
      JSON.stringify(match.fields ?? []) === JSON.stringify(fields) &&
      JSON.stringify(match.permissions ?? {}) === JSON.stringify(permissions);
    if (same) return "unchanged";

    await api(`/permissions/${match.id}`, {
      method: "PATCH",
      body: { fields, permissions },
    });
    return "updated";
  }

  await api("/permissions", {
    method: "POST",
    body: {
      policy,
      collection,
      action,
      fields,
      permissions,
      validation: {},
      presets: null,
    },
  });
  return "created";
}

async function applyPermissionSet(policyId, entries) {
  // Re-read per policy so a second run finds what the first one wrote.
  const existing = await permissionsFor(policyId);
  for (const entry of entries) {
    const result = await ensurePermission(
      policyId,
      existing,
      entry.collection,
      entry.action,
      entry,
    );
    log(`    ${entry.action} ${entry.collection}: ${result}`);
  }
}

// ---------------------------------------------------------------------------
// 1. Studio app access
// ---------------------------------------------------------------------------

await collectionsExist([
  "directus_comments",
  "directus_users",
  "directus_notifications",
  "directus_presets",
  ...LISTINGS,
  ...JUNCTIONS,
  ...TAXONOMIES,
]);

log(`Policy: ${STUDIO_POLICY}`);
const studioPolicy = await ensurePolicy({
  name: STUDIO_POLICY,
  description:
    "Studio access without administration: comments, colleague names, notifications and saved layouts.",
  appAccess: true,
  adminAccess: false,
});

const OWN_COMMENTS = { user_created: { _eq: "$CURRENT_USER" } };

await applyPermissionSet(studioPolicy, [
  // Comments: readable by the team, editable only by their author.
  { collection: "directus_comments", action: "read" },
  { collection: "directus_comments", action: "create" },
  {
    collection: "directus_comments",
    action: "update",
    fields: ["comment", "user_updated"],
    permissions: OWN_COMMENTS,
  },
  {
    collection: "directus_comments",
    action: "delete",
    fields: ["*"],
    permissions: OWN_COMMENTS,
  },
  // Names and avatars in comment threads and revision lists. No email, no role.
  {
    collection: "directus_users",
    action: "read",
    fields: ["id", "first_name", "last_name", "avatar", "title"],
  },
  // The notification bell, and the new-location flow writes through it so the
  // notification is attributed to the editor who added the place.
  { collection: "directus_notifications", action: "read" },
  { collection: "directus_notifications", action: "update" },
  { collection: "directus_notifications", action: "create" },
  // Layouts and saved views; without these the Studio fails quietly on save.
  { collection: "directus_presets", action: "read" },
  {
    collection: "directus_presets",
    action: "create",
    permissions: { user: { _eq: "$CURRENT_USER" } },
  },
  {
    collection: "directus_presets",
    action: "update",
    permissions: { user: { _eq: "$CURRENT_USER" } },
  },
]);

// ---------------------------------------------------------------------------
// 2. Listings editor
// ---------------------------------------------------------------------------

log(`Policy: ${LISTINGS_POLICY}`);
const listingsPolicy = await ensurePolicy({
  name: LISTINGS_POLICY,
  description:
    "Add and edit projects, stays and trips, including their locations, types, impact areas and facilities. No delete.",
  appAccess: false,
  adminAccess: false,
});

await applyPermissionSet(listingsPolicy, [
  ...LISTINGS.flatMap((collection) =>
    ["read", "create", "update", "delete"].map((action) => ({
      collection,
      action,
    })),
  ),
  ...JUNCTIONS.flatMap((collection) =>
    ["read", "create", "update", "delete"].map((action) => ({
      collection,
      action,
    })),
  ),
]);

// ---------------------------------------------------------------------------
// 3. Taxonomy read-only
// ---------------------------------------------------------------------------

log(`Policy: ${TAXONOMY_POLICY}`);
const taxonomyPolicy = await ensurePolicy({
  name: TAXONOMY_POLICY,
  description:
    "Read-only taxonomies, so listing forms can offer locations, types, impact areas and facilities without allowing edits.",
  appAccess: false,
  adminAccess: false,
});

await applyPermissionSet(
  taxonomyPolicy,
  TAXONOMIES.map((collection) => ({ collection, action: "read" })),
);

// ---------------------------------------------------------------------------
// 4. Locations: add, edit and remove
// ---------------------------------------------------------------------------

// Rename in place if the earlier name is still there, so the role keeps one
// policy instead of gaining a duplicate.
const legacyPolicy = (
  await api(
    `/policies?limit=1&fields=id&filter=${encodeURIComponent(
      JSON.stringify({ name: { _eq: LOCATIONS_POLICY_LEGACY } }),
    )}`,
  )
).data?.[0];
if (legacyPolicy) {
  await api(`/policies/${legacyPolicy.id}`, {
    method: "PATCH",
    body: { name: LOCATIONS_POLICY },
  });
  log(`Policy: ${LOCATIONS_POLICY_LEGACY} renamed to ${LOCATIONS_POLICY}`);
}

log(`Policy: ${LOCATIONS_POLICY}`);
const locationsPolicy = await ensurePolicy({
  name: LOCATIONS_POLICY,
  description:
    "Add, edit and remove locations. Parent, status and the derived path stay with the administrator, so a new place arrives as a draft with no place in the tree yet.",
  appAccess: false,
  adminAccess: false,
});

// Where the place sits is a judgement call, and a published location gets a URL
// immediately. Both stay with the administrator, on create and on edit.
const LOCATION_EXCLUDED = new Set([
  "id",
  "parent",
  "status",
  "full_path",
  "children",
]);

const locationFields = (await api("/fields/locations?limit=-1&fields=field")).data
  .map((row) => row.field)
  .filter((name) => !LOCATION_EXCLUDED.has(name));

await applyPermissionSet(locationsPolicy, [
  { collection: "locations", action: "create", fields: locationFields },
  { collection: "locations", action: "update", fields: locationFields },
  { collection: "locations", action: "delete" },
]);
log(
  `    create and update with ${locationFields.length} fields (parent, status and path excluded)`,
);

// ---------------------------------------------------------------------------
// 5. Role
// ---------------------------------------------------------------------------

log(`Role: ${ROLE_NAME}`);
const policyIds = [
  studioPolicy,
  listingsPolicy,
  taxonomyPolicy,
  locationsPolicy,
].map((policy) => ({ policy }));

const existingRole = (
  await api(
    `/roles?limit=1&fields=id,name,policies.policy&filter=${encodeURIComponent(
      JSON.stringify({ name: { _eq: ROLE_NAME } }),
    )}`,
  )
).data?.[0];

let roleId;
if (existingRole) {
  roleId = existingRole.id;
  const current = (existingRole.policies ?? [])
    .map((row) => row.policy)
    .filter(Boolean)
    .sort();
  const next = policyIds.map((row) => row.policy).sort();
  if (JSON.stringify(current) === JSON.stringify(next)) {
    log("  policies: unchanged");
  } else {
    await api(`/roles/${roleId}`, {
      method: "PATCH",
      body: { policies: policyIds },
    });
    log("  policies: set to the editor policies");
  }
} else {
  const created = await api("/roles", {
    method: "POST",
    body: {
      name: ROLE_NAME,
      icon: "edit",
      description:
        "Human editors: listings and comments only. Studio access without administration.",
      policies: policyIds,
    },
  });
  roleId = created.data.id;
  log("  created");
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

log("");
log("Result");

for (const [policyId, name] of [
  [studioPolicy, STUDIO_POLICY],
  [listingsPolicy, LISTINGS_POLICY],
  [taxonomyPolicy, TAXONOMY_POLICY],
  [locationsPolicy, LOCATIONS_POLICY],
]) {
  const rows = (await permissionsFor(policyId)).sort((a, b) =>
    `${a.collection}:${a.action}`.localeCompare(`${b.collection}:${b.action}`),
  );
  const byCollection = new Map();
  for (const row of rows) {
    byCollection.set(row.collection, [
      ...(byCollection.get(row.collection) ?? []),
      row.action,
    ]);
  }
  log(`  ${name} (${rows.length} permissions)`);
  for (const [collection, actions] of [...byCollection].sort()) {
    log(`    ${collection}: ${actions.join(", ")}`);
  }
}

const role = (await api(`/roles/${roleId}?fields=id,name,policies.policy`)).data;
log(`  role ${role.name}: ${(role.policies ?? []).length} policies`);
