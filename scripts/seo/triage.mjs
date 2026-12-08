#!/usr/bin/env node
/**
 * Turns the Search Console pull into a work queue.
 *
 * One row per published post, scored on how many impressions it could
 * realistically convert rather than raw impressions. Raw impressions mislead:
 * /blog/brno/ has 235k of them, but 83% come from the single navigational
 * query "brno", where nobody at position 11 is going to click a travel blog.
 * So the score counts impressions from multi-word queries, which carry intent.
 *
 * Buckets:
 *   protect  already converting; change only with care
 *   strike   ranking 1-20 with unmet click demand: fix titles and openings
 *   rebuild  ranking badly but real demand: restructure or re-target
 *   park     negligible demand; not worth editorial time
 *
 *   pnpm run seo:triage
 *
 * Reads .cache/gsc/pages.csv and query-pages.csv (run pnpm run seo:gsc first),
 * and reads posts from Directus. Writes .cache/gsc/triage.csv plus a list of
 * URLs Google still knows that the build no longer generates.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { api } from "../directus/client.mjs";
import { parseCsvObjects, toCsv } from "./csv.mjs";

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const match = args.find((arg) => arg.startsWith(`--${name}=`));
    return match ? match.slice(name.length + 3) : fallback;
};

const outDir = path.resolve(option("out", ".cache/gsc"));
const top = Number(option("top", 20)) || 20;

const TITLE_MAX = 60;
const DESCRIPTION_MAX = 155;
const DESCRIPTION_MIN = 120;

/** Queries of three or more words are treated as intent-bearing. */
const INTENT_WORDS = 3;

/** Rough organic CTR by position, used only to rank the backlog. */
function targetCtr(position) {
    const p = Math.min(Math.max(position, 1), 100);
    const table = [0.28, 0.15, 0.11, 0.08, 0.06, 0.045, 0.035, 0.028, 0.023, 0.019];

    if (p <= 10) {
        const lower = Math.floor(p);
        const upper = Math.ceil(p);
        if (lower === upper) return table[lower - 1];
        return table[lower - 1] + (table[upper - 1] - table[lower - 1]) * (p - lower);
    }
    if (p <= 20) return 0.019 - ((p - 10) / 10) * (0.019 - 0.009);
    if (p <= 30) return 0.009 - ((p - 20) / 10) * (0.009 - 0.005);
    if (p <= 50) return 0.005 - ((p - 30) / 20) * (0.005 - 0.003);
    return 0.002;
}

