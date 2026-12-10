/**
 * Which location pages exist, and where to send someone otherwise.
 *
 * The hub threshold (three or more listings, or `featured`, or an ancestor of
 * one of those) is one rule, so it lives in one place. Every link to a location
 * goes through `resolveLocationHref`, which walks up to the nearest page that
 * exists. That way a listing in a village with one entry still links somewhere
 * useful instead of 404ing.
 */

import { getCollection } from "astro:content";

interface HubState {
  built: Set<string>;
  counts: Map<string, number>;
}

let cache: Promise<HubState> | null = null;

function compute(): Promise<HubState> {
  if (cache) return cache;

  cache = (async () => {
    const [locations, projects, stays] = await Promise.all([
      getCollection("locations"),
      getCollection("projects"),
      getCollection("stays"),
    ]);

    const within =
      (locationPath: string) =>
      (listing: { data: { locations: Array<{ path: string }> } }) =>
        listing.data.locations.some(
          (tagged) => tagged.path === locationPath || tagged.path.startsWith(`${locationPath}/`),
        );

    const counts = new Map<string, number>();
    for (const location of locations) {
      const match = within(location.data.path);
      counts.set(location.data.path, projects.filter(match).length + stays.filter(match).length);
    }

    // Every country and nation with something in it gets a page, so no listing
    // is reachable only through the paginated collection index. Regions and
    // cities keep the threshold: those are where one-listing places pile up.
    const built = new Set<string>();
    for (const location of locations) {
      const total = counts.get(location.data.path) ?? 0;
      const isCountry = location.data.type === "country" || location.data.type === "nation";
      if ((isCountry && total >= 1) || total >= 3 || location.data.featured) {
        built.add(location.data.path);
      }
    }

    // A page needs its ancestors to exist for breadcrumbs to resolve.
    const parentOf = new Map(locations.map((row) => [row.data.path, row.data.parentPath]));
    for (const path of [...built]) {
      let parent = parentOf.get(path) ?? null;
      while (parent) {
        built.add(parent);
        parent = parentOf.get(parent) ?? null;
      }
    }

    return { built, counts };
  })();

  return cache;
}

export async function getBuiltLocationPaths(): Promise<Set<string>> {
  return (await compute()).built;
}

export async function getLocationCounts(): Promise<Map<string, number>> {
  return (await compute()).counts;
}

/** The href for a place, or the nearest ancestor that actually has a page. */
export async function resolveLocationHref(path: string): Promise<string> {
  const built = await getBuiltLocationPaths();
  let candidate = path;
  while (candidate) {
    if (built.has(candidate)) return `/locations/${candidate}/`;
    candidate = candidate.includes("/") ? candidate.slice(0, candidate.lastIndexOf("/")) : "";
  }
  return "/locations/";
}
