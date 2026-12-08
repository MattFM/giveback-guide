/**
 * Migrates the MDX blog to Directus.
 *
 * Dry run by default: writes .cache/directus/blog-import.json and a report.
 * Pass --write to import into Directus.
 *
 * Existing posts are never modified. Directus is the editing surface once a
 * post has been imported, so the hero, body, dates and SEO fields there are
 * newer than the MDX rollback copy and must not be replaced by it. Pass
 * --overwrite only to deliberately restore one or more posts from MDX.
 *
 * Before 2026-12 this script patched every row it found, which silently reset
 * hand-written seo.title and seo.meta_description back to the plain title and
 * description. That is why the guard exists.
 *
 * Decisions:
 * - ListingEmbed -> related_projects relation, removed from the body.
 * - Button -> anchor carrying Bearnie's utility classes.
 * - YouTube -> stored iframe; converted to the lite facade at build.
 * - Images keep their natural aspect ratio; dimensions come from Cloudinary.
 * - No captions; alt is kept, falling back to the post title.
 */

import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import {
  createMarkdownProcessor,
  parseFrontmatter,
} from "@astrojs/markdown-remark";
import { api } from "./client.mjs";

const write = process.argv.includes("--write");
const overwrite = process.argv.includes("--overwrite");
const root = process.cwd();
const blogDir = path.join(root, "src/content/blog");
const cacheDir = path.join(root, ".cache/directus");
const outputFile = path.join(cacheDir, "blog-import.json");
const dimensionsFile = path.join(cacheDir, "image-dimensions.json");

const BUTTON_BASE =
  "inline-flex items-center justify-center whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 cursor-pointer not-prose";

const BUTTON_VARIANTS = {
  default: "bg-primary text-primary-foreground hover:bg-primary/90",
  destructive: "bg-destructive/10 text-destructive-foreground hover:bg-destructive/20",
  outline: "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
  ghost: "hover:bg-accent hover:text-accent-foreground",
  link: "text-primary underline-offset-4 hover:underline",
  success: "bg-success/10 text-success-foreground hover:bg-success/20",
  warning: "bg-warning/10 text-warning-foreground hover:bg-warning/20",
  info: "bg-info/10 text-info-foreground hover:bg-info/20",
};

const BUTTON_SIZES = {
  xs: "h-7 px-2.5 gap-1.5 text-xs [&_svg]:size-3",
  sm: "h-8 px-3 gap-1.5 text-xs [&_svg]:size-3.5",
  default: "h-9 px-4 gap-2 text-sm [&_svg]:size-4",
  lg: "h-10 px-6 gap-2.5 text-base [&_svg]:size-5",
  xl: "h-11 px-8 gap-3 text-lg [&_svg]:size-5",
};

const BUTTON_RADIUS = {
  xs: "rounded-sm",
  sm: "rounded-md",
  default: "rounded-md",
  lg: "rounded-md",
  xl: "rounded-lg",
};

const BLOG_TAGS = new Set([
  "Travel Guides",
  "Travel Advice",
  "News & Updates",
  "The Problem With Travel",
]);

const processor = await createMarkdownProcessor({ syntaxHighlight: false });

const decodeEntities = (value = "") =>
  value
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"');

const escapeAttribute = (value = "") =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? `${text}T00:00:00.000Z`
    : new Date(text).toISOString();
}

function buttonClasses(attrs) {
  const variant = /variant="([^"]+)"/.exec(attrs)?.[1] ?? "default";
  const size = /size="([^"]+)"/.exec(attrs)?.[1] ?? "default";
  return [
    BUTTON_BASE,
    BUTTON_VARIANTS[variant] ?? BUTTON_VARIANTS.default,
    BUTTON_SIZES[size] ?? BUTTON_SIZES.default,
    BUTTON_RADIUS[size] ?? BUTTON_RADIUS.default,
  ].join(" ");
}

function youtubeId(value) {
  const match = /(?:youtu\.be\/|v=|\/embed\/)([A-Za-z0-9_-]{6,})/.exec(value);
  return match ? match[1] : value;
}

