#!/usr/bin/env node
/**
 * Stage 0 — content-side captures.
 *
 * Three read-only outputs, all committed to the snapshot directory:
 *
 *   1. <collection>.csv   every property of every row, all statuses, flattened
 *                         generically. This is the "export Notion to CSV"
 *                         durability copy, and it also proves nothing was
 *                         dropped when Stage 3 builds the canonical dataset.
 *   2. directus-links.json the blog→project pins and the demo row IDs, so a
 *                         later import can be checked against them.
 *   3. notion-manifest.json row counts and hashes for both sources.
 *
 * Usage: node --env-file=.env scripts/migration/stage0-capture.mjs [date]
 */

import notionPkg from "@notionhq/client";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const { Client, iteratePaginatedAPI } = notionPkg;

const date = process.argv[2] ?? new Date().toISOString().slice(0, 10);
const outDir = path.join(process.cwd(), "docs", "migration-snapshots", date);
await mkdir(outDir, { recursive: true });

const notion = new Client({ auth: process.env.NOTION_TOKEN, notionVersion: "2025-09-03" });

const SOURCES = {
  projects: process.env.PROJECTS_NOTION_DATABASE_ID,
  stays: process.env.STAYS_NOTION_DATABASE_ID,
  trips: "35f4f082-c62a-81d3-bd48-000bfbe28bc6",
};

const plain = (rich) => (rich ?? []).map((part) => part.plain_text ?? "").join("").trim();

function flatten(property) {
  if (!property) return "";
  switch (property.type) {
    case "title":
      return plain(property.title);
    case "rich_text":
      return plain(property.rich_text);
    case "multi_select":
      return property.multi_select.map((o) => o.name).join("; ");
    case "select":
      return property.select?.name ?? "";
    case "status":
      return property.status?.name ?? "";
    case "checkbox":
      return property.checkbox ? "true" : "false";
    case "url":
      return property.url ?? "";
    case "email":
      return property.email ?? "";
    case "phone_number":
      return property.phone_number ?? "";
    case "number":
      return property.number === null || property.number === undefined ? "" : String(property.number);
    case "date": {
      if (!property.date) return "";
      return property.date.end ? `${property.date.start} → ${property.date.end}` : property.date.start;
    }
    case "unique_id": {
      const value = property.unique_id;
      if (!value) return "";
      return value.prefix ? `${value.prefix}-${value.number}` : String(value.number);
    }
    case "relation":
      return property.relation.map((r) => r.id).join("; ");
    case "rollup": {
      const value = property.rollup;
      if (!value) return "";
      if (value.type === "array") {
        return value.array
          .map((item) => {
            if (item?.type === "title") return plain(item.title);
            if (item?.type === "rich_text") return plain(item.rich_text);
            if (typeof item === "string") return item;
            return item?.plain_text ?? "";
          })
          .filter(Boolean)
          .join("; ");
      }
      if (value.type === "string") return value.string ?? "";
      if (value.type === "number") return value.number === null ? "" : String(value.number);
      return "";
    }
    case "formula": {
      const value = property.formula;
      if (!value) return "";
      if (value.type === "string") return value.string ?? "";
      if (value.type === "number") return value.number === null ? "" : String(value.number);
      if (value.type === "boolean") return value.boolean ? "true" : "false";
      if (value.type === "date") return value.date?.start ?? "";
      return "";
    }
    case "created_time":
    case "last_edited_time":
      return property[property.type] ?? "";
    case "created_by":
    case "last_edited_by":
      return property[property.type]?.id ?? "";
    default:
      return "";
  }
}

async function resolveDatabaseId(id) {
  try {
    await notion.databases.retrieve({ database_id: id });
    return id;
  } catch {
    // Not a database id — try it as a data source and read its parent.
    const ds = await notion.dataSources.retrieve({ data_source_id: id });
    const parent = ds.parent?.database_id;
    if (!parent) throw new Error(`Cannot resolve a database id for ${id}`);
    return parent;
  }
}

