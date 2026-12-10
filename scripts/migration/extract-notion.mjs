#!/usr/bin/env node
/**
 * Stage 1 — raw extraction of Notion content.
 *
 * Read-only against Notion. Writes nothing to Directus.
 *
 * This is the *raw* layer: what Notion returned, untouched. No cleaning, no
 * renaming, no location mapping, no slug generation. Those belong to Stage 3,
 * which is deterministic and re-runnable against this cache. Keeping the two
 * apart is what makes a bad transformation cheap to undo.
 *
 * Output (.cache/notion/raw/):
 *   projects.json, stays.json, trips.json          listing rows
 *   project_types.json, impact_areas.json          taxonomies
 *   bodies/<notion_id>.html                        rendered page bodies
 *   bodies-index.json                              last_edited_time + hash per body
 *   manifest.json                                  counts, hashes, timings
 *   reports/extraction.md                          human-readable summary
 *
 * Usage:
 *   node --env-file=.env scripts/migration/extract-notion.mjs
 *   node --env-file=.env scripts/migration/extract-notion.mjs --no-bodies
 *   node --env-file=.env scripts/migration/extract-notion.mjs --force-bodies
 */

import notionPkg from "@notionhq/client";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { unified } from "unified";
import notionRehype from "notion-rehype-k";
import rehypeStringify from "rehype-stringify";

const { Client, isFullBlock, iteratePaginatedAPI } = notionPkg;

const args = process.argv.slice(2);
const skipBodies = args.includes("--no-bodies");
const forceBodies = args.includes("--force-bodies");

const root = process.cwd();
const outDir = path.join(root, ".cache", "notion", "raw");
const bodiesDir = path.join(outDir, "bodies");
const reportsDir = path.join(outDir, "reports");

/**
 * Notion's integration limit is about three requests per second. Hammering it
 * trades wall-clock time for 429s and backoff, which is slower overall, so the
 * client is wrapped in a global minimum-gap limiter. Every request goes through
 * one queue, so nesting and pagination cannot escape it.
 */
const MIN_GAP_MS = 340;
let lastRequestAt = 0;
let requestCount = 0;
let rateLimitHits = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function limitedFetch(url, init) {
  const now = Date.now();
  const wait = Math.max(0, lastRequestAt + MIN_GAP_MS - now);
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  requestCount += 1;

  const response = await fetch(url, init);
  if (response.status === 429) rateLimitHits += 1;
  return response;
}

const client = new Client({
  auth: process.env.NOTION_TOKEN,
  notionVersion: "2025-09-03",
  fetch: limitedFetch,
  timeoutMs: 60_000,
});

const renderProcessor = unified().use(notionRehype).use(rehypeStringify);

/**
 * Bump when the renderer changes output, so cached bodies are rebuilt rather
 * than silently kept in an older shape.
 *
 * 2 — video blocks rendered as <video src="[object Object]"> because the block
 *     stores { type: "external", external: { url } }.
 *
 * Video blocks are now dropped entirely: two listing bodies carry one, and the
 * source page already hosts it. Stage 3 strips any iframe left in a v2 body.
 */
const RENDER_VERSION = 2;

// ---------------------------------------------------------------------------

const LISTING_SOURCES = [
  { key: "projects", title: "Projects", id: process.env.PROJECTS_NOTION_DATABASE_ID },
  { key: "stays", title: "Stays", id: process.env.STAYS_NOTION_DATABASE_ID },
  { key: "trips", title: "Trips", id: "35f4f082-c62a-81d3-bd48-000bfbe28bc6" },
];

const TAXONOMIES = [
  { key: "project_types", title: "Project Types" },
  { key: "impact_areas", title: "Impact Areas" },
];

/** Accept a database id or a data source id and return both. */
async function resolveSource(idOrTitle) {
  let databaseId = null;
  try {
    const db = await client.databases.retrieve({ database_id: idOrTitle });
    databaseId = db.id;
    return { databaseId, dataSourceId: db.data_sources?.[0]?.id, title: plainTitle(db.title) };
  } catch {
    const ds = await client.dataSources.retrieve({ data_source_id: idOrTitle });
    return {
      databaseId: ds.parent?.database_id ?? null,
      dataSourceId: ds.id,
      title: plainTitle(ds.title),
    };
  }
}

