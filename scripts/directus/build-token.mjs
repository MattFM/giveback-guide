/**
 * Creates a read-only Directus user for CI builds and writes its token to
 * .cache/directus/build-token (never printed).
 */

import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { api } from "./client.mjs";

const POLICY_NAME = "Build read-only";
const USER_EMAIL = "build@giveback.guide";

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

async function ensurePermissions(policyId) {
  const current = await api(
    `/permissions?limit=-1&filter=${encodeURIComponent(
      JSON.stringify({ policy: { _eq: policyId } }),
    )}&fields=collection,action`,
  );
  const have = new Set(
    (current.data ?? []).map((row) => `${row.collection}:${row.action}`),
  );

  for (const collection of COLLECTIONS) {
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
    const token = existing.token || randomBytes(32).toString("hex");
    await api(`/users/${existing.id}`, {
      method: "PATCH",
      body: { token, status: "active" },
    });
    return token;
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
await ensurePermissions(policyId);
const token = await ensureUser(policyId);

await mkdir(path.join(process.cwd(), ".cache", "directus"), { recursive: true });
await writeFile(
  path.join(process.cwd(), ".cache", "directus", "build-token"),
  token,
);

console.log(`Policy ${policyId}; token written for ${USER_EMAIL}.`);