function convertBody(source, report, slug) {
  const relatedProjects = new Set();
  let body = source
    .replace(/^import\s.+$/gm, "")
    .replace(/^export\s.+$/gm, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

  body = body.replace(/<ListingEmbed[^>]*url="([^"]+)"[^>]*\/>/g, (_match, url) => {
    const project = /\/projects\/([^/"]+)\/?/.exec(url);
    if (project) {
      relatedProjects.add(project[1]);
      report.relatedProjects.add(project[1]);
    } else {
      report.unknownEmbeds.add(url);
    }
    return "";
  });

  body = body.replace(
    /<Button\s+([^>]*)>([\s\S]*?)<\/Button>/g,
    (_match, attrs, label) => {
      const href = /href="([^"]+)"/.exec(attrs)?.[1] ?? "#";
      report.buttons += 1;
      return `<a class="${buttonClasses(attrs)}" href="${href}">${label.trim()}</a>`;
    },
  );

  body = body.replace(/<YouTube\s+id="([^"]+)"\s*\/>/g, (_match, id) => {
    const video = youtubeId(id);
    report.youtube += 1;
    return `<iframe src="https://www.youtube-nocookie.com/embed/${video}" title="YouTube video" allowfullscreen></iframe>`;
  });

  if (/<ListingEmbed|<Button|<YouTube/.test(body)) {
    report.leftovers.add(slug);
  }

  return { body, relatedProjects: [...relatedProjects] };
}

async function getDimensions(url, cache) {
  if (cache[url]) return cache[url];
  if (!url.includes("cloudinary.com") || !url.includes("/upload/")) return null;

  const infoUrl = url.replace("/upload/", "/upload/fl_getinfo/");
  try {
    const response = await fetch(infoUrl, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) return null;
    const data = await response.json();
    const width = data?.input?.width;
    const height = data?.input?.height;
    if (!width || !height) return null;
    cache[url] = { width, height };
    return cache[url];
  } catch {
    return null;
  }
}

async function processImages(html, title, cache, report, slug) {
  const sources = [...html.matchAll(/<img\b[^>]*src="([^"]+)"[^>]*>/g)].map(
    (match) => match[1],
  );

  for (const src of sources) {
    const dimensions = await getDimensions(src, cache);
    if (!dimensions) report.imageDimensionFailures.add(src);
  }

  return html.replace(/<img\b([^>]*?)\/?>/g, (match, attrs) => {
    const src = /src="([^"]+)"/.exec(attrs)?.[1];
    if (!src) return match;

    const rawAlt = /alt="([^"]*)"/.exec(attrs)?.[1] ?? "";
    const alt = rawAlt.trim() ? rawAlt : escapeAttribute(title);
    if (!rawAlt.trim()) report.missingAlt.add(slug);

    const dimensions = cache[src];
    const size = dimensions
      ? ` width="${dimensions.width}" height="${dimensions.height}"`
      : "";

    return `<img src="${src}" alt="${alt}"${size} />`;
  });
}

async function main() {
  await mkdir(cacheDir, { recursive: true });

  const dimensionCache = await readFile(dimensionsFile, "utf8")
    .then(JSON.parse)
    .catch(() => ({}));

  const report = {
    posts: 0,
    buttons: 0,
    youtube: 0,
    relatedProjects: new Set(),
    unknownEmbeds: new Set(),
    unknownTags: new Set(),
    leftovers: new Set(),
    missingAlt: new Set(),
    imageDimensionFailures: new Set(),
    relatedSlugsMissing: new Set(),
  };

  const files = (await readdir(blogDir)).filter((file) => file.endsWith(".mdx"));
  console.log(`Reading ${files.length} posts`);
  const records = [];

  for (const file of files) {
    const source = await readFile(path.join(blogDir, file), "utf8");
    const { frontmatter, content } = parseFrontmatter(source);
    const slug = frontmatter.slug ?? file.replace(/\.mdx$/, "");

    const { body: converted, relatedProjects } = convertBody(content, report, slug);
    let html = (await processor.render(converted)).code;
    html = await processImages(html, frontmatter.title, dimensionCache, report, slug);

    for (const tag of frontmatter.tags ?? []) {
      if (!BLOG_TAGS.has(tag)) report.unknownTags.add(tag);
    }

    records.push({
      slug,
      title: frontmatter.title,
      description: frontmatter.description,
      published_at: toIso(frontmatter.published),
      updated_at: toIso(frontmatter.lastUpdated),
      cover_image: frontmatter.coverImage ?? null,
      destinations: frontmatter.destinations ?? [],
      tags: frontmatter.tags ?? [],
      authors: frontmatter.authors ?? ["Matt", "Jade"],
      relatedProjects,
      html,
    });

    report.posts += 1;
  }

  await writeFile(dimensionsFile, JSON.stringify(dimensionCache, null, 2));
  await writeFile(outputFile, JSON.stringify(records, null, 2));

  const serialisable = {
    ...report,
    relatedProjects: [...report.relatedProjects],
    unknownEmbeds: [...report.unknownEmbeds],
    unknownTags: [...report.unknownTags],
    leftovers: [...report.leftovers],
    missingAlt: [...report.missingAlt],
    imageDimensionFailures: [...report.imageDimensionFailures],
  };

  console.log(JSON.stringify(serialisable, null, 2));

  if (!write) {
    console.log(`\nDry run complete. Review ${outputFile} and re-run with --write.`);
    return;
  }

  console.log("\nImporting into Directus");
  await importToDirectus(records, report);
}

