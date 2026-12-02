/**
 * Creates a read-only Directus user for CI builds and writes its token to
 * .cache/directus/build-token (never printed).
 */

import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { api } from "./client.mjs";

const POLICY_NAME = "Build read-only";
const MCP_POLICY_NAME = "MCP Policy";
const USER_EMAIL = "build@giveback.guide";

const JUNCTIONS = [
  "blog_posts_tags",
  "blog_posts_authors",
  "blog_posts_related_projects",
  "blog_posts_related_stays",
  "projects_types",
  "projects_impact_areas",
  "stays_impact_areas",
];

const COLLECTIONS = [
  "blog_posts",
  "blog_tags",
  "authors",
  "projects",
  "stays",
  "impact_areas",
  "project_types",
  "globals",
  "redirects",
  "directus_collections",
  // Relations are silently omitted without read access to their junctions.
  ...JUNCTIONS,
];

async function ensurePolicy() {
  const result = await api(
    `/policies?limit=1&filter=${encodeURIComponent(
      JSON.stringify({ name: { _eq: POLICY_NAME } }),
    )}`,
  );
  const existing = result.data?.[0];
  if (existing) return existing.id;

  const created = await api("/policies", {
    method: "POST",
    body: {
      name: POLICY_NAME,
      description: "Read-only access for static site builds",
      admin_access: false,
      app_access: false,
    },
  });
  return created.data.id;
}

async function ensurePermissions(policyId, collections) {
  const current = await api(
    `/permissions?limit=-1&filter=${encodeURIComponent(
      JSON.stringify({ policy: { _eq: policyId } }),
    )}&fields=collection,action`,
  );
  const have = new Set(
    (current.data ?? []).map((row) => `${row.collection}:${row.action}`),
  );

  for (const collection of collections) {
    if (have.has(`${collection}:read`)) continue;
    await api("/permissions", {
      method: "POST",
      body: {
        policy: policyId,
        collection,
        action: "read",
        fields: ["*"],
        permissions: {},
        validation: {},
        presets: null,
      },
    });
    console.log(`  read ${collection}`);
  }
}

async function ensureUser(policyId) {
  const result = await api(
    `/users?limit=1&filter=${encodeURIComponent(
      JSON.stringify({ email: { _eq: USER_EMAIL } }),
    )}&fields=id,email,token`,
  );
  const existing = result.data?.[0];

  if (existing) {
    await api(`/users/${existing.id}`, {
      method: "PATCH",
      body: { status: "active" },
    });

    if (existing.token) return existing.token;

    console.log(
      "  existing token is not readable; leaving the stored token unchanged.",
    );
    return null;
  }

  const token = randomBytes(32).toString("hex");
  await api("/users", {
    method: "POST",
    body: {
      email: USER_EMAIL,
      first_name: "Build",
      last_name: "Token",
      status: "active",
      token,
      policies: [{ policy: policyId }],
    },
  });
  return token;
}

console.log("Build user");
const policyId = await ensurePolicy();
await ensurePermissions(policyId, COLLECTIONS);
const token = await ensureUser(policyId);

console.log("MCP policy junctions");
const mcp = await api(
  `/policies?limit=1&filter=${encodeURIComponent(
    JSON.stringify({ name: { _eq: MCP_POLICY_NAME } }),
  )}`,
);
if (mcp.data?.[0]) {
  await ensurePermissions(mcp.data[0].id, JUNCTIONS);
}

await mkdir(path.join(process.cwd(), ".cache", "directus"), { recursive: true });

if (token) {
  await writeFile(
    path.join(process.cwd(), ".cache", "directus", "build-token"),
    token,
  );
}

console.log(`Policy ${policyId}; build user ${USER_EMAIL} ready.`);
