/**
 * Astro content loaders for projects, stays and trips, read from Directus.
 *
 * Shares the snapshot-and-fallback pattern the blog loader uses: a successful
 * fetch writes `.cache/directus/<collection>.json`, and a failed fetch reads it
 * back so a Directus outage cannot break a deploy.
 *
 * Locations are joined from the `locations` collection rather than stored as
 * strings, so a listing can be tagged with any number of places and the hub
 * pages can roll them up.
 */

import type { Loader } from "astro/loaders";
import { readItems } from "@directus/sdk";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { directus } from "./directus";
import { derivePlaces, getLocations, toTaggedLocation, type LocationNode } from "./locations";

const CACHE_DIR = path.join(process.cwd(), ".cache", "directus");

type Row = Record<string, unknown>;

const LOCATION_FIELDS = ["sort", { locations_id: ["id"] }];

const PROJECT_FIELDS = [
  "id",
  "title",
  "name",
  "slug",
  "status",
  "body",
  "url",
  "maps_url",
  "instagram_url",
  "gyg_url",
  "viator_url",
  "klook_url",
  "image",
  "image_source",
  "free",
  "get_involved",
  "review",
  "verified",
  "organisation",
  "published_at",
  "created_at",
  "updated_at",
  "reference",
  "seo",
  { locations: LOCATION_FIELDS },
  { types: [{ project_types_id: ["name", "slug"] }] },
  { impact_areas: [{ impact_areas_id: ["name", "slug"] }] },
];

const STAY_FIELDS = [
  "id",
  "title",
  "name",
  "slug",
  "status",
  "body",
  "url",
  "other_url",
  "booking_url",
  "hotels_url",
  "agoda_url",
  "maps_url",
  "instagram_url",
  "image",
  "image_2",
  "image_3",
  "image_source",
  "stock_photo",
  "review",
  "verified",
  "published_at",
  "created_at",
  "updated_at",
  "reference",
  "seo",
  { locations: LOCATION_FIELDS },
  { types: [{ stay_types_id: ["name", "slug"] }] },
  { impact_areas: [{ impact_areas_id: ["name", "slug"] }] },
  { facilities: [{ stay_facilities_id: ["name", "slug"] }] },
];

const TRIP_FIELDS = [
  "id",
  "title",
  "slug",
  "status",
  "body",
  "url",
  "instagram_url",
  "organisation",
  "group_size",
  "image",
  "image_source",
  "verified",
  "published_at",
  "created_at",
  "updated_at",
  "reference",
  "seo",
  { locations: LOCATION_FIELDS },
];

const CONFIG = {
  projects: { fields: PROJECT_FIELDS, junctionField: "projects_id" },
  stays: { fields: STAY_FIELDS, junctionField: "stays_id" },
  trips: { fields: TRIP_FIELDS, junctionField: "trips_id" },
} as const;

type CollectionKey = keyof typeof CONFIG;

/** Junction rows come back either as `{ locations_id: { id } }` or as an id. */
function junctionId(row: Row): number | null {
  const value = row.locations_id as Row | number | null | undefined;
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  return typeof value.id === "number" ? value.id : null;
}

function relatedNames(rows: unknown, field: string): string[] {
  if (!Array.isArray(rows)) return [];
  const names: string[] = [];
  for (const row of rows) {
    const related = (row as Row)[field] as Row | null | undefined;
    const name = related?.name;
    if (typeof name === "string" && name && !names.includes(name)) names.push(name);
  }
  return names;
}

function mapRow(row: Row, locationsById: Map<number, LocationNode>) {
  const tagged = (Array.isArray(row.locations) ? row.locations : [])
    .map((junction) => {
      const id = junctionId(junction as Row);
      const node = id !== null ? locationsById.get(id) : undefined;
      if (!node) return null;
      const sort = typeof (junction as Row).sort === "number" ? ((junction as Row).sort as number) : 0;
      return { node, sort };
    })
    .filter((entry): entry is { node: LocationNode; sort: number } => entry !== null);

  const places = derivePlaces(tagged);
  const seo = (row.seo ?? null) as Record<string, unknown> | null;

  const base = {
    id: row.id as number,
    title: (row.title as string) ?? "",
    slug: (row.slug as string) ?? "",
    status: (row.status as string) ?? "",
    html: (row.body as string) ?? "",
    locations: tagged.map((entry) => toTaggedLocation(entry.node, entry.sort)),
    country: places.country,
    locale: places.locale,
    reference: (row.reference as string) ?? null,
    published: row.published_at ? new Date(row.published_at as string) : new Date(0),
    seo,
  };

  return base;
}

async function readSnapshot<T>(file: string): Promise<T[] | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T[];
  } catch {
    return null;
  }
}

async function writeSnapshot(file: string, rows: unknown): Promise<void> {
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(file, JSON.stringify(rows));
}

type ListingMode = "active" | "closed";

