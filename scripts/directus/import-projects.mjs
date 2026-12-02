/**
 * Imports the twenty pilot projects from the Notion cache into Directus.
 *
 * Idempotent: projects are matched by slug, relations are reconciled.
 * Review is deliberately left blank.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { api } from "./client.mjs";

const cacheFile = path.join(
  process.cwd(),
  ".cache",
  "directus",
  "notion-projects.json",
);

const records = JSON.parse(await readFile(cacheFile, "utf8"));

const normalise = (value) =>
  String(value)
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u2010\u2011\u2012\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const slugify = (value) =>
  normalise(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const toIso = (value) => {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T00:00:00.000Z`;
  return value;
};

function deriveMapsUrl(record) {
  if (record.mapsUrl) return record.mapsUrl;
  const query = [record.name, record.locale?.[0], record.country?.[0]]
    .filter(Boolean)
    .join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function deriveInstagramUrl(record) {
  if (record.instagramUrl) return record.instagramUrl;
  const match = /https:\/\/www\.instagram\.com\/[A-Za-z0-9_.]+/.exec(
    record.body ?? "",
  );
  return match ? match[0] : null;
}

async function findOne(collection, field, value) {
  const filter = encodeURIComponent(JSON.stringify({ [field]: { _eq: value } }));
  const result = await api(`/items/${collection}?limit=1&filter=${filter}`);
  return result?.data?.[0] ?? null;
}

async function upsert(collection, field, value, body) {
  const existing = await findOne(collection, field, value);
  if (existing) {
    await api(`/items/${collection}/${existing.id}`, {
      method: "PATCH",
      body,
    });
    return existing.id;
  }
  const created = await api(`/items/${collection}`, { method: "POST", body });
  return created.data.id;
}

async function link(junction, parentField, parentId, childField, childId) {
  const filter = encodeURIComponent(
    JSON.stringify({
      [parentField]: { _eq: parentId },
      [childField]: { _eq: childId },
    }),
  );
  const existing = await api(`/items/${junction}?limit=1&filter=${filter}`);
  if (existing?.data?.length) return;
  await api(`/items/${junction}`, {
    method: "POST",
    body: { [parentField]: parentId, [childField]: childId },
  });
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

console.log("Impact areas");
const impactRows = (await api("/items/impact_areas?limit=-1&fields=id,name")).data;
const impactByName = new Map(
  impactRows.map((row) => [normalise(row.name), row.id]),
);
console.log(`  ${impactByName.size} existing`);

console.log("Project types");
const typeIds = new Map();
for (const record of records) {
  for (const type of record.types ?? []) {
    const key = normalise(type);
    if (typeIds.has(key)) continue;
    const id = await upsert("project_types", "slug", slugify(type), {
      name: String(type).replace(/[\u2010\u2011\u2012\u2013\u2014]/g, "-"),
      slug: slugify(type),
    });
    typeIds.set(key, id);
  }
}
console.log(`  ${typeIds.size} types`);

console.log("Projects");
for (const record of records) {
  const body = {
    title: record.title,
    name: record.name,
    slug: record.slug,
    status: "published",
    country: (record.country ?? []).join(", ") || null,
    locale: (record.locale ?? []).join(", ") || null,
    url: record.url,
    maps_url: deriveMapsUrl(record),
    instagram_url: deriveInstagramUrl(record),
    image: record.image,
    free: Boolean(record.free),
    get_involved: record.getInvolved || null,
    body: record.body || null,
    created_at: toIso(record.created),
    updated_at: toIso(record.updated),
    published_at: toIso(record.published),
    seo: {
      title: record.title,
      meta_description: record.metaDescription ?? "",
      focus_keyphrase: "",
      og_image: "",
      sitemap: { priority: "0.5", change_frequency: "weekly" },
      no_index: false,
      no_follow: false,
      additional_fields: {},
    },
  };

  const id = await upsert("projects", "slug", record.slug, body);

  await clearLinks("projects_impact_areas", "projects_id", id);
  for (const impact of record.impacts ?? []) {
    const impactId = impactByName.get(normalise(impact));
    if (impactId) {
      await link("projects_impact_areas", "projects_id", id, "impact_areas_id", impactId);
    } else {
      console.warn(`  unmatched impact "${impact}" on ${record.slug}`);
    }
  }

  await clearLinks("projects_types", "projects_id", id);
  for (const type of record.types ?? []) {
    const typeId = typeIds.get(normalise(type));
    if (typeId) {
      await link("projects_types", "projects_id", id, "project_types_id", typeId);
    }
  }

  console.log(
    `  ${record.slug}: ${record.body.length} body chars, ${(record.impacts ?? []).length} impacts, ${(record.types ?? []).length} types`,
  );
}

console.log("Done.");
