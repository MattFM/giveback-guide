#!/usr/bin/env node
/**
 * Stage 0 — snapshot the Directus schema and permissions.
 *
 * Read-only. Writes one JSON file per endpoint into
 * docs/migration-snapshots/<date>/directus/ plus a manifest with counts and a
 * SHA-256 per file, so a later change can be diffed rather than eyeballed.
 *
 * Deliberately excluded: directus_users, directus_sessions, directus_access and
 * anything else that carries personal data or session material. Roles, policies
 * and permissions are included because they are the thing that silently breaks
 * a build.
 *
 * Usage: node --env-file=.env scripts/migration/snapshot-directus.mjs [date]
 */

import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const base = (process.env.DIRECTUS_URL || "").replace(/\/+$/, "");
const token = process.env.DIRECTUS_TOKEN || "";
if (!base || !token) {
  console.error("Missing DIRECTUS_URL or DIRECTUS_TOKEN.");
  process.exit(1);
}

const date =
  process.argv[2] ?? new Date().toISOString().slice(0, 10);
const outDir = path.join(
  process.cwd(),
  "docs",
  "migration-snapshots",
  date,
  "directus",
);

async function api(endpoint) {
  const response = await fetch(`${base}${endpoint}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${endpoint} -> ${response.status} ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

/** Sorted, stable JSON so two snapshots diff cleanly. */
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, stable(value[key])]),
    );
  }
  return value;
}

const ENDPOINTS = [
  ["collections", "/collections"],
  ["relations", "/relations"],
  ["permissions", "/permissions?limit=-1"],
  ["policies", "/policies?limit=-1"],
  ["roles", "/roles?limit=-1"],
  ["flows", "/flows?limit=-1"],
  ["operations", "/operations?limit=-1"],
  ["fields", "/fields?limit=-1"],
];

await mkdir(outDir, { recursive: true });

const manifest = {
  capturedAt: new Date().toISOString(),
  directusUrl: base,
  directusVersion: null,
  files: [],
};

try {
  const info = await api("/server/info");
  manifest.directusVersion = info?.data?.version ?? null;
} catch (error) {
  manifest.directusVersion = `unavailable: ${error.message}`;
}

for (const [name, endpoint] of ENDPOINTS) {
  const payload = await api(endpoint);
  const body = JSON.stringify(stable(payload), null, 2);
  const file = `${name}.json`;
  await writeFile(path.join(outDir, file), body + "\n", "utf8");
  manifest.files.push({
    file,
    endpoint,
    bytes: Buffer.byteLength(body),
    sha256: createHash("sha256").update(body).digest("hex"),
    rows: Array.isArray(payload?.data) ? payload.data.length : null,
  });
  console.log(`  ${file.padEnd(20)} ${manifest.files.at(-1).rows ?? "-"} rows, ${manifest.files.at(-1).bytes} bytes`);
}

// Content row counts, so a later snapshot can show what moved.
const counts = {};
const collections = (await api("/collections")).data
  .map((c) => c.collection)
  .filter((name) => !name.startsWith("directus_"))
  .sort();
for (const collection of collections) {
  try {
    const result = await api(
      `/items/${encodeURIComponent(collection)}?limit=1&meta=filter_count`,
    );
    counts[collection] = result?.meta?.filter_count ?? 0;
  } catch (error) {
    counts[collection] = `error: ${error.message.slice(0, 60)}`;
  }
}
await writeFile(
  path.join(outDir, "item-counts.json"),
  JSON.stringify(stable(counts), null, 2) + "\n",
  "utf8",
);
manifest.itemCounts = counts;

await writeFile(
  path.join(outDir, "manifest.json"),
  JSON.stringify(manifest, null, 2) + "\n",
  "utf8",
);

console.log(`\nWrote ${manifest.files.length + 2} files to ${outDir}`);
