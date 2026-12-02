# Give Back Guide

A travel-focused platform built with Astro that helps users discover meaningful ways to give back to the places they visit through animal sanctuaries, cultural exchanges, social impact projects, and sustainable travel experiences.

## Tech Stack

- **Framework**: Astro 5 with Static Site Generation
- **Styling**: TailwindCSS 4 with Bearnie tokens and `@tailwindcss/typography`
- **Content**: Directus 12 (blog) and Notion (projects and stays), read at build time
- **User data**: PocketBase (self-hosted)
- **Images**: Cloudinary
- **Deployment**: Cloudflare Workers (via Wrangler)
- **Search**: Pagefind

## Content

- **Blog**: Directus collection `blog_posts`, edited in the Studio at
  `https://db.giveback.guide`. Bodies are HTML from the Tiptap editor and are
  read at build time by `src/lib/directus-loader.ts`. The 71 MDX files in
  `src/content/blog/` are the rollback copies from the migration and are no
  longer loaded.
- **Projects and stays**: Notion databases, loaded at build time via
  `src/lib/notion-loader.ts`. Both are scheduled to move to Directus.
- **Publishing**: press **Publish site** in Directus to rebuild and deploy, or
  push to `main`. There is no scheduled build yet.

The migration state, decisions and working rules live in
[`docs/plans/directus-migration.md`](./docs/plans/directus-migration.md).

## Project Structure

### Root Configuration Files
- `astro.config.mjs` - Astro configuration with MDX, sitemap, and Pagefind
- `package.json` - Dependencies and scripts
- `tsconfig.json` - TypeScript configuration
- `wrangler.jsonc` - Cloudflare Workers deployment config
- `directus-extensions/` - Directus extensions (the GB Button rich-text extension)

### Data

- **Directus** holds the blog. The build reads it with a read-only token; the
  site itself stays fully static.
- **Notion** still holds projects and stays.
- **PocketBase** holds user data: saved lists, list items and completion status.
  Migrations live in `pb_migrations/`.
- Legacy SQL migrations from the Supabase era remain in `migrations/` for
  reference only.

### Source Code (`/src/`)

- `consts.ts` - Global constants (site title, description)
- `content.config.ts` - Content collection schemas and loaders

#### Components (`/src/components/`)

- `bearnie/` - Bearnie component library (theme imported by `global.css`)
- `content/` - Cards and content display (`BlogPostCard`, `ProjectCard`, `StayCard`, …)
- `design/` - Design-system page content
- `features/` - Feature-specific UI (save, ads, newsletter, popups)
- `layout/` - Header, footer, navigation, page headers
- `sections/` - Homepage and listing sections
- `ui/` - Reusable UI (Button, Dropdown, Pagination, InfiniteScroll)
- `utility/` - Non-visual components (Analytics, SkimlinksScript)

#### Layouts (`/src/layouts/`)
- `MainLayout.astro` - Base site layout
- `BlogPostLayout.astro` - Blog post layout and SEO
- `ProjectPage.astro` - Project detail layout
- `StayPage.astro` - Accommodation detail layout
- `GenericPage.astro` - Standard content page layout

#### Utilities (`/src/lib/`)
- `auth.ts` - Authentication handling
- `completed.ts` - Completion tracking
- `lists.ts` - User list management
- `pocketbase.ts` - PocketBase client configuration
- `directus.ts` - Directus SDK client and content types
- `directus-loader.ts` - Directus blog loader with snapshot fallback
- `directus-html.ts` - Build-time image and YouTube transforms
- `notion-loader.ts` - Notion loader for projects and stays
- `blog-tags.ts` - Canonical blog tags, descriptions and slugs
- `supabase.ts` - Legacy Supabase client (kept for rollback reference)

#### Pages (`/src/pages/`)

- `index.astro` - Homepage
- `blog/` - Listing, tag pages and individual posts
- `projects/`, `stays/` - Paginated listings and detail pages
- `account/`, `login.astro`, `verify.astro` - Authentication and account
- `about/`, `for-businesses/`, `feedback/` - Content and business pages
- `rss.xml.js` - RSS feed
- `api/items.json.ts` - Items API endpoint

#### Other
- `utils/` - Cloudinary, SEO, schema, related-content and image helpers
- `styles/` - `global.css` and the Bearnie theme tokens
- `scripts/` - Repository scripts (Directus, SEO checks, Notion backup)

## Key Features

1. **Content Management**: Directus for the blog, Notion for projects and stays, RSS feeds
2. **Search**: Integrated Pagefind for fast site search
3. **User Authentication**: PocketBase-powered OTP auth system (self-hosted)
4. **Saved Lists**: Users can save and organize content
5. **Responsive Images**: Cloudinary integration with skeleton loading
6. **Filtering**: Multiple dropdown filters for projects and stays
7. **Multi-language Support**: Locale-based filtering
8. **Social Impact Tracking**: Impact areas and completion tracking

## Development Commands

```bash
pnpm dev         # Start development server
pnpm build       # Build for production (needs DIRECTUS_TOKEN)
pnpm preview     # Preview the production build locally
pnpm deploy      # Build and deploy to Cloudflare Workers
```

Content changes do not need a code deploy: press **Publish site** in the
Directus Studio. Schema and maintenance scripts live in `scripts/directus/`; see
[`AGENTS.md`](./AGENTS.md) for the full list.

## Deployment

Deployed on Cloudflare Workers using Wrangler, with static assets served from
the `dist` directory. Every push to `main` deploys, and a `repository_dispatch`
of type `directus-publish` (sent by the Studio's **Publish site** button) runs
the same workflow. The workflow builds, verifies listing integrity, then
deploys.

## Documentation

- [`AGENTS.md`](./AGENTS.md) - Development conventions and content architecture
- [`docs/plans/directus-migration.md`](./docs/plans/directus-migration.md) - Authoritative migration plan
- [`docs/plans/technical-seo-plan.md`](./docs/plans/technical-seo-plan.md) - SEO plan and status
- [`docs/notion-backup.md`](./docs/notion-backup.md) - Notion backup procedure