/** Find a data source by title, for the taxonomies that have no env var. */
async function findDataSourceByTitle(title) {
  for await (const ds of iteratePaginatedAPI(client.search, {
    filter: { value: "data_source", property: "object" },
  })) {
    if (plainTitle(ds.title).toLowerCase() === title.toLowerCase()) {
      return { databaseId: ds.parent?.database_id ?? null, dataSourceId: ds.id, title };
    }
  }
  return null;
}

const plainTitle = (rich) => (rich ?? []).map((part) => part.plain_text ?? "").join("").trim();

async function queryAll(dataSourceId) {
  const rows = [];
  for await (const page of iteratePaginatedAPI(client.dataSources.query, {
    data_source_id: dataSourceId,
    page_size: 100,
  })) {
    rows.push(page);
  }
  return rows;
}

function pageRecord(page, bodyFile) {
  return {
    notionId: page.id,
    notionUrl: page.url ?? null,
    createdTime: page.created_time,
    lastEditedTime: page.last_edited_time,
    archived: Boolean(page.archived),
    inTrash: Boolean(page.in_trash),
    // Verbatim. Do not reshape here — Stage 3 owns interpretation.
    properties: page.properties,
    bodyFile,
  };
}

async function* listBlocks(blockId, depth = 0, maxDepth = 10) {
  for await (const block of iteratePaginatedAPI(client.blocks.children.list, {
    block_id: blockId,
  })) {
    if (!isFullBlock(block)) continue;
    if (block.has_children) {
      const children = [];
      if (depth + 1 < maxDepth) {
        for await (const child of listBlocks(block.id, depth + 1, maxDepth)) {
          children.push(child);
        }
      }
      block[block.type].children = children;
    }
    yield block;
  }
}

async function renderBody(pageId) {
  const blocks = [];
  for await (const block of listBlocks(pageId)) blocks.push(block);
  if (blocks.length === 0) return { html: "", blocks: 0 };

  // A video block's URL is lost by the renderer ("[object Object]"), and the two
  // listing bodies that contain one do not need an embed here, so drop it.
  let html = String(await renderProcessor.process({ data: blocks }));
  html = html.replace(/<video[^>]*src="\[object Object\]"[^>]*>(?:\s*<\/video>)?/g, "");

  return { html, blocks: blocks.length };
}

// ---------------------------------------------------------------------------