const csvCell = (value) => {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const manifest = { capturedAt: new Date().toISOString(), sources: {} };

for (const [name, sourceId] of Object.entries(SOURCES)) {
  if (!sourceId) {
    console.log(`  ${name}: no database id, skipped`);
    continue;
  }
  const databaseId = await resolveDatabaseId(sourceId);
  const database = await notion.databases.retrieve({ database_id: databaseId });
  const dataSourceId = database.data_sources?.[0]?.id;
  if (!dataSourceId) throw new Error(`No data source for ${name}`);

  const pages = [];
  for await (const page of iteratePaginatedAPI(notion.dataSources.query, {
    data_source_id: dataSourceId,
    page_size: 100,
  })) {
    pages.push(page);
  }

  // Union of property names across all rows, so a property that is missing on
  // one row still gets a column.
  const columnSet = new Set();
  for (const page of pages) for (const key of Object.keys(page.properties ?? {})) columnSet.add(key);
  const columns = [...columnSet].sort();

  const rows = pages.map((page) => {
    const values = columns.map((column) => flatten(page.properties?.[column]));
    return [
      page.id,
      page.created_time,
      page.last_edited_time,
      page.archived ? "true" : "false",
      ...values,
    ];
  });

  const header = ["notion_id", "created_time", "last_edited_time", "archived", ...columns];
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n") + "\n";
  const file = `${name}.csv`;
  await writeFile(path.join(outDir, file), csv, "utf8");

  const statusColumn = pages[0]?.properties?.Status;
  const statuses = {};
  if (statusColumn) {
    for (const page of pages) {
      const key = flatten(page.properties.Status) || "(none)";
      statuses[key] = (statuses[key] ?? 0) + 1;
    }
  }

  manifest.sources[name] = {
    databaseId,
    dataSourceId,
    rows: pages.length,
    columns: columns.length,
    statuses,
    file,
    sha256: createHash("sha256").update(csv).digest("hex"),
  };
  console.log(`  ${file.padEnd(16)} ${pages.length} rows, ${columns.length} columns`);
}

// ---- Directus: the links and IDs a re-import must preserve ----------------
const base = (process.env.DIRECTUS_URL || "").replace(/\/+$/, "");
const token = process.env.DIRECTUS_TOKEN || "";

async function api(endpoint) {
  const response = await fetch(`${base}${endpoint}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${endpoint} -> ${response.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

const links = { capturedAt: new Date().toISOString(), blogProjectPins: [], demoRows: {} };

try {
  const pins = await api(
    "/items/blog_posts_related_projects?limit=-1&fields=blog_posts_id.slug,blog_posts_id.title,projects_id.id,projects_id.slug,projects_id.title",
  );
  links.blogProjectPins = (pins?.data ?? []).map((row) => ({
    blogSlug: row.blog_posts_id?.slug ?? null,
    blogTitle: row.blog_posts_id?.title ?? null,
    projectId: row.projects_id?.id ?? null,
    projectSlug: row.projects_id?.slug ?? null,
    projectTitle: row.projects_id?.title ?? null,
  }));
  console.log(`  blog→project pins: ${links.blogProjectPins.length}`);

  for (const collection of ["projects", "stays"]) {
    const rows = await api(`/items/${collection}?limit=-1&fields=id,slug,title,status`);
    links.demoRows[collection] = (rows?.data ?? [])
      .map((row) => ({ id: row.id, slug: row.slug, title: row.title, status: row.status }))
      .sort((a, b) => a.id - b.id);
  }
  console.log(`  demo rows: ${links.demoRows.projects.length} projects, ${links.demoRows.stays.length} stays`);
} catch (error) {
  links.error = error.message;
  console.warn(`  Directus link capture failed: ${error.message}`);
}

await writeFile(path.join(outDir, "directus-links.json"), JSON.stringify(links, null, 2) + "\n", "utf8");
await writeFile(path.join(outDir, "notion-manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

console.log(`\nWrote CSVs and manifests to ${outDir}`);
