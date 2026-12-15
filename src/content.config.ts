import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { directusBlogLoader } from "./lib/directus-loader";
import { directusCollectionLoader, directusLocationsLoader } from "./lib/directus-listings-loader";

// Directus blog collection (content managed in Directus)
const blog = defineCollection({
  loader: directusBlogLoader(),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    slug: z.string(),
    published: z.coerce.date(),
    lastUpdated: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    authors: z.array(z.string()).default(["Matt", "Jade"]),
    coverImage: z.string().url().optional(),
    /**
     * The places a post is about, as an interim structure. Blog locations are
     * moved onto the shared Locations tree in a later pass; matching still uses
     * these strings for now.
     */
    destinations: z
      .array(
        z.object({
          country: z.string(),
          region: z.string().optional(),
          city: z.string().optional(),
        }),
      )
      .default([]),
    /** Rendered HTML body from the Directus WYSIWYG. */
    html: z.string(),
    /** Directus SEO plugin payload. */
    seo: z
      .object({
        title: z.string().nullable().optional(),
        meta_description: z.string().nullable().optional(),
        no_index: z.boolean().nullable().optional(),
        no_follow: z.boolean().nullable().optional(),
      })
      .passthrough()
      .nullable()
      .default(null),
    /** Pinned listings from the old inline ListingEmbed components. */
    relatedProjects: z
      .array(
        z.object({
          id: z.number(),
          name: z.string().nullable().optional(),
          title: z.string(),
          slug: z.string(),
          image: z.string().nullable(),
          country: z.string().nullable(),
          locale: z.string().nullable(),
        }),
      )
      .default([]),
    relatedStays: z
      .array(
        z.object({
          id: z.number(),
          title: z.string(),
          slug: z.string(),
          image: z.string().nullable(),
          country: z.string().nullable(),
          locale: z.string().nullable(),
        }),
      )
      .default([]),
  }),
});

const seoSchema = z
  .object({
    title: z.string().nullable().optional(),
    meta_description: z.string().nullable().optional(),
    no_index: z.boolean().nullable().optional(),
    no_follow: z.boolean().nullable().optional(),
  })
  .passthrough()
  .nullable()
  .default(null);

/** A place a listing is tagged with. */
const locationTag = z.object({
  path: z.string(),
  name: z.string(),
  slug: z.string(),
  type: z.string(),
  countryCode: z.string(),
  sort: z.number(),
});

const listingBase = {
  id: z.number(),
  title: z.string(),
  slug: z.string(),
  status: z.string(),
  /** Rendered HTML body. */
  html: z.string(),
  /** The places this listing operates in, in display order. */
  locations: z.array(locationTag).default([]),
  /** Display strings derived from `locations`, e.g. "England" / "Leeds, York". */
  country: z.string().default(""),
  locale: z.string().default(""),
  /** PRO-### / STA-### / TRIP-###, the saved-list identity. */
  reference: z.string().nullable().default(null),
  published: z.coerce.date(),
  seo: seoSchema,
};

const projectSchema = z.object({
  ...listingBase,
  name: z.string().nullable().default(null),
  url: z.string().nullable().default(null),
  mapsUrl: z.string().nullable().default(null),
  instagramUrl: z.string().nullable().default(null),
  gygUrl: z.string().nullable().default(null),
  viatorUrl: z.string().nullable().default(null),
  klookUrl: z.string().nullable().default(null),
  image: z.string().nullable().default(null),
  imageSource: z.array(z.string()).default([]),
  free: z.boolean().default(false),
  getInvolved: z.string().nullable().default(null),
  review: z.string().nullable().default(null),
  verified: z.string().nullable().default(null),
  organisation: z.string().nullable().default(null),
  types: z.array(z.string()).default([]),
  impactAreas: z.array(z.string()).default([]),
});

const staySchema = z.object({
  ...listingBase,
  name: z.string().nullable().default(null),
  url: z.string().nullable().default(null),
  otherUrl: z.string().nullable().default(null),
  bookingUrl: z.string().nullable().default(null),
  hotelsUrl: z.string().nullable().default(null),
  agodaUrl: z.string().nullable().default(null),
  mapsUrl: z.string().nullable().default(null),
  instagramUrl: z.string().nullable().default(null),
  image: z.string().nullable().default(null),
  image2: z.string().nullable().default(null),
  image3: z.string().nullable().default(null),
  imageSource: z.array(z.string()).default([]),
  stockPhoto: z.boolean().default(false),
  review: z.string().nullable().default(null),
  verified: z.string().nullable().default(null),
  types: z.array(z.string()).default([]),
  impactAreas: z.array(z.string()).default([]),
  facilities: z.array(z.string()).default([]),
});

const projects = defineCollection({
  loader: directusCollectionLoader("projects"),
  schema: projectSchema,
});

const stays = defineCollection({
  loader: directusCollectionLoader("stays"),
  schema: staySchema,
});

/**
 * Listings marked Closed. They keep their pages as a historical record, but are
 * kept out of the active collections so hubs, search, related listings and
 * feeds cannot pick them up by accident.
 */
const closedProjects = defineCollection({
  loader: directusCollectionLoader("projects", "closed"),
  schema: projectSchema,
});

const closedStays = defineCollection({
  loader: directusCollectionLoader("stays", "closed"),
  schema: staySchema,
});

const trips = defineCollection({
  loader: directusCollectionLoader("trips"),
  schema: z.object({
    ...listingBase,
    url: z.string().nullable().default(null),
    instagramUrl: z.string().nullable().default(null),
    organisation: z.string().nullable().default(null),
    groupSize: z.string().nullable().default(null),
    image: z.string().nullable().default(null),
    imageSource: z.array(z.string()).default([]),
    verified: z.string().nullable().default(null),
  }),
});

const locations = defineCollection({
  loader: directusLocationsLoader(),
  schema: z.object({
    name: z.string(),
    slug: z.string(),
    path: z.string(),
    type: z.string(),
    countryCode: z.string(),
    parentPath: z.string().nullable(),
    depth: z.number(),
    intro: z.string().nullable().default(null),
    image: z.string().nullable().default(null),
    featured: z.boolean().default(false),
    seo: seoSchema,
  }),
});

export const collections = {
  blog,
  projects,
  stays,
  trips,
  locations,
  closedProjects,
  closedStays,
};
