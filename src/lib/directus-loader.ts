/**
 * Astro content loader for the Directus blog.
 *
 * Fetches published posts with their relations, writes a snapshot to
 * .cache/directus/, and falls back to it when the API is unavailable.
 * The site keeps using getCollection("blog").
 */

import type { Loader } from "astro/loaders";
import { readItems } from "@directus/sdk";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { directus, type DirectusBlogPost } from "./directus";
import { derivePlaces, getLocations } from "./locations";

const cacheFile = path.join(process.cwd(), ".cache", "directus", "blog.json");

const FIELDS = [
  "*",
  { tags: [{ blog_tags_id: ["name"] }] },
  { authors: [{ authors_id: ["name"] }] },
  // `country` and `locale` are derived from the locations tree below, because
  // they are no longer stored as strings on the listing.
  {
    related_projects: [
      {
        projects_id: [
          "id",
          "name",
          "title",
          "slug",
          "image",
          { locations: ["sort", { locations_id: ["id"] }] },
        ],
      },
    ],
  },
  {
    related_stays: [
      {
        stays_id: ["id", "title", "slug", "image", { locations: ["sort", { locations_id: ["id"] }] }],
      },
    ],
  },
];

/** Resolve a listing's junction rows into display place strings. */
function placesFor(
  listing: { locations?: Array<{ sort?: number; locations_id?: { id?: number } | number | null }> | null } | null,
  locationsById: Map<number, Awaited<ReturnType<typeof getLocations>>[number]>,
) {
  const tagged = (listing?.locations ?? [])
    .map((junction) => {
      const raw = junction?.locations_id;
      const id = typeof raw === "number" ? raw : raw?.id;
      const node = typeof id === "number" ? locationsById.get(id) : undefined;
      if (!node) return null;
      return { node, sort: typeof junction?.sort === "number" ? junction.sort : 0 };
    })
    .filter((entry): entry is { node: NonNullable<typeof entry>["node"]; sort: number } => entry !== null);

  const places = derivePlaces(tagged);
  return { country: places.country || null, locale: places.locale || null };
}

async function fetchPosts(): Promise<DirectusBlogPost[]> {
  const posts = await directus.request(
    readItems("blog_posts", {
      filter: { status: { _eq: "published" } },
      sort: ["-published_at"],
      fields: FIELDS,
    }),
  );

  return posts as unknown as DirectusBlogPost[];
}

async function readSnapshot(): Promise<DirectusBlogPost[] | null> {
  try {
    return JSON.parse(await readFile(cacheFile, "utf8")) as DirectusBlogPost[];
  } catch {
    return null;
  }
}

async function writeSnapshot(posts: DirectusBlogPost[]): Promise<void> {
  await mkdir(path.dirname(cacheFile), { recursive: true });
  await writeFile(cacheFile, JSON.stringify(posts));
}

export function directusBlogLoader(): Loader {
  return {
    name: "directus-blog",
    async load({ store, logger, parseData, generateDigest }) {
      let posts: DirectusBlogPost[];

      try {
        posts = await fetchPosts();
        await writeSnapshot(posts);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        const details = error as {
          status?: number;
          errors?: unknown;
          response?: { status?: number };
        };
        logger.error(
          `Directus blog fetch failed: ${message || "(empty)"} status=${
            details.status ?? details.response?.status ?? "?"
          } errors=${JSON.stringify(details.errors ?? null)}`,
        );

        const snapshot = await readSnapshot();
        if (!snapshot) throw error;
        logger.warn(
          "Directus API unavailable; using the cached blog snapshot.",
        );
        posts = snapshot;
      }

      store.clear();

      const hasAnyTags = posts.some((post) => (post.tags ?? []).length > 0);
      const hasAnyAuthors = posts.some(
        (post) => (post.authors ?? []).length > 0,
      );

      if (posts.length > 0 && !hasAnyTags && !hasAnyAuthors) {
        throw new Error(
          "Directus returned no tags or authors for any post. Check the build token's read access to the blog_posts_tags and blog_posts_authors junction collections.",
        );
      }

      const locationRows = await getLocations();
      const locationsById = new Map(locationRows.map((node) => [node.id, node]));

      for (const post of posts) {
        const publishedAt = post.published_at ?? post.updated_at ?? null;

        const data = {
          title: post.title,
          description: post.description ?? "",
          slug: post.slug,
          published: new Date(publishedAt ?? Date.now()),
          lastUpdated: new Date(
            post.updated_at ?? publishedAt ?? Date.now(),
          ),
          tags: (post.tags ?? [])
            .map((relation) => relation.blog_tags_id?.name)
            .filter((name): name is string => Boolean(name)),
          authors: (post.authors ?? [])
            .map((relation) => relation.authors_id?.name)
            .filter((name): name is string => Boolean(name)),
          coverImage: post.cover_image ?? undefined,
          destinations: post.destinations ?? [],
          html: post.body ?? "",
          seo: post.seo ?? null,
          relatedProjects: (post.related_projects ?? [])
            .map((relation) => relation.projects_id)
            .filter(
              (
                project,
              ): project is NonNullable<typeof project> => Boolean(project),
            )
            .map((project) => ({ ...project, ...placesFor(project, locationsById) })),
          relatedStays: (post.related_stays ?? [])
            .map((relation) => relation.stays_id)
            .filter(
              (stay): stay is NonNullable<typeof stay> => Boolean(stay),
            )
            .map((stay) => ({ ...stay, ...placesFor(stay, locationsById) })),
        };

        const parsed = await parseData({ id: post.slug, data });

        store.set({
          id: post.slug,
          data: parsed,
          digest: generateDigest(parsed),
        });
      }
    },
  };
}