async function findOne(collection, field, value) {
  const filter = encodeURIComponent(JSON.stringify({ [field]: { _eq: value } }));
  const result = await api(`/items/${collection}?limit=1&filter=${filter}`);
  return result?.data?.[0] ?? null;
}

async function upsert(collection, field, value, body, { allowOverwrite = false } = {}) {
  const existing = await findOne(collection, field, value);
  if (existing) {
    if (!allowOverwrite) return { id: existing.id, skipped: true };
    await api(`/items/${collection}/${existing.id}`, { method: "PATCH", body });
    return { id: existing.id, skipped: false };
  }
  const created = await api(`/items/${collection}`, { method: "POST", body });
  return { id: created.data.id, skipped: false };
}

async function clearLinks(junction, parentField, parentId) {
  const filter = encodeURIComponent(
    JSON.stringify({ [parentField]: { _eq: parentId } }),
  );
  const rows = await api(`/items/${junction}?limit=-1&filter=${filter}`);
  for (const row of rows?.data ?? []) {
    await api(`/items/${junction}/${row.id}`, { method: "DELETE" });
  }
}

async function link(junction, parentField, parentId, childField, childId) {
  await api(`/items/${junction}`, {
    method: "POST",
    body: { [parentField]: parentId, [childField]: childId },
  });
}

async function importToDirectus(records, report) {
  const tags = (await api("/items/blog_tags?limit=-1&fields=id,name")).data;
  const tagIds = new Map(
    tags.map((tag) => [
      tag.name.replace(/[\u2018\u2019]/g, "'").toLowerCase(),
      tag.id,
    ]),
  );

  const authors = (await api("/items/authors?limit=-1&fields=id,name")).data;
  const authorIds = new Map(authors.map((author) => [author.name.toLowerCase(), author.id]));

  const projectRows = (await api("/items/projects?limit=-1&fields=id,slug")).data;
  const projectIds = new Map(projectRows.map((project) => [project.slug, project.id]));

  let written = 0;
  let skipped = 0;

  for (const record of records) {
    const result = await upsert("blog_posts", "slug", record.slug, {
      title: record.title,
      slug: record.slug,
      description: record.description,
      body: record.html,
      published_at: record.published_at,
      updated_at: record.updated_at,
      cover_image: record.cover_image,
      destinations: record.destinations,
      status: "published",
      seo: {
        title: record.title,
        meta_description: record.description ?? "",
        focus_keyphrase: "",
        og_image: "",
        sitemap: { priority: "0.5", change_frequency: "weekly" },
        no_index: false,
        no_follow: false,
        additional_fields: {},
      },
    }, { allowOverwrite: overwrite });

    if (result.skipped) {
      skipped += 1;
      continue;
    }

    written += 1;
    const postId = result.id;

    await clearLinks("blog_posts_tags", "blog_posts_id", postId);
    for (const tag of record.tags) {
      const id = tagIds.get(tag.replace(/[\u2018\u2019]/g, "'").toLowerCase());
      if (id) await link("blog_posts_tags", "blog_posts_id", postId, "blog_tags_id", id);
    }

    await clearLinks("blog_posts_authors", "blog_posts_id", postId);
    for (const author of record.authors) {
      const id = authorIds.get(author.toLowerCase());
      if (id) await link("blog_posts_authors", "blog_posts_id", postId, "authors_id", id);
    }

    await clearLinks("blog_posts_related_projects", "blog_posts_id", postId);
    for (const slug of record.relatedProjects ?? []) {
      const id = projectIds.get(slug);
      if (id) {
        await link("blog_posts_related_projects", "blog_posts_id", postId, "projects_id", id);
      } else {
        report.relatedSlugsMissing.add(slug);
      }
    }

    console.log(`  ${record.slug}: ${record.html.length} chars`);
  }

  console.log(`Written ${written} posts, skipped ${skipped} that already exist.`);
  if (skipped > 0 && !overwrite) {
    console.log("Existing posts were left untouched. Add --overwrite to replace them from MDX.");
  }
}

await main();
