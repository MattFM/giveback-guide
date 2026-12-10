/**
 * Locations: read once, build the tree in memory.
 *
 * The site derives a location's URL from its `parent` chain rather than trusting
 * the stored `full_path`, so a place added or moved in the Studio still gets the
 * right URL without anyone maintaining a path by hand.
 */

import { readItems } from "@directus/sdk";
import { directus } from "./directus";

export interface RawLocation {
  id: number;
  name: string;
  slug: string | null;
  type: string;
  parent: number | null;
  country_code: string | null;
  intro: string | null;
  image: string | null;
  featured: boolean | null;
  status: string | null;
  seo: Record<string, unknown> | null;
}

export interface LocationNode {
  id: number;
  name: string;
  slug: string;
  /** Slug chain from the root, e.g. `spain/andalusia/seville`. */
  path: string;
  type: "country" | "nation" | "region" | "city" | "area";
  countryCode: string;
  parentId: number | null;
  parentPath: string | null;
  /** Root-first chain of ancestors, excluding this node. */
  ancestors: Array<{ id: number; name: string; slug: string; type: string; path: string }>;
  depth: number;
  intro: string | null;
  image: string | null;
  featured: boolean;
  seo: Record<string, unknown> | null;
}

export function slugify(value: string): string {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/ß/g, "ss")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

let cache: Promise<LocationNode[]> | null = null;

/** Every published location, ordered by depth so parents resolve first. */
export function getLocations(): Promise<LocationNode[]> {
  if (cache) return cache;

  cache = (async () => {
    const rows = (await directus.request(
      readItems("locations", {
        filter: { status: { _eq: "published" } },
        limit: -1,
        fields: [
          "id",
          "name",
          "slug",
          "type",
          "parent",
          "country_code",
          "intro",
          "image",
          "featured",
          "status",
          "seo",
        ],
      }),
    )) as unknown as RawLocation[];

    const byId = new Map<number, LocationNode>();

    // Parents are always shallower, so resolving in id order of depth works.
    const pending = [...rows];
    let guard = 0;
    while (pending.length > 0 && guard < 20) {
      guard += 1;
      for (let index = pending.length - 1; index >= 0; index -= 1) {
        const row = pending[index];
        const parentNode = row.parent ? byId.get(row.parent) : null;
        if (row.parent && !parentNode) continue;

        const slug = (row.slug && row.slug.trim()) || slugify(row.name);
        const path = parentNode ? `${parentNode.path}/${slug}` : slug;

        byId.set(row.id, {
          id: row.id,
          name: row.name,
          slug,
          path,
          type: row.type as LocationNode["type"],
          countryCode: row.country_code ?? "",
          parentId: row.parent ?? null,
          parentPath: parentNode?.path ?? null,
          ancestors: parentNode
            ? [
                ...parentNode.ancestors,
                {
                  id: parentNode.id,
                  name: parentNode.name,
                  slug: parentNode.slug,
                  type: parentNode.type,
                  path: parentNode.path,
                },
              ]
            : [],
          depth: parentNode ? parentNode.depth + 1 : 1,
          intro: row.intro,
          image: row.image,
          featured: Boolean(row.featured),
          seo: row.seo,
        });
        pending.splice(index, 1);
      }
    }

    return [...byId.values()].sort((a, b) => a.path.localeCompare(b.path));
  })();

  return cache;
}

export async function getLocationByPath(): Promise<Map<string, LocationNode>> {
  const rows = await getLocations();
  return new Map(rows.map((row) => [row.path, row]));
}

/**
 * The place a listing should display as its "country": the nation if it has one
 * (England, Scotland, Wales, Northern Ireland), otherwise the country.
 */
export function countryLabel(node: LocationNode): string {
  if (node.type === "country" || node.type === "nation") return node.name;
  const nation = [...node.ancestors].reverse().find((ancestor) => ancestor.type === "nation");
  if (nation) return nation.name;
  const country = node.ancestors.find((ancestor) => ancestor.type === "country");
  return country?.name ?? node.name;
}

export interface TaggedLocation {
  path: string;
  name: string;
  slug: string;
  type: string;
  countryCode: string;
  sort: number;
}

/** Shape a junction row into what the templates read. */
export function toTaggedLocation(node: LocationNode, sort: number): TaggedLocation {
  return {
    path: node.path,
    name: node.name,
    slug: node.slug,
    type: node.type,
    countryCode: node.countryCode,
    sort,
  };
}

/**
 * Display strings for cards, kept as comma-separated strings so the existing
 * `parseCountryList` / `formatLocales` helpers behave exactly as before.
 */
export function derivePlaces(nodes: Array<{ node: LocationNode; sort: number }>): {
  country: string;
  locale: string;
} {
  const countries: string[] = [];
  const locales: string[] = [];

  for (const { node } of [...nodes].sort((a, b) => a.sort - b.sort)) {
    const label = countryLabel(node);
    if (node.type === "country" || node.type === "nation") {
      if (!countries.includes(label)) countries.push(label);
    } else {
      if (!locales.includes(node.name)) locales.push(node.name);
      if (!countries.includes(label)) countries.push(label);
    }
  }

  return { country: countries.join(", "), locale: locales.join(", ") };
}