export function directusCollectionLoader(
  collection: CollectionKey,
  mode: ListingMode = "active",
): Loader {
  const closed = mode === "closed";
  const label = closed ? `${collection}-closed` : collection;

  return {
    name: `directus-${label}`,
    async load({ store, logger, parseData, generateDigest }) {
      const cacheFile = path.join(CACHE_DIR, `${label}.json`);
      const config = CONFIG[collection];

      const locations = await getLocations();
      const locationsById = new Map(locations.map((node) => [node.id, node]));

      let rows: Row[];
      try {
        rows = (await directus.request(
          readItems(collection, {
            // Every Closed row keeps a historical page, including rows whose
            // `published_at` was never stamped.
            filter: closed
              ? { status: { _eq: "Closed" } }
              : { status: { _eq: "Published" } },
            sort: ["-published_at"],
            limit: -1,
            fields: config.fields as never,
          }),
        )) as unknown as Row[];
        await writeSnapshot(cacheFile, rows);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.error(`Directus ${label} fetch failed: ${message}`);
        const snapshot = await readSnapshot<Row>(cacheFile);
        if (!snapshot) throw error;
        logger.warn(`Directus unavailable; using the cached ${label} snapshot.`);
        rows = snapshot;
      }

      // The junction read is the silent-failure trap: without permission on the
      // junction collections Directus omits the relation rather than erroring.
      // Closed listings may predate the location migration, so only the active
      // collections fail the build on a missing relation.
      if (
        !closed &&
        rows.length > 0 &&
        !rows.some((row) => Array.isArray(row.locations) && row.locations.length > 0)
      ) {
        throw new Error(
          `Directus returned no locations for any ${collection}. Check the build token's read access to the junction collections.`,
        );
      }

      store.clear();

      for (const row of rows) {
        const mapped = mapRow(row, locationsById);

        const data =
          collection === "projects"
            ? {
                ...mapped,
                name: (row.name as string) ?? null,
                url: (row.url as string) ?? null,
                mapsUrl: (row.maps_url as string) ?? null,
                instagramUrl: (row.instagram_url as string) ?? null,
                gygUrl: (row.gyg_url as string) ?? null,
                viatorUrl: (row.viator_url as string) ?? null,
                klookUrl: (row.klook_url as string) ?? null,
                image: (row.image as string) ?? null,
                imageSource: (row.image_source as string[]) ?? [],
                free: Boolean(row.free),
                getInvolved: (row.get_involved as string) ?? null,
                review: (row.review as string) ?? null,
                verified: (row.verified as string) ?? null,
                organisation: (row.organisation as string) ?? null,
                types: relatedNames(row.types, "project_types_id"),
                impactAreas: relatedNames(row.impact_areas, "impact_areas_id"),
              }
            : collection === "stays"
              ? {
                  ...mapped,
                  name: (row.name as string) ?? null,
                  url: (row.url as string) ?? null,
                  otherUrl: (row.other_url as string) ?? null,
                  bookingUrl: (row.booking_url as string) ?? null,
                  hotelsUrl: (row.hotels_url as string) ?? null,
                  agodaUrl: (row.agoda_url as string) ?? null,
                  mapsUrl: (row.maps_url as string) ?? null,
                  instagramUrl: (row.instagram_url as string) ?? null,
                  image: (row.image as string) ?? null,
                  image2: (row.image_2 as string) ?? null,
                  image3: (row.image_3 as string) ?? null,
                  imageSource: (row.image_source as string[]) ?? [],
                  stockPhoto: Boolean(row.stock_photo),
                  review: (row.review as string) ?? null,
                  verified: (row.verified as string) ?? null,
                  types: relatedNames(row.types, "stay_types_id"),
                  impactAreas: relatedNames(row.impact_areas, "impact_areas_id"),
                  facilities: relatedNames(row.facilities, "stay_facilities_id"),
                }
              : {
                  ...mapped,
                  url: (row.url as string) ?? null,
                  instagramUrl: (row.instagram_url as string) ?? null,
                  organisation: (row.organisation as string) ?? null,
                  groupSize: (row.group_size as string) ?? null,
                  image: (row.image as string) ?? null,
                  imageSource: (row.image_source as string[]) ?? [],
                  verified: (row.verified as string) ?? null,
                };

        const parsed = await parseData({ id: String(mapped.id), data, filePath: `${collection}/${mapped.id}.json` });
        store.set({ id: String(mapped.id), data: parsed, digest: generateDigest(parsed), filePath: `${collection}/${mapped.id}.json` });
      }
    },
  };
}

/** All published locations, for `getCollection("locations")` and the hubs. */
export function directusLocationsLoader(): Loader {
  return {
    name: "directus-locations",
    async load({ store, parseData, generateDigest }) {
      const nodes = await getLocations();
      store.clear();
      for (const node of nodes) {
        const data = {
          name: node.name,
          slug: node.slug,
          path: node.path,
          type: node.type,
          countryCode: node.countryCode,
          parentPath: node.parentPath,
          depth: node.depth,
          intro: node.intro,
          image: node.image,
          featured: node.featured,
          seo: node.seo,
        };
        const parsed = await parseData({ id: node.path, data, filePath: `locations/${node.path}.json` });
        store.set({
          id: node.path,
          data: parsed,
          digest: generateDigest(parsed),
          filePath: `locations/${node.path}.json`,
        });
      }
    },
  };
}
