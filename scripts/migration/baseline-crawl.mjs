#!/usr/bin/env node
/**
 * Stage 0 — baseline crawl of the live site, before anything moves.
 *
 * The point is not "does the site work" but "what does it say", so a later
 * build can be diffed against it. Captures, per URL: status, final URL, title,
 * meta description, canonical, robots meta, H1, and — on hub pages — the
 * "Showing X of N projects/stays" count.
 *
 * Read-only. Writes:
 *   .cache/baseline/crawl.jsonl          one JSON object per URL
 *   .cache/baseline/items.json           /api/items.json verbatim
 *   docs/migration-snapshots/<date>/baseline.json   the same crawl, committed
 *   docs/migration-snapshots/<date>/baseline.md     human-readable summary
 *
 * Usage:
 *   node scripts/migration/baseline-crawl.mjs [date]           crawl + summarise
 *   node scripts/migration/baseline-crawl.mjs [date] --reuse   summarise cache
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const SITE = "https://giveback.guide";
const args = process.argv.slice(2);
const reuse = args.includes("--reuse");
const date = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? new Date().toISOString().slice(0, 10);
const CONCURRENCY = 6;
const TIMEOUT_MS = 25_000;

const cacheDir = path.join(process.cwd(), ".cache", "baseline");
const snapshotDir = path.join(process.cwd(), "docs", "migration-snapshots", date);

const ENTITIES = {
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": " ",
};
const decode = (value) =>
  value
    .replace(/&(?:amp|quot|#39|apos|lt|gt|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\s+/g, " ")
    .trim();

const stripTags = (html) =>
  decode(html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " "));

async function fetchText(url, attempt = 0) {
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "giveback-guide-baseline/1.0 (migration check)" },
    });
    const text = await response.text();
    return { status: response.status, finalUrl: response.url, text };
  } catch (error) {
    if (attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
      return fetchText(url, attempt + 1);
    }
    return { status: 0, finalUrl: url, text: "", error: String(error?.message ?? error) };
  }
}

function extract(html, url) {
  const head = html.slice(0, html.search(/<\/head>/i) + 7 || html.length);
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];
  const description =
    /<meta[^>]+name=["']description["'][^>]*content=["']([\s\S]*?)["']/i.exec(head)?.[1] ??
    /<meta[^>]+content=["']([\s\S]*?)["'][^>]*name=["']description["']/i.exec(head)?.[1];
  const canonical =
    /<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i.exec(head)?.[1] ??
    /<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']/i.exec(head)?.[1];
  const robots = /<meta[^>]+name=["']robots["'][^>]*content=["']([^"']+)["']/i.exec(head)?.[1] ?? null;
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];

  // Hub pages render "Showing 1-9 of 26 projects" (or "stays").
  const text = stripTags(html);
  const hub = /Showing\s+[\d–-]+\s+of\s+(\d+)\s+(projects|stays)/i.exec(text);

  return {
    title: title ? decode(stripTags(title)) : null,
    description: description ? decode(description) : null,
    canonical: canonical ?? null,
    robots,
    h1: h1 ? decode(stripTags(h1)) : null,
    hubKind: hub ? hub[2].toLowerCase() : null,
    hubListings: hub ? Number(hub[1]) : null,
  };
}

async function getSitemapUrls() {
  const seen = new Set();
  const index = await fetchText(`${SITE}/sitemap-index.xml`);
  const indexUrls =
    index.status === 200
      ? [...index.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1])
      : [];
  const maps = indexUrls.length > 0 ? indexUrls : [`${SITE}/sitemap-0.xml`];
  for (const map of maps) {
    const result = await fetchText(map);
    for (const match of result.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
      seen.add(match[1].trim());
    }
  }
  return [...seen].sort();
}

async function crawl(urls) {
  const results = new Array(urls.length);
  let cursor = 0;
  let done = 0;

  async function worker() {
    while (cursor < urls.length) {
      const index = cursor++;
      const url = urls[index];
      const response = await fetchText(url);
      const row = { url, status: response.status, finalUrl: response.finalUrl, ...extract(response.text, url) };
      if (response.error) row.error = response.error;
      results[index] = row;
      done += 1;
      if (done % 100 === 0) console.log(`  ${done}/${urls.length}`);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return results;
}

/** Path segments for /projects/... or /stays/... — null for everything else. */
function hubPath(url) {
  const pathname = decodeURIComponent(new URL(url).pathname);
  const match = /^\/(projects|stays)\/(.*)$/.exec(pathname);
  if (!match) return null;
  const [, collection, rest] = match;
  return { collection, segments: rest.split("/").filter(Boolean) };
}

