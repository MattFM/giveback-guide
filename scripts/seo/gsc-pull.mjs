#!/usr/bin/env node
/**
 * Pulls Search Console performance data into .cache/gsc/.
 *
 * The API keeps 16 months and exposes more rows than the UI export (which caps
 * at 1,000), so this is the source for the blog triage. Output is CSV, one
 * file per dimension, plus a summary.json.
 *
 *   pnpm run seo:gsc
 *   pnpm run seo:gsc -- --months=6
 *   pnpm run seo:gsc -- --site=sc-domain:giveback.guide
 *
 * Requires GSC_SERVICE_ACCOUNT_JSON in .env and the service account added as
 * a user on the property. Nothing here writes to Search Console.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
    chooseSite,
    getAccessToken,
    listSites,
    querySite,
} from "./gsc-client.mjs";
import { toCsv } from "./csv.mjs";

/** Search Console's hard row limit per request. */
const PAGE_SIZE = 25_000;

/** The API keeps 16 months, so asking for more returns the same window. */
const MAX_MONTHS = 16;

/** Search Console finalises data with a lag; the last two days are partial. */
const LAG_DAYS = 3;

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const match = args.find((arg) => arg.startsWith(`--${name}=`));
    return match ? match.slice(name.length + 3) : fallback;
};

const outDir = path.resolve(option("out", ".cache/gsc"));
const months = Math.min(Number(option("months", MAX_MONTHS)) || MAX_MONTHS, MAX_MONTHS);
const siteOverride = option("site", process.env.GSC_SITE);

function isoDate(date) {
    return date.toISOString().slice(0, 10);
}

const end = new Date();
end.setUTCDate(end.getUTCDate() - LAG_DAYS);
const start = new Date(end);
start.setUTCMonth(start.getUTCMonth() - months);

const range = { startDate: isoDate(start), endDate: isoDate(end) };

/** Two 90-day windows ending at the data cut-off, for momentum. */
const recentStart = new Date(end);
recentStart.setUTCDate(recentStart.getUTCDate() - 90);
const priorStart = new Date(end);
priorStart.setUTCDate(priorStart.getUTCDate() - 180);

const windows = {
    recent: { startDate: isoDate(recentStart), endDate: isoDate(end) },
    prior: { startDate: isoDate(priorStart), endDate: isoDate(recentStart) },
};

/** Fetch every row for a dimension set, paging at the API limit. */
async function fetchAll(token, site, dimensions, { maxRows = 200_000, window = range } = {}) {
    const rows = [];
    for (let startRow = 0; startRow < maxRows; startRow += PAGE_SIZE) {
        const payload = await querySite(token, site, {
            ...window,
            dimensions,
            rowLimit: PAGE_SIZE,
            startRow,
            // "all" includes the freshest data; "final" would drop recent weeks.
            dataState: "all",
        });
        const batch = payload.rows ?? [];
        rows.push(...batch);
        if (batch.length < PAGE_SIZE) break;
        process.stdout.write(`    ${dimensions.join("+")}: ${rows.length} rows\r`);
    }
    process.stdout.write("\n");
    return rows;
}

const token = await getAccessToken();
const sites = await listSites(token);
const site = chooseSite(sites, siteOverride);

console.log(`Search Console pull`);
console.log(`  property   ${site}`);
console.log(`  range      ${range.startDate} -> ${range.endDate} (${months} months)`);
console.log(`  output     ${outDir}`);
console.log("");

await mkdir(outDir, { recursive: true });

const jobs = [
    { name: "daily", dimensions: ["date"] },
    { name: "pages", dimensions: ["page"] },
    { name: "queries", dimensions: ["query"] },
    { name: "query-pages", dimensions: ["query", "page"] },
    { name: "countries", dimensions: ["country"] },
    { name: "devices", dimensions: ["device"] },
    { name: "pages-recent", dimensions: ["page"], window: windows.recent },
    { name: "pages-prior", dimensions: ["page"], window: windows.prior },
];

const collected = {};

for (const job of jobs) {
    const rows = await fetchAll(token, site, job.dimensions, { window: job.window ?? range });
    collected[job.name] = rows;
    const file = path.join(outDir, `${job.name}.csv`);
    const columns = [...job.dimensions, "clicks", "impressions", "ctr", "position"];
    const records = rows.map((row) => {
        const record = {};
        job.dimensions.forEach((dimension, index) => {
            record[dimension] = row.keys[index];
        });
        record.clicks = row.clicks;
        record.impressions = row.impressions;
        record.ctr = row.ctr.toFixed(4);
        record.position = row.position.toFixed(2);
        return record;
    });
    await writeFile(file, toCsv(columns, records));
    console.log(`  ${job.name.padEnd(12)} ${String(rows.length).padStart(6)} rows  -> ${path.relative(process.cwd(), file)}`);
}

const totals = (rows) =>
    rows.reduce(
        (acc, row) => ({
            clicks: acc.clicks + row.clicks,
            impressions: acc.impressions + row.impressions,
        }),
        { clicks: 0, impressions: 0 },
    );

const siteTotals = totals(collected.daily);
const blogPages = collected.pages.filter((row) => row.keys[0].includes("/blog/"));
const blogTotals = totals(blogPages);

const summary = {
    site,
    range,
    pulledAt: new Date().toISOString(),
    totals: {
        ...siteTotals,
        ctr: siteTotals.impressions ? siteTotals.clicks / siteTotals.impressions : 0,
    },
    blog: {
        pages: blogPages.length,
        ...blogTotals,
        ctr: blogTotals.impressions ? blogTotals.clicks / blogTotals.impressions : 0,
    },
    rows: Object.fromEntries(
        Object.entries(collected).map(([name, rows]) => [name, rows.length]),
    ),
};

await writeFile(
    path.join(outDir, "summary.json"),
    `${JSON.stringify(summary, null, 2)}\n`,
);

const percent = (value) => `${(value * 100).toFixed(2)}%`;
console.log("");
console.log(
    `Site: ${summary.totals.clicks.toLocaleString("en-GB")} clicks from ${summary.totals.impressions.toLocaleString("en-GB")} impressions (${percent(summary.totals.ctr)} CTR)`,
);
console.log(
    `Blog: ${summary.blog.clicks.toLocaleString("en-GB")} clicks from ${summary.blog.impressions.toLocaleString("en-GB")} impressions (${percent(summary.blog.ctr)} CTR) across ${summary.blog.pages} URLs`,
);
console.log(`Done. ${path.relative(process.cwd(), outDir)}/summary.json`);