function stripHtml(html) {
    return (html ?? "")
        .replace(/<[^>]+>/g, " ")
        .replace(/&[a-z#0-9]+;/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function wordCount(html) {
    const text = stripHtml(html);
    return text ? text.split(" ").length : 0;
}

/**
 * Count in-body links that point at this site.
 *
 * The Tiptap editor stores internal links as absolute URLs
 * (`https://giveback.guide/projects/...`), not root-relative ones, so matching
 * only `href="/..."` reports zero on almost every post. Both forms count.
 */
function internalLinks(html) {
    const hrefs = [...(html ?? "").matchAll(/href="([^"]*)"/gi)].map((match) => match[1]);
    return hrefs.filter(
        (href) =>
            href.startsWith("/") ||
            /^(https?:\/\/)?(www\.)?giveback\.guide(\/|$)/i.test(href),
    ).length;
}

const percent = (value) => `${(value * 100).toFixed(2)}%`;
const number = (value) => Math.round(value).toLocaleString("en-GB");

const readOptional = (file) => readFile(file, "utf8").catch(() => "");

const [pagesCsv, queryPagesCsv, recentCsv, priorCsv] = await Promise.all([
    readFile(path.join(outDir, "pages.csv"), "utf8"),
    readFile(path.join(outDir, "query-pages.csv"), "utf8"),
    readOptional(path.join(outDir, "pages-recent.csv")),
    readOptional(path.join(outDir, "pages-prior.csv")),
]);

const pages = parseCsvObjects(pagesCsv);
const queryPages = parseCsvObjects(queryPagesCsv);
const recentByUrl = new Map(parseCsvObjects(recentCsv).map((row) => [row.page, row]));
const priorByUrl = new Map(parseCsvObjects(priorCsv).map((row) => [row.page, row]));

// Index status is optional: only present after seo:gsc-index has been run.
const indexByUrl = new Map();
try {
    const indexRows = parseCsvObjects(
        await readFile(path.join(outDir, "index-status.csv"), "utf8"),
    );
    for (const row of indexRows) indexByUrl.set(row.url, row);
} catch {
    // no index data yet; the column reports "not inspected"
}

const postsPayload = await api(
    `/items/blog_posts?limit=-1&fields=id,title,slug,description,body,destinations,seo,status&filter=${encodeURIComponent(
        JSON.stringify({ status: { _eq: "published" } }),
    )}`,
);
const posts = postsPayload.data;

const pageByUrl = new Map(pages.map((row) => [row.page, row]));

/**
 * Queries that are not real searches: operator strings that leaked into the
 * report, and machine-generated long tails. They carry impressions but no
 * click intent, so they are excluded from the score.
 */
function isJunkQuery(query) {
    const value = query.toLowerCase();
    return (
        /recency[:=]|site:|filetype:|cache:|inurl:/.test(value) ||
        value.length > 90 ||
        /^["']|["']$/.test(value)
    );
}

/** Per-page intent-bearing impressions, from the query-page pairs. */
const intent = new Map();

for (const row of queryPages) {
    if (isJunkQuery(row.query)) continue;
    const words = row.query.trim().split(/\s+/).length;
    if (words < INTENT_WORDS) continue;
    const current = intent.get(row.page) ?? {
        impressions: 0,
        clicks: 0,
        weightedPosition: 0,
    };
    current.impressions += Number(row.impressions);
    current.clicks += Number(row.clicks);
    current.weightedPosition += Number(row.impressions) * Number(row.position);
    intent.set(row.page, current);
}

/** Share of a page's impressions taken by its single biggest query. */
const dominance = new Map();
for (const row of queryPages) {
    const pageTotal = Number(pageByUrl.get(row.page)?.impressions ?? 0);
    if (pageTotal === 0) continue;
    const share = Number(row.impressions) / pageTotal;
    if (share > (dominance.get(row.page)?.share ?? 0)) {
        dominance.set(row.page, { share, query: row.query });
    }
}

const rows = posts.map((post) => {
    const url = `https://giveback.guide/blog/${post.slug}/`;
    const page = pageByUrl.get(url);
    const impressions = Number(page?.impressions ?? 0);
    const clicks = Number(page?.clicks ?? 0);
    const ctr = impressions > 0 ? clicks / impressions : 0;
    const position = Number(page?.position ?? 0);

    const intentRow = intent.get(url) ?? {
        impressions: 0,
        clicks: 0,
        weightedPosition: 0,
    };
    const intentCtr = intentRow.impressions > 0 ? intentRow.clicks / intentRow.impressions : 0;
    const intentPosition =
        intentRow.impressions > 0 ? intentRow.weightedPosition / intentRow.impressions : 0;
    const gap = Math.max(0, targetCtr(intentPosition || 100) - intentCtr);
    const opportunity = intentRow.impressions > 0 ? gap * intentRow.impressions : 0;

    // Current momentum. A 16-month total rewards pages that spiked and died,
    // so the work queue is scored on the last 90 days, scaled by the share of
    // impressions that carry intent.
    const recent = recentByUrl.get(url);
    const prior = priorByUrl.get(url);
    const recentImpressions = Number(recent?.impressions ?? 0);
    const recentClicks = Number(recent?.clicks ?? 0);
    const recentCtr = recentImpressions > 0 ? recentClicks / recentImpressions : 0;
    const recentPosition = Number(recent?.position ?? 0);
    const priorClicks = Number(prior?.clicks ?? 0);
    const trend = priorClicks > 0 ? (recentClicks - priorClicks) / priorClicks : recentClicks > 0 ? 1 : 0;
    const intentShare = impressions > 0 ? intentRow.impressions / impressions : 0;
    const recentGap = Math.max(0, targetCtr(recentPosition || 100) - recentCtr);
    const priority = recentGap * recentImpressions * intentShare;

    const titleLength = (post.title ?? "").length;
    const descriptionLength = (post.description ?? "").length;
    const words = wordCount(post.body);
    const links = internalLinks(post.body);

    let bucket;
    if (clicks >= 150 && ctr >= 0.015) {
        bucket = "protect";
    } else if (intentRow.impressions < 200 && clicks < 20) {
        bucket = "park";
    } else if ((intentPosition || position) > 0 && (intentPosition || position) <= 20) {
        bucket = "strike";
    } else {
        bucket = "rebuild";
    }

    return {
        bucket,
        slug: post.slug,
        url,
        impressions,
        clicks,
        ctr: Number(ctr.toFixed(4)),
        position: Number(position.toFixed(1)),
        intent_impressions: intentRow.impressions,
        intent_clicks: intentRow.clicks,
        intent_ctr: Number(intentCtr.toFixed(4)),
        intent_position: Number(intentPosition.toFixed(1)),
        target_ctr: Number(targetCtr(intentPosition || position || 100).toFixed(4)),
        opportunity: Math.round(opportunity),
        priority: Math.round(priority),
        recent_impressions: recentImpressions,
        recent_clicks: recentClicks,
        recent_ctr: Number(recentCtr.toFixed(4)),
        recent_position: Number(recentPosition.toFixed(1)),
        prior_clicks: priorClicks,
        trend: Number(trend.toFixed(2)),
        dominant_query: dominance.get(url)?.query ?? "",
        dominant_share: Number((dominance.get(url)?.share ?? 0).toFixed(3)),
        title_chars: titleLength,
        description_chars: descriptionLength,
        words,
        internal_links: links,
        seo_title_customised: post.seo?.title && post.seo.title !== post.title ? 1 : 0,
        descriptions_differ:
            post.seo?.meta_description && post.seo.meta_description !== post.description ? 1 : 0,
        index_state: indexByUrl.get(url)?.coverageState ?? "not inspected",
        destinations: Array.isArray(post.destinations) ? post.destinations.length : 0,
        title: post.title,
        description: post.description,
    };
});

rows.sort((a, b) => b.priority - a.priority || b.opportunity - a.opportunity);

const columns = [
    "bucket",
    "slug",
    "url",
    "impressions",
    "clicks",
    "ctr",
    "position",
    "intent_impressions",
    "intent_clicks",
    "intent_ctr",
    "intent_position",
    "target_ctr",
    "opportunity",
    "priority",
    "recent_impressions",
    "recent_clicks",
    "recent_ctr",
    "recent_position",
    "prior_clicks",
    "trend",
    "dominant_query",
    "dominant_share",
    "title_chars",
    "description_chars",
    "words",
    "internal_links",
    "seo_title_customised",
    "descriptions_differ",
    "index_state",
    "destinations",
    "title",
    "description",
];

await writeFile(path.join(outDir, "triage.csv"), toCsv(columns, rows));

// URLs Google still reports that the build no longer generates.
const live = new Set(posts.map((post) => `https://giveback.guide/blog/${post.slug}/`));
const orphans = pages
    .filter((page) => page.page.includes("/blog/") && !live.has(page.page))
    .map((page) => ({
        url: page.page,
        impressions: Number(page.impressions),
        clicks: Number(page.clicks),
        position: Number(page.position).toFixed(1),
        looks_like_post: /\/blog\/[^/]+\/?$/.test(page.page) ? 1 : 0,
    }))
    .sort((a, b) => b.impressions - a.impressions);

await writeFile(
    path.join(outDir, "orphans.csv"),
    toCsv(["url", "impressions", "clicks", "position", "looks_like_post"], orphans),
);

const byBucket = (name) => rows.filter((row) => row.bucket === name);

console.log(`Triage — ${rows.length} published posts`);
console.log(
    `Total blog clicks ${number(rows.reduce((a, r) => a + r.clicks, 0))}, impressions ${number(
        rows.reduce((a, r) => a + r.impressions, 0),
    )}`,
);
console.log("");

for (const name of ["protect", "strike", "rebuild", "park"]) {
    const group = byBucket(name);
    const impressions = group.reduce((a, r) => a + r.impressions, 0);
    console.log(
        `  ${name.padEnd(8)} ${String(group.length).padStart(3)} posts  ${number(impressions).padStart(9)} impressions`,
    );
}

console.log(`\nTop ${top} by priority (last 90 days, intent-weighted):`);
console.log(
    `  ${"slug".padEnd(40)} ${"recent".padStart(7)} ${"clk".padStart(5)} ${"ctr".padStart(6)} ${"pos".padStart(5)} ${"trend".padStart(6)} ${"prio".padStart(5)}`,
);

for (const row of rows.slice(0, top)) {
    console.log(
        `  ${row.slug.slice(0, 40).padEnd(40)} ${String(row.recent_impressions).padStart(7)} ${String(
            row.recent_clicks,
        ).padStart(5)} ${percent(row.recent_ctr).padStart(6)} ${row.recent_position
            .toFixed(1)
            .padStart(5)} ${`${row.trend >= 0 ? "+" : ""}${Math.round(row.trend * 100)}%`.padStart(6)} ${String(
            row.priority,
        ).padStart(5)}`,
    );
}

console.log(`\nMetadata gaps in the strike and protect buckets:`);
const active = [...byBucket("strike"), ...byBucket("protect")];
console.log(`  titles over ${TITLE_MAX}: ${active.filter((r) => r.title_chars > TITLE_MAX).length}`);
console.log(
    `  descriptions over ${DESCRIPTION_MAX}: ${active.filter((r) => r.description_chars > DESCRIPTION_MAX).length}`,
);
console.log(
    `  descriptions under ${DESCRIPTION_MIN}: ${active.filter((r) => r.description_chars < DESCRIPTION_MIN).length}`,
);
console.log(`  no in-body internal links: ${active.filter((r) => r.internal_links === 0).length}`);
console.log(`  seo.title still a copy: ${active.filter((r) => r.seo_title_customised === 0).length}`);

const notIndexed = rows.filter(
    (row) =>
        row.index_state !== "Submitted and indexed" && row.index_state !== "not inspected",
);
if (indexByUrl.size > 0) {
    console.log(`\nPosts not indexed (${notIndexed.length}):`);
    for (const row of notIndexed) {
        console.log(`  ${row.bucket.padEnd(8)} ${row.index_state.padEnd(34)} ${row.slug}`);
    }
}

console.log(`\nURLs Google knows that the build no longer generates: ${orphans.length}`);
for (const row of orphans.slice(0, 10)) {
    console.log(`  ${String(row.impressions).padStart(5)}  ${row.url.replace(/^https?:\/\/[^/]+/, "")}`);
}

console.log(`\nWritten: ${path.relative(process.cwd(), path.join(outDir, "triage.csv"))}`);
console.log(`         ${path.relative(process.cwd(), path.join(outDir, "orphans.csv"))}`);