function summarise(results, urlCount, itemsText) {
  const byStatus = {};
  for (const row of results) byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;

  const redirects = results.filter((row) => row.finalUrl && row.finalUrl !== row.url);
  const noTitle = results.filter((row) => row.status === 200 && !row.title);
  const noDescription = results.filter((row) => row.status === 200 && !row.description);
  const noCanonical = results.filter((row) => row.status === 200 && !row.canonical);
  const noH1 = results.filter((row) => row.status === 200 && !row.h1);
  const noindexed = results.filter((row) => row.robots && /noindex/i.test(row.robots));

  const titleCounts = new Map();
  for (const row of results) if (row.title) titleCounts.set(row.title, (titleCounts.get(row.title) ?? 0) + 1);
  const duplicateTitles = [...titleCounts.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);

  // Hub pages are identified by the "Showing X of N" block, not by URL shape,
  // because /projects/<slug>/ and /projects/<country>/ have the same shape.
  const hubs = [];
  const indexes = [];
  for (const row of results) {
    if (row.hubListings === null) continue;
    const info = hubPath(row.url);
    if (!info) continue;
    const paginated = info.segments.length > 0 && /^\d+$/.test(info.segments.at(-1));
    const isIndex = info.segments.length === 0 || (info.segments.length === 1 && /^\d+$/.test(info.segments[0]));
    if (isIndex) {
      indexes.push({ ...row, collection: info.collection });
    } else if (!paginated) {
      hubs.push({ ...row, collection: info.collection, depth: info.segments.length });
    }
  }

  const indexTotals = {};
  for (const row of indexes.filter((r) => /^\/(projects|stays)\/$/.test(new URL(r.url).pathname))) {
    indexTotals[row.collection] = row.hubListings;
  }

  const byCollection = (name) => hubs.filter((h) => h.collection === name);
  const buckets = (rows) => ({
    one: rows.filter((r) => r.hubListings === 1).length,
    two: rows.filter((r) => r.hubListings === 2).length,
    threeToNine: rows.filter((r) => r.hubListings >= 3 && r.hubListings <= 9).length,
    tenPlus: rows.filter((r) => r.hubListings >= 10).length,
  });

  // /projects/<country>/<locale>/ where locale equals country.
  const selfNested = hubs.filter((h) => {
    const info = hubPath(h.url);
    const s = info.segments;
    return s.length === 2 && s[0] === s[1];
  });

  let itemCount = null;
  let itemTypes = null;
  try {
    const parsed = JSON.parse(itemsText);
    itemCount = parsed.items?.length ?? null;
    itemTypes = parsed.items?.reduce((acc, item) => {
      acc[item.type] = (acc[item.type] ?? 0) + 1;
      return acc;
    }, {});
  } catch {
    itemCount = null;
  }

  const lines = [];
  lines.push(`# Baseline crawl — ${date}`, "");
  lines.push(`Captured from ${SITE} before any migration work. This file is the`, "reference the Stage 6 diff compares against.", "");
  lines.push("## Totals", "");
  lines.push(`- Sitemap URLs: **${urlCount}**`);
  lines.push(`- Status codes: ${Object.entries(byStatus).map(([k, v]) => `${k} × ${v}`).join(", ")}`);
  lines.push(`- Redirects observed: **${redirects.length}**`);
  lines.push(`- \`/api/items.json\` items: **${itemCount}**${itemTypes ? ` (${Object.entries(itemTypes).map(([k, v]) => `${k} ${v}`).join(", ")})` : ""}`);
  lines.push("");
  lines.push("## Listing indexes", "");
  lines.push(`- \`/projects/\` reports **${indexTotals.projects ?? "?"}** listings`);
  lines.push(`- \`/stays/\` reports **${indexTotals.stays ?? "?"}** listings`);
  lines.push("");
  lines.push("## Hub pages (excluding index and paginated pages)", "");
  lines.push("");
  lines.push("| Collection | Hubs | 1 listing | 2 | 3–9 | 10+ |");
  lines.push("|---|---|---|---|---|---|");
  for (const collection of ["projects", "stays"]) {
    const rows = byCollection(collection);
    const b = buckets(rows);
    lines.push(`| ${collection} | **${rows.length}** | ${b.one} | ${b.two} | ${b.threeToNine} | ${b.tenPlus} |`);
  }
  lines.push("");
  lines.push(`Hubs with 1–2 listings: **${hubs.filter((h) => h.hubListings <= 2).length}** of ${hubs.length}. This is the thin-page problem the location model removes.`);
  lines.push("");
  lines.push("## Gaps already present (must not regress; not caused by this work)", "");
  lines.push(`- Missing title: **${noTitle.length}**`);
  lines.push(`- Missing meta description: **${noDescription.length}**`);
  lines.push(`- Missing canonical: **${noCanonical.length}**`);
  lines.push(`- Missing H1: **${noH1.length}**`);
  lines.push(`- \`noindex\` pages: **${noindexed.length}**`);
  lines.push("");
  lines.push("## Duplicate titles", "");
  if (duplicateTitles.length === 0) lines.push("None.");
  for (const [title, count] of duplicateTitles.slice(0, 40)) lines.push(`- ${count}× ${title}`);
  lines.push("");
  lines.push("## Hubs nested under themselves", "");
  lines.push(`${selfNested.length} (country + locale with the same value). First 20:`);
  for (const row of selfNested.slice(0, 20)) lines.push(`- ${row.hubListings} · ${new URL(row.url).pathname}`);
  lines.push("");
  lines.push("## Largest hubs", "");
  for (const row of [...hubs].sort((a, b) => b.hubListings - a.hubListings).slice(0, 20)) {
    lines.push(`- ${row.hubListings} · ${new URL(row.url).pathname}`);
  }
  lines.push("");

  return { text: lines.join("\n"), stats: { urlCount, byStatus, hubs: hubs.length, itemCount, selfNested: selfNested.length } };
}