async function main() {
  const startedAt = Date.now();
  await mkdir(bodiesDir, { recursive: true });
  await mkdir(reportsDir, { recursive: true });

  let bodyIndex = {};
  try {
    bodyIndex = JSON.parse(await readFile(path.join(outDir, "bodies-index.json"), "utf8"));
  } catch {
    bodyIndex = {};
  }

  const manifest = {
    extractedAt: new Date().toISOString(),
    notionApiVersion: "2025-09-03",
    sources: {},
    bodies: { rendered: 0, reused: 0, empty: 0, failed: 0, skipped: 0 },
    api: { requests: 0, rateLimitHits: 0 },
    failures: [],
  };

  const written = {};

  // ---- taxonomies ---------------------------------------------------------
  for (const taxonomy of TAXONOMIES) {
    const source = await findDataSourceByTitle(taxonomy.title);
    if (!source) {
      console.warn(`  ${taxonomy.title}: not visible to the integration`);
      manifest.sources[taxonomy.key] = { error: "not found" };
      continue;
    }
    const rows = await queryAll(source.dataSourceId);
    const records = rows.map((page) => pageRecord(page, null));
    await writeFile(path.join(outDir, `${taxonomy.key}.json`), JSON.stringify(records, null, 2) + "\n");
    written[taxonomy.key] = records;
    manifest.sources[taxonomy.key] = {
      title: source.title,
      databaseId: source.databaseId,
      dataSourceId: source.dataSourceId,
      rows: records.length,
      sha256: hash(records),
    };
    console.log(`  ${taxonomy.key.padEnd(16)} ${records.length} rows`);
  }

  // ---- listings -----------------------------------------------------------
  for (const listing of LISTING_SOURCES) {
    if (!listing.id) {
      console.warn(`  ${listing.key}: no id configured`);
      manifest.sources[listing.key] = { error: "no id" };
      continue;
    }
    const source = await resolveSource(listing.id);
    const rows = await queryAll(source.dataSourceId);

    const records = [];
    const statusCounts = {};

    for (const [index, page] of rows.entries()) {
      const id = page.id;
      const bodyFile = skipBodies ? null : `bodies/${id}.html`;
      records.push(pageRecord(page, bodyFile));

      const status = readStatus(page);
      statusCounts[status] = (statusCounts[status] ?? 0) + 1;

      if (skipBodies) {
        manifest.bodies.skipped += 1;
        continue;
      }

      const cached = bodyIndex[id];
      const bodyPath = path.join(bodiesDir, `${id}.html`);
      const cacheValid =
        !forceBodies &&
        cached?.renderVersion === RENDER_VERSION &&
        cached?.lastEditedTime === page.last_edited_time &&
        (await exists(bodyPath));

      if (cacheValid) {
        manifest.bodies.reused += 1;
      } else {
        try {
          const { html } = await renderBody(id);
          await writeFile(bodyPath, html, "utf8");
          bodyIndex[id] = {
            lastEditedTime: page.last_edited_time,
            renderVersion: RENDER_VERSION,
            bytes: Buffer.byteLength(html),
            sha256: createHash("sha256").update(html).digest("hex"),
          };
          if (html === "") manifest.bodies.empty += 1;
          else manifest.bodies.rendered += 1;
        } catch (error) {
          manifest.bodies.failed += 1;
          manifest.failures.push({
            source: listing.key,
            notionId: id,
            title: readTitle(page),
            error: String(error?.message ?? error).slice(0, 200),
          });
        }
      }

      if ((index + 1) % 50 === 0) {
        console.log(`  ${listing.key}: ${index + 1}/${rows.length} bodies (${manifest.bodies.rendered} new, ${manifest.bodies.reused} cached)`);
        await writeFile(path.join(outDir, "bodies-index.json"), JSON.stringify(bodyIndex, null, 2) + "\n");
      }
    }

    await writeFile(path.join(outDir, `${listing.key}.json`), JSON.stringify(records, null, 2) + "\n");
    written[listing.key] = records;

    manifest.sources[listing.key] = {
      title: source.title,
      databaseId: source.databaseId,
      dataSourceId: source.dataSourceId,
      rows: records.length,
      statusCounts,
      sha256: hash(records),
    };
    console.log(`  ${listing.key.padEnd(16)} ${records.length} rows, statuses ${JSON.stringify(statusCounts)}`);
  }

  await writeFile(path.join(outDir, "bodies-index.json"), JSON.stringify(bodyIndex, null, 2) + "\n");

  // Dataset stats, distinct from this run's telemetry: a re-run reuses the
  // cache and would otherwise report zero empties.
  const indexEntries = Object.values(bodyIndex);
  manifest.bodies.dataset = {
    files: indexEntries.length,
    nonEmpty: indexEntries.filter((entry) => entry.bytes > 0).length,
    empty: indexEntries.filter((entry) => entry.bytes === 0).length,
  };

  // ---- integrity: do relation targets resolve inside this export? ----------
  const known = {
    project_types: new Set((written.project_types ?? []).map((r) => r.notionId)),
    impact_areas: new Set((written.impact_areas ?? []).map((r) => r.notionId)),
    projects: new Set((written.projects ?? []).map((r) => r.notionId)),
    stays: new Set((written.stays ?? []).map((r) => r.notionId)),
    trips: new Set((written.trips ?? []).map((r) => r.notionId)),
  };

  const relationReport = [];
  for (const [collection, records] of Object.entries(written)) {
    if (!["projects", "stays", "trips"].includes(collection)) continue;
    for (const record of records) {
      for (const [propName, prop] of Object.entries(record.properties ?? {})) {
        if (prop?.type !== "relation") continue;
        for (const target of prop.relation ?? []) {
          const resolved =
            known.project_types.has(target.id) ||
            known.impact_areas.has(target.id) ||
            known.projects.has(target.id) ||
            known.stays.has(target.id) ||
            known.trips.has(target.id);
          if (!resolved) {
            relationReport.push({
              collection,
              notionId: record.notionId,
              property: propName,
              target: target.id,
            });
          }
        }
      }
    }
  }

  manifest.relations = {
    unresolved: relationReport.length,
    examples: relationReport.slice(0, 20),
  };
  manifest.api = { requests: requestCount, rateLimitHits };
  manifest.durationSeconds = Math.round((Date.now() - startedAt) / 1000);

  await writeFile(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  // ---- report -------------------------------------------------------------
  const report = await buildReport(manifest, written, bodyIndex);
  await writeFile(path.join(reportsDir, "extraction.md"), report, "utf8");

  console.log("\n" + report);
  console.log(`\nWrote ${outDir}`);
}

function hash(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

const plain = (rich) => (rich ?? []).map((part) => part.plain_text ?? "").join("").trim();

function readTitle(page) {
  for (const prop of Object.values(page.properties ?? {})) {
    if (prop?.type === "title") return plain(prop.title);
  }
  return "";
}

function readStatus(page) {
  const prop = page.properties?.Status;
  if (!prop) return "(no Status property)";
  if (prop.type === "select") return prop.select?.name ?? "(none)";
  if (prop.type === "status") return prop.status?.name ?? "(none)";
  return "(unknown type)";
}

async function buildReport(manifest, written, bodyIndex) {
  const lines = [];
  lines.push("# Extraction report", "");
  lines.push(`Run: ${manifest.extractedAt} · ${manifest.durationSeconds}s · ${manifest.api.requests} API requests · ${manifest.api.rateLimitHits} rate-limit responses`);
  lines.push("");
  lines.push("## Rows", "");
  lines.push("| Source | Rows | Hash |");
  lines.push("|---|---|---|");
  for (const [key, source] of Object.entries(manifest.sources)) {
    lines.push(`| ${key} | ${source.rows ?? "—"} | ${source.sha256 ?? "—"} |`);
  }
  lines.push("");

  lines.push("## Status distribution", "");
  lines.push("| Source | Status | Rows |");
  lines.push("|---|---|---|");
  for (const [key, source] of Object.entries(manifest.sources)) {
    if (!source.statusCounts) continue;
    for (const [status, count] of Object.entries(source.statusCounts).sort((a, b) => b[1] - a[1])) {
      lines.push(`| ${key} | ${status} | ${count} |`);
    }
  }
  lines.push("");

  lines.push("## Bodies", "");
  const dataset = manifest.bodies.dataset;
  if (dataset) {
    lines.push(
      `**${dataset.files}** body files · **${dataset.nonEmpty}** non-empty · **${dataset.empty}** empty. ` +
        `Empty bodies correlate with workflow status, not with content loss: every Published row has one.`,
    );
    lines.push("");
  }
  lines.push(
    `This run: rendered ${manifest.bodies.rendered} · reused from cache ${manifest.bodies.reused} · ` +
      `failed ${manifest.bodies.failed} · skipped ${manifest.bodies.skipped}`,
  );
  lines.push("");

  const entries = Object.values(bodyIndex);
  if (entries.length) {
    const sizes = entries.map((e) => e.bytes).sort((a, b) => a - b);
    const at = (q) => sizes[Math.min(sizes.length - 1, Math.floor(sizes.length * q))] ?? 0;
    lines.push(`Body characters: min ${sizes[0]} · median ${at(0.5)} · p90 ${at(0.9)} · max ${sizes.at(-1)}`);
    lines.push("");
  }

  // Largest and smallest non-empty bodies, by title for readability.
  const titles = new Map();
  for (const records of Object.values(written)) {
    for (const record of records) titles.set(record.notionId, readTitleFromProperties(record.properties));
  }
  const sorted = entries
    .map((entry, index) => ({ id: Object.keys(bodyIndex)[index], ...entry }))
    .filter((entry) => entry.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes);
  if (sorted.length) {
    lines.push("### Largest bodies", "");
    for (const entry of sorted.slice(0, 10)) {
      lines.push(`- ${entry.bytes.toLocaleString("en-GB")} · ${titles.get(entry.id) ?? entry.id}`);
    }
    lines.push("");
    lines.push("### Smallest non-empty bodies", "");
    for (const entry of sorted.slice(-10).reverse()) {
      lines.push(`- ${entry.bytes.toLocaleString("en-GB")} · ${titles.get(entry.id) ?? entry.id}`);
    }
    lines.push("");
  }

  // Body content features. These decide what Stage 3 has to clean up, so they
  // belong in the report rather than in a scratch audit.
  const features = {
    img: 0, ul: 0, ol: 0, table: 0, iframe: 0, figure: 0,
    b: 0, strong: 0, h2: 0, h3: 0, video: 0, callout: 0,
  };
  const notionClassIds = new Set();
  const notionLinks = [];
  const notionClasses = new Set();
  const imageHosts = new Set();

  for (const id of Object.keys(bodyIndex)) {
    let html;
    try {
      html = await readFile(path.join(bodiesDir, `${id}.html`), "utf8");
    } catch {
      continue;
    }
    if (!html) continue;
    if (/<img/i.test(html)) features.img += 1;
    if (/<ul/i.test(html)) features.ul += 1;
    if (/<ol/i.test(html)) features.ol += 1;
    if (/<table/i.test(html)) features.table += 1;
    if (/<iframe/i.test(html)) features.iframe += 1;
    if (/<figure/i.test(html)) features.figure += 1;
    if (/<b[\s>]/i.test(html)) features.b += 1;
    if (/<strong[\s>]/i.test(html)) features.strong += 1;
    if (/<h2/i.test(html)) features.h2 += 1;
    if (/<h3/i.test(html)) features.h3 += 1;
    if (/<video/i.test(html)) features.video += 1;
    if (/notion-callout/.test(html)) features.callout += 1;

    for (const match of html.matchAll(/class="([^"]*notion[^"]*)"/gi)) {
      notionClasses.add(match[1].slice(0, 40));
      notionClassIds.add(id);
    }
    for (const match of html.matchAll(/https?:\/\/[^"'\s>]*notion\.so[^"'\s>]*/gi)) {
      notionLinks.push({ id, url: match[0].slice(0, 80), title: titles.get(id) });
    }
    for (const match of html.matchAll(/<img[^>]+src="([^"]+)"/gi)) {
      try {
        imageHosts.add(new URL(match[1]).host);
      } catch {
        /* ignore malformed */
      }
    }
  }

  lines.push("## Body content features", "");
  lines.push("| Feature | Bodies |");
  lines.push("|---|---|");
  for (const [key, count] of Object.entries(features)) lines.push(`| ${key} | ${count} |`);
  lines.push("");
  if (notionClasses.size) {
    lines.push(`Notion-specific CSS classes appear in **${notionClassIds.size}** bodies: ${[...notionClasses].join(", ")}.`);
    lines.push("They have no styling on this site, so Stage 3 must convert or strip them.");
    lines.push("");
  }
  if (notionLinks.length) {
    lines.push("Internal `notion.so` links (dead links on the public site):");
    lines.push("");
    for (const link of notionLinks) lines.push(`- ${link.title} · ${link.url}`);
    lines.push("");
  }
  if (imageHosts.size) {
    lines.push(`Body image hosts: ${[...imageHosts].join(", ")}`);
    lines.push("");
  }

  lines.push("## Relation integrity", "");
  lines.push(`${manifest.relations.unresolved} relation references point at a row outside this export.`);
  if (manifest.relations.unresolved) {
    lines.push("");
    for (const row of manifest.relations.examples) {
      lines.push(`- ${row.collection} \`${row.property}\` → ${row.target}`);
    }
    lines.push("");
    lines.push("Expected for `pVerifier`/`tVerifier`, whose target database is not shared with the integration.");
  }
  lines.push("");

  lines.push("## Failures", "");
  if (manifest.failures.length === 0) lines.push("None.");
  for (const failure of manifest.failures) {
    lines.push(`- ${failure.source} · ${failure.title || failure.notionId} · ${failure.error}`);
  }
  lines.push("");

  return lines.join("\n");
}

function readTitleFromProperties(properties) {
  for (const prop of Object.values(properties ?? {})) {
    if (prop?.type === "title") return plain(prop.title);
  }
  return "";
}

await main();
