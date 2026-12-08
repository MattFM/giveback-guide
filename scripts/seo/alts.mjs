#!/usr/bin/env node
/**
 * Reports images whose alt text is just the post title.
 *
 * The Notion import applied a render-time fallback that copied the post title
 * into every image with a blank alt, and that fallback is now stored data. A
 * presence check therefore passes while 87% of images carry duplicate alt text:
 * the same string as the H1, repeated for every image in the post.
 *
 * The useful test is not "is alt empty" but "does alt say anything the title
 * does not". This reports the gap per post so it can be fixed while editing.
 *
 *   pnpm run seo:alts
 *   pnpm run seo:alts -- --top=30
 *
 * Writes .cache/seo/alts.csv. Read-only.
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

const outFile = path.resolve(option("out", ".cache/seo/alts.csv"));
const top = Number(option("top", 20)) || 20;

/** Decode the entities the Tiptap editor stores, so comparison is exact. */
function decode(value) {
    return value
        .replace(/&amp;/g, "&")
        .replace(/&#x27;|&#39;|&apos;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&#x26;/g, "&")
        .replace(/&nbsp;/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

const payload = await api(
    `/items/blog_posts?limit=-1&fields=slug,title,body,status&filter=${encodeURIComponent(
        JSON.stringify({ status: { _eq: "published" } }),
    )}`,
);

const rows = payload.data.map((post) => {
    const title = decode(post.title ?? "");
    const images = [...(post.body ?? "").matchAll(/<img\b[^>]*>/gi)].map((match) => match[0]);

    let titleAlt = 0;
    let descriptive = 0;
    let empty = 0;
    let short = 0;

    for (const tag of images) {
        const attribute = tag.match(/\balt="([^"]*)"/i);
        const alt = attribute ? decode(attribute[1]) : "";
        if (alt === "") empty += 1;
        else if (alt === title) titleAlt += 1;
        else if (alt.length < 25) short += 1;
        else descriptive += 1;
    }

    const total = images.length;
    return {
        slug: post.slug,
        images: total,
        title_as_alt: titleAlt,
        descriptive,
        short,
        empty,
        duplicate_share: total > 0 ? Number((titleAlt / total).toFixed(3)) : 0,
        title,
    };
});

rows.sort((a, b) => b.title_as_alt - a.title_as_alt || b.images - a.images);

const totals = rows.reduce(
    (acc, row) => ({
        images: acc.images + row.images,
        title_as_alt: acc.title_as_alt + row.title_as_alt,
        descriptive: acc.descriptive + row.descriptive,
        short: acc.short + row.short,
        empty: acc.empty + row.empty,
    }),
    { images: 0, title_as_alt: 0, descriptive: 0, short: 0, empty: 0 },
);

const columns = [
    "slug",
    "images",
    "title_as_alt",
    "descriptive",
    "short",
    "empty",
    "duplicate_share",
    "title",
];

await mkdir(path.dirname(outFile), { recursive: true });
await writeFile(outFile, toCsv(columns, rows));

const share = ((totals.title_as_alt / totals.images) * 100).toFixed(1);

console.log(`Alt text — ${rows.length} posts, ${totals.images} body images`);
console.log(`  ${totals.title_as_alt} (${share}%) repeat the post title`);
console.log(`  ${totals.descriptive} describe the image`);
console.log(`  ${totals.short} are too short to say much`);
console.log(`  ${totals.empty} are empty`);
console.log("");
console.log(`Worst ${top}:`);
console.log(`  ${"slug".padEnd(46)} ${"imgs".padStart(5)} ${"title".padStart(6)} ${"desc".padStart(5)}`);
for (const row of rows.slice(0, top)) {
    console.log(
        `  ${row.slug.slice(0, 46).padEnd(46)} ${String(row.images).padStart(5)} ${String(
            row.title_as_alt,
        ).padStart(6)} ${String(row.descriptive).padStart(5)}`,
    );
}

console.log(`\nWritten to ${path.relative(process.cwd(), outFile)}`);