async function main() {
  await mkdir(cacheDir, { recursive: true });
  await mkdir(snapshotDir, { recursive: true });

  let results;
  let urlCount;
  let itemsText;

  if (reuse) {
    const jsonl = await readFile(path.join(cacheDir, "crawl.jsonl"), "utf8");
    results = jsonl.split("\n").filter(Boolean).map((line) => JSON.parse(line));
    urlCount = results.length;
    itemsText = await readFile(path.join(cacheDir, "items.json"), "utf8");
    console.log(`Reusing ${results.length} cached results.`);
  } else {
    console.log("Reading sitemaps…");
    const urls = await getSitemapUrls();
    urlCount = urls.length;
    console.log(`  ${urls.length} URLs`);

    console.log("Crawling…");
    results = await crawl(urls);

    const itemsResponse = await fetchText(`${SITE}/api/items.json`);
    itemsText = itemsResponse.status === 200 ? itemsResponse.text : "";

    const jsonl = results.map((row) => JSON.stringify(row)).join("\n") + "\n";
    await writeFile(path.join(cacheDir, "crawl.jsonl"), jsonl, "utf8");
    await writeFile(path.join(cacheDir, "items.json"), itemsText, "utf8");
    await writeFile(path.join(snapshotDir, "baseline.json"), JSON.stringify(results, null, 2) + "\n", "utf8");
  }

  const { text, stats } = summarise(results, urlCount, itemsText);
  await writeFile(path.join(snapshotDir, "baseline.md"), text, "utf8");
  console.log("\n" + text);
  console.log(`\nURLs: ${stats.urlCount}, hubs: ${stats.hubs}, items.json: ${stats.itemCount}`);
  console.log(`Wrote .cache/baseline/ and ${snapshotDir}`);
}

await main();
