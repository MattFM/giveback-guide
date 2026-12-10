#!/usr/bin/env node
/**
 * Generate `dist/_redirects` after the site is built.
 *
 * Post-build, not pre-build, because the authority on what exists is the built
 * output. That means a place that gains a page this month redirects to it, and a
 * place that loses one gets a tombstone — both without anyone editing a list by
 * hand.
 *
 * Three sources of redirects:
 *
 *   1. `public/_redirects` — hand-written rules, copied through untouched.
 *   2. `data/legacy-hub-urls.json` — the 585 country/locale hubs that existed
 *      before the locations migration.
 *   3. `data/retired-location-paths.json` — location pages that have been built
 *      at some point and no longer are. Updated here when a page disappears.
 *
 * Every target is resolved against the pages that were actually built, so a rule
 * can never point at a 404. Rules are exact paths, never wildcards: Cloudflare
 * counts everything after the first wildcard against a 100-rule budget and
 * silently drops the rest of the file.
 *
 * Usage: node scripts/migration/build-redirects.mjs
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const dist = path.join(root, "dist");

if (!existsSync(dist)) {
  console.error("dist/ not found — run the build first.");
  process.exit(1);
}

const readJson = (file, fallback) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
};

// `urls` maps every old hub URL to the location path it belongs to. It was
// resolved once, when the locations tree was built, so the build does not depend
// on `.cache` being present (it is not, in CI).
const legacy = readJson(path.join(root, "data", "legacy-hub-urls.json"), { urls: {} });
const retired = readJson(path.join(root, "data", "retired-location-paths.json"), { paths: [] });

// ---- what exists now -------------------------------------------------------

const built = new Set();
const walk = (dir, prefix) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const next = `${prefix}${prefix ? "/" : ""}${entry.name}`;
    if (existsSync(path.join(dir, entry.name, "index.html"))) built.add(next);
    walk(path.join(dir, entry.name), next);
  }
};
walk(path.join(dist, "locations"), "");

/** The nearest built page at or above a place. */
function nearestOverview(candidate) {
  let current = candidate ?? "";
  while (current) {
    if (built.has(current)) return `/locations/${current}/`;
    current = current.includes("/") ? current.slice(0, current.lastIndexOf("/")) : "";
  }
  return "/locations/";
}

/**
 * Prefer the type-specific list at the deepest ancestor that has one, so
 * /projects/france/lille/ lands on /locations/france/projects/ rather than the
 * France overview.
 */
function nearestForType(candidate, type) {
  let current = candidate ?? "";
  while (current) {
    if (built.has(`${current}/${type}`)) return `/locations/${current}/${type}/`;
    if (built.has(current)) return `/locations/${current}/`;
    current = current.includes("/") ? current.slice(0, current.lastIndexOf("/")) : "";
  }
  return "/locations/";
}

// ---- assemble --------------------------------------------------------------

const rules = new Map();
const legacyEntries = Array.isArray(legacy.urls)
  ? legacy.urls.map((url) => [url, null])
  : Object.entries(legacy.urls ?? {});

for (const [pathname, locationPath] of legacyEntries) {
  const type = pathname.startsWith("/stays/") ? "stays" : "projects";
  // The "Dutch Caribbean" grouping was never a place, so it goes to the index
  // rather than 404ing.
  rules.set(pathname, locationPath ? nearestForType(locationPath, type) : "/locations/");
}

// Tombstones: a location page that used to exist and no longer does.
const retiredSet = new Set(retired.paths ?? []);
const removed = [...retiredSet].filter((locationPath) => !built.has(locationPath));
for (const locationPath of removed) {
  rules.set(`/locations/${locationPath}/`, nearestOverview(locationPath.split("/").slice(0, -1).join("/")));
}

// A rule must never shadow a real page.
for (const source of [...rules.keys()]) {
  const file = path.join(dist, source.slice(1), "index.html");
  if (existsSync(file)) rules.delete(source);
}

const generated = [...rules.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([from, to]) => `${from} ${to} 301`);

// ---- write -----------------------------------------------------------------

// Cloudflare counts every rule after the first wildcard against a 100-rule
// dynamic budget and silently drops the rest. So exact rules must come first and
// wildcards last, whatever order the hand-written file uses.
const isDynamic = (line) => {
  const source = line.trim().split(/\s+/)[0] ?? "";
  return source.includes("*") || /:[A-Za-z]/.test(source);
};

const handLines = readFileSync(path.join(root, "public", "_redirects"), "utf8").trimEnd().split("\n");
const handStatic = handLines.filter((line) => !line.trim() || line.trim().startsWith("#") || !isDynamic(line));
const handDynamic = handLines.filter((line) => line.trim() && !line.trim().startsWith("#") && isDynamic(line));

writeFileSync(
  path.join(dist, "_redirects"),
  [
    handStatic.join("\n"),
    "",
    "# BEGIN generated — do not edit by hand",
    ...generated,
    "# END generated",
    "",
    ...(handDynamic.length > 0 ? ["# Wildcard rules last: Cloudflare counts everything after the first one against a 100-rule budget.", ...handDynamic] : []),
    "",
  ].join("\n"),
);

// Record every page that exists now, so a future disappearance is detectable.
const added = [...built].filter((locationPath) => !retiredSet.has(locationPath));
if (added.length > 0) {
  for (const locationPath of added) retiredSet.add(locationPath);
  writeFileSync(
    path.join(root, "data", "retired-location-paths.json"),
    JSON.stringify(
      {
        note: "Location page paths that have been built at some point. Any that no longer build get a redirect. Committed so a removal is not forgotten between deploys.",
        paths: [...retiredSet].sort(),
      },
      null,
      2,
    ) + "\n",
  );
}

console.log(`location pages built: ${built.size}`);
console.log(`redirects: ${generated.length} (${legacyEntries.length} legacy hubs, ${removed.length} retired)`);
if (removed.length > 0) {
  console.log("\nThese location pages no longer exist and now redirect upward:");
  for (const locationPath of removed) console.log(`  /locations/${locationPath}/`);
  console.log("\ndata/retired-location-paths.json was updated — commit it.");
}
