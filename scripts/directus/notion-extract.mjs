/**
 * Extracts project data from Notion for the pilot.
 *
 * Read-only against Notion. Writes a cache to .cache/directus/ so the import
 * can be re-run without touching the API again.
 *
 * Step 1: all published pages, properties only.
 * Step 2: page bodies (HTML) for the chosen twenty.
 */

import notionPkg from "@notionhq/client";
import { unified } from "unified";
import notionRehype from "notion-rehype-k";
import rehypeStringify from "rehype-stringify";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const { Client, isFullBlock, iteratePaginatedAPI } = notionPkg;

const root = process.cwd();
const cacheDir = path.join(root, ".cache", "directus");
const propertiesFile = path.join(cacheDir, "notion-projects-properties.json");
const outputFile = path.join(cacheDir, "notion-projects.json");

const EXISTING_SLUGS = [
  "le-waf",
  "singa-lille",
  "henna-cafe-marrakech",
  "skate-taghazout",
  "jarjeer-mules",
  "nem-adom-fel-foundation",
  "soul-food-sisters",
  "invisible-cities",
  "life-after-hummus",
  "house-of-books-and-friends",
  "planet-patrol",
  "erlik-kaffe-oslo",
  "fjord-cleanup",
  "tripitaka-kaznice-brno",
  "home-for-coorperation",
  "clean-walkers",
  "urbem-lisbon",
];

const client = new Client({
  auth: process.env.NOTION_TOKEN,
  notionVersion: "2025-09-03",
});

const renderProcessor = unified().use(notionRehype).use(rehypeStringify);

const plain = (rich) => (rich ?? []).map((part) => part.plain_text ?? "").join("");

function rollupNames(property) {
  const value = property?.rollup;
  if (!value) return [];
  if (value.type === "array" && Array.isArray(value.array)) {
    return value.array
      .map((item) => {
        if (item?.type === "title") return item.title?.[0]?.plain_text;
        if (item?.type === "rich_text") return item.rich_text?.[0]?.plain_text;
        if (typeof item === "string") return item;
        return item?.plain_text ?? null;
      })
      .filter(Boolean);
  }
  if (value.type === "string") return [value.string];
  return [];
}

function readProperty(page, name) {
  const property = page.properties?.[name];
  if (!property) return null;

  switch (property.type) {
    case "title":
      return plain(property.title);
    case "rich_text":
      return plain(property.rich_text);
    case "multi_select":
      return property.multi_select.map((item) => item.name);
    case "select":
      return property.select?.name ?? null;
    case "checkbox":
      return property.checkbox;
    case "url":
      return property.url ?? null;
    case "date":
      return property.date?.start ?? null;
    case "unique_id": {
      const value = property.unique_id;
      if (!value) return null;
      if (typeof value === "object" && "prefix" in value && "number" in value) {
        return `${value.prefix}-${value.number}`;
      }
      return String(value);
    }
    case "rollup":
      return rollupNames(property);
    default:
      return null;
  }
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
  if (blocks.length === 0) return "";
  const file = await renderProcessor.process({ data: blocks });
  return String(file);
}

async function fetchMetaDescription(slug) {
  try {
    const response = await fetch(`https://giveback.guide/projects/${slug}/`, {
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return null;
    const html = await response.text();
    const meta = /<meta name="description" content="([^"]*)"/.exec(html)?.[1];
    return meta
      ? meta
          .replace(/&amp;/g, "&")
          .replace(/&#39;|&apos;/g, "'")
          .replace(/&quot;/g, '"')
      : null;
  } catch {
    return null;
  }
}

function completeness(record) {
  const fields = [
    record.name,
    record.title,
    record.url,
    record.mapsUrl,
    record.instagramUrl,
    record.image,
    record.getInvolved,
    record.published,
    record.types.length ? "types" : null,
    record.impacts.length ? "impacts" : null,
    record.country.length ? "country" : null,
    record.locale.length ? "locale" : null,
  ];
  return fields.filter(Boolean).length;
}

async function main() {
  await mkdir(cacheDir, { recursive: true });

  console.log("Resolving data source");
  const database = await client.databases.retrieve({
    database_id: process.env.PROJECTS_NOTION_DATABASE_ID,
  });
  const dataSourceId = database.data_sources?.[0]?.id;
  if (!dataSourceId) throw new Error("No Notion data source found");

  console.log("Fetching published projects");
  const records = [];
  for await (const page of iteratePaginatedAPI(client.dataSources.query, {
    data_source_id: dataSourceId,
    filter: { property: "Status", select: { equals: "Published" } },
    page_size: 100,
  })) {
    const slug = readProperty(page, "pSlug");
    if (!slug) continue;

    records.push({
      notionId: page.id,
      slug,
      title: readProperty(page, "pTitle"),
      name: readProperty(page, "pName"),
      country: readProperty(page, "pCountry") ?? [],
      locale: readProperty(page, "pLocale") ?? [],
      types: readProperty(page, "pTypesNames") ?? [],
      impacts: readProperty(page, "pImpactsNames") ?? [],
      url: readProperty(page, "pURL"),
      mapsUrl: readProperty(page, "pMapsURL"),
      instagramUrl: readProperty(page, "pInstagramURL"),
      image: readProperty(page, "pImageURL"),
      free: readProperty(page, "pFree"),
      getInvolved: readProperty(page, "pGetInvolved"),
      published: readProperty(page, "pPublished"),
      created: page.created_time ?? null,
      updated: page.last_edited_time ?? null,
    });
  }

  console.log(`  ${records.length} published pages with slugs`);
  await writeFile(propertiesFile, JSON.stringify(records, null, 2));

  const bySlug = new Map(records.map((record) => [record.slug, record]));
  const missingExisting = EXISTING_SLUGS.filter((slug) => !bySlug.has(slug));
  if (missingExisting.length) {
    console.log(`  missing existing slugs: ${missingExisting.join(", ")}`);
  }

  const extras = records
    .filter((record) => !EXISTING_SLUGS.includes(record.slug))
    .sort((a, b) => completeness(b) - completeness(a))
    .slice(0, 3);

  console.log("Chosen additions:");
  for (const extra of extras) {
    console.log(
      `  ${extra.slug} (completeness ${completeness(extra)}): ${extra.name ?? extra.title}`,
    );
  }

  const chosen = [
    ...EXISTING_SLUGS.map((slug) => bySlug.get(slug)).filter(Boolean),
    ...extras,
  ];

  console.log(`Fetching bodies and meta descriptions for ${chosen.length}`);
  for (const record of chosen) {
    record.body = await renderBody(record.notionId);
    record.metaDescription = await fetchMetaDescription(record.slug);
    console.log(
      `  ${record.slug}: body ${record.body.length} chars, meta ${record.metaDescription?.length ?? 0}`,
    );
  }

  await writeFile(outputFile, JSON.stringify(chosen, null, 2));
  console.log(`Wrote ${chosen.length} records to ${outputFile}`);
}

await main();
