/**
 * Directus SDK client for build-time reads.
 *
 * Server-only: DIRECTUS_URL and DIRECTUS_TOKEN are deliberately not
 * PUBLIC_-prefixed, so Astro never ships them to the browser.
 */

import { createDirectus, rest, staticToken } from "@directus/sdk";

const url =
  process.env.DIRECTUS_URL ??
  (import.meta.env.DIRECTUS_URL as string | undefined) ??
  "https://db.giveback.guide";
const token =
  process.env.DIRECTUS_TOKEN ??
  (import.meta.env.DIRECTUS_TOKEN as string | undefined);

if (!token) {
  throw new Error(
    "DIRECTUS_TOKEN is missing. Set it in .env locally or as a build secret.",
  );
}

if (!url || !token) {
  throw new Error(
    "DIRECTUS_URL and DIRECTUS_TOKEN must be set to read content from Directus.",
  );
}

export interface DirectusDestination {
  country: string;
  region?: string;
  city?: string;
}

export interface DirectusListing {
  id: number;
  name: string | null;
  title: string;
  slug: string;
  image: string | null;
  /** Junction rows; the loader turns these into display place strings. */
  locations?: Array<{ sort?: number; locations_id?: { id?: number } | number | null }> | null;
  country?: string | null;
  locale?: string | null;
}

export interface DirectusBlogPost {
  id: number;
  title: string;
  slug: string;
  description: string | null;
  body: string | null;
  published_at: string | null;
  updated_at: string | null;
  cover_image: string | null;
  destinations: DirectusDestination[] | null;
  status: string;
  seo: Record<string, unknown> | null;
  tags: Array<{ blog_tags_id: { name: string; slug: string } | null }> | null;
  authors: Array<{ authors_id: { name: string; slug: string } | null }> | null;
  related_projects: Array<{ projects_id: DirectusListing | null }> | null;
  related_stays: Array<{ stays_id: DirectusListing | null }> | null;
}

export interface DirectusSchema {
  blog_posts: DirectusBlogPost[];
  projects: DirectusListing[];
  stays: DirectusListing[];
}

export const directus = createDirectus<DirectusSchema>(url)
  .with(staticToken(token))
  .with(rest());
