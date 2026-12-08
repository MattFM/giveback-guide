#!/usr/bin/env node
/**
 * Checks every internal link inside published blog bodies.
 *
 * The Tiptap editor stores internal links as absolute URLs
 * (`https://giveback.guide/projects/...`), so a slug change leaves a link that
 * still looks correct in the editor and 404s in production. This resolves them
 * against the live site and reports anything that is not 200.
 *
 *   pnpm run seo:body-links
 *   pnpm run seo:body-links -- --base=https://giveback.guide
 *
 * Writes .cache/seo/body-links.csv. Read-only: it fetches, it never edits.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { api } from "../directus/client.mjs";
import { toCsv } from "./csv.mjs";

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const match = args.find((arg) => arg.startsWith(`--${name}=`));
    return match ? match.slice(name.length + 3) : fallback;
};

const base = option("base", "https://giveback.guide").replace(/\/+$/, "");
const outFile = path.resolve(option("out", ".cache/seo/body-links.csv"));
const host = new URL(base).host;

/** A link points at this site if it is root-relative or on our host. */
function internalUrl(href) {
    if (href.startsWith("/")) return `${base}${href}`;
    try {
        const url = new URL(href);
        if (url.host === host || url.host === `www.${host}`) {
            return `${base}${url.pathname}${url.search}`;
        }
    } catch {
        // not a URL; ignore
    }
    return null;
}

const payload = await api(
    `/items/blog_posts?limit=-1&fields=slug,title,body&filter=${encodeURIComponent(
        JSON.stringify({ status: { _eq: "published" } }),
    )}`,
);

const sources = new Map();
for (const post of payload.data) {
    const hrefs = [...(post.body ?? "").matchAll(/href="([^"]*)"/gi)].map((m) => m[1]);
    for (const href of hrefs) {
        const url = internalUrl(href);
        if (!url) continue;
        if (!sources.has(url)) sources.set(url, new Set());
        sources.get(url).add(post.slug);
    }
}

console.log(`Checking ${sources.size} unique internal links in ${payload.data.length} posts`);

const rows = [];
for (const [url, from] of sources) {
    let status = 0;
    let finalUrl = url;
    let error = "";
    try {
        // Follow redirects: Astro adds a trailing slash to most paths, which is
        // a 307 rather than a problem. Only the final status matters.
        const response = await fetch(url, { redirect: "follow" });
        status = response.status;
        finalUrl = response.url;
    } catch (caught) {
        error = caught.message.slice(0, 120);
    }
    rows.push({
        url: url.replace(base, "") || "/",
        status: error ? "ERR" : status,
        ok: status === 200 ? 1 : 0,
        final_url: finalUrl.replace(base, ""),
        linked_from: [...from].join(" | "),
    });
}

rows.sort((a, b) => Number(a.ok) - Number(b.ok) || a.url.localeCompare(b.url));

await mkdir(path.dirname(outFile), { recursive: true });
await writeFile(
    outFile,
    toCsv(["url", "status", "ok", "final_url", "linked_from"], rows),
);

const broken = rows.filter((row) => row.ok === 0);
console.log(`  ${rows.length - broken.length} OK, ${broken.length} not 200`);

if (broken.length > 0) {
    console.log("\nNot resolving:");
    for (const row of broken) {
        console.log(`  ${String(row.status).padStart(4)}  ${row.url}  (from ${row.linked_from})`);
    }
}

console.log(`\nWritten to ${path.relative(process.cwd(), outFile)}`);
