# AGENTS.md - Development Guidelines for AI Coding Agents

## Build/Lint/Test Commands

```bash
# Development
pnpm dev                    # Start Astro dev server (runs continuously)
pnpm run build              # Production build (needs DIRECTUS_TOKEN; see Environment Variables)

# Content and data
pnpm run astro              # Direct Astro CLI access
pnpm run notion:backup      # Manual Notion backup (see docs/notion-backup.md)
pnpm run directus:schema    # Apply the Directus schema (idempotent; writes no content)
pnpm run directus:seed      # Seed Directus reference data and sample content
pnpm run directus:roundtrip # Verify a Directus read/write round trip

# SEO checks (run against a completed build)
pnpm run seo:audit
pnpm run seo:schema
pnpm run seo:links
pnpm run seo:listings

# Search Console (needs GSC_SERVICE_ACCOUNT_JSON; see Environment Variables)
pnpm run seo:gsc          # pull 16 months of data to .cache/gsc/
pnpm run seo:gsc-index    # index status for every blog URL Google knows
pnpm run seo:triage       # join GSC to Directus posts -> .cache/gsc/triage.csv
pnpm run seo:alts         # images whose alt repeats the post title
pnpm run seo:body-links   # internal links in post bodies that do not resolve
```

One-off maintenance scripts live in `scripts/directus/` and run directly with
Node against `.env`, for example `node scripts/directus/content-settings.mjs`.
They change the production Directus instance, so read the file header first and
take a snapshot before running one.

**Testing**: No formal test suite. Use manual testing:
- `pnpm dev` for development testing (runs continuously - **build verification not required**)
- Test auth flows via `/login` and `/account/dashboard`
- Browser console testing for client-side features
- **Note**: User runs dev mode continuously; build verification is unnecessary as Astro dev server updates in real-time

## Code Style Guidelines

### Language & Conventions
- **UK English required** for all user-facing text (prioritise, colour, organise, etc.)
- Technical terms remain US English where standard (e.g., `color` in CSS)
- TypeScript strict mode enabled with `strictNullChecks: true`
- Use modern ES6+ syntax and async/await patterns

### Component Architecture
```
src/components/
├── bearnie/     # Bearnie component library (theme imported by global.css)
├── content/     # Content display cards (BlogPostCard, ProjectCard, StayCard)
├── design/      # Design-system page content (login, onboarding, verify, ads)
├── features/    # Feature-specific (save/, ads/, popups/)
├── layout/      # Site structure (Header, Footer, NavigationDrawer)
├── sections/    # Homepage sections (HomeSplitHero, LatestPosts, SplitHero)
├── ui/          # Reusable UI (Button, InfiniteScroll, Pagination, Dropdown/)
└── utility/     # Non-visual (Analytics, SkimlinksScript)
```

### Import Patterns
- Astro components: Use direct imports for `.astro` files
- Client-side scripts: Use `.client.js` suffix for interactive features
- MDX components: Global imports via `src/mdx-components.ts` (no per-file imports needed)
- Keep imports organized: third-party → internal → relative imports

### Naming Conventions
- **Blog**: Directus `blog_posts` fields (`title`, `slug`, `body`, `published_at`); bodies are HTML, not MDX frontmatter
- **Projects**: `p` prefix (`pTitle`, `pCountry`, `pSlug`) - Notion database
- **Stays**: `s` prefix (`sTitle`, `sCountry`, `sSlug`) - Notion database
- Components: PascalCase (`ProjectCard.astro`, `SaveToList.astro`)
- Functions: camelCase (`getCurrentUser()`, `createMagicURLSession()`)
- Variables: camelCase, descriptive names
- Constants: UPPER_SNAKE_CASE for environment variables and config

### Styling & UI
- **TailwindCSS 4** with `@tailwindcss/typography` plugin
- Use semantic HTML5 elements (header, nav, main, section, article, aside, footer)
- All interactive elements must be keyboard accessible
- Dark mode support via `dark:` classes (no theme toggle currently)
- Three-tier visual system defined in `src/styles/global.css`
- Bearnie theme tokens defined in `src/styles/bearnie.css` (imported by `global.css`)

### Image Handling
- **Cloudinary** is the image CDN; `ResponsiveImage.astro` renders the widths
- Presets: `card`, `hero`, etc. defined in `src/utils/cloudinary.ts`
- **Directus blog bodies** are transformed at build by `src/lib/directus-html.ts`:
  - `<img>` keeps its natural aspect ratio, gets a width-only Cloudinary
    transform, real `width`/`height` from `fl_getinfo`, and lazy loading
  - YouTube `<iframe>`s become the `lite-youtube` click-to-play facade
  - Captions are not used; the alt text carries the description
- MDX pages (the two `about/` pages and the retained blog rollback files) still
  auto-convert `![alt](url)` via `src/utils/remark-responsive-images.mjs`

### Accessibility Requirements (WCAG 2.1 AA)
- Semantic HTML structure with proper heading hierarchy
- ARIA labels/roles where native HTML insufficient
- Focus indicators visible and clear
- Color contrast ratios: 4.5:1 normal text, 3:1 large text
- No reliance on color alone to convey information
- Proper alt text for images (`alt=""` for decorative)
- Keyboard navigation for all interactive elements

### Static Site Generation Pattern
All dynamic routes must use `getStaticPaths()`:
```typescript
export async function getStaticPaths() {
  const projects = await getCollection('projects');
  return projects.map((project) => ({
    params: { slug: project.data.properties.pSlug },
    props: project,
  }));
}
```

Blog entries are flatter: use `post.data.slug` rather than
`post.data.properties.*`. Everything is still resolved at build time; no route
may render on demand.

### Error Handling
- Use try-catch blocks for async operations
- Graceful fallbacks for missing data
- User-friendly error messages (UK English)
- Console logging for debugging (remove in production)
- API rules for all Pocketbase user data collections

### URL Patterns
- All routes use trailing slashes (`trailingSlash: 'always'`)
- Blog: `/blog/[slug]/`, `/blog/[tag]/[...page]/`
- Projects: `/projects/[slug]/`, `/projects/[country]/[...page]/`, `/projects/[country]/[locale]/[...page]/`
- Stays: `/stays/[slug]/`, `/stays/[country]/[...page]/`, `/stays/[country]/[locale]/[...page]/`

### Content Management
- **Blog**: Directus collection `blog_posts`, edited in the Studio at
  `https://db.giveback.guide`. Bodies are HTML from the Tiptap WYSIWYG. Read at
  build time by `src/lib/directus-loader.ts` and exposed through
  `getCollection("blog")`; the site remains fully static.
- **Projects/Stays**: Notion databases loaded at build time
  (`src/lib/notion-loader.ts`). These migrate later; their schemas still use the
  `p*`/`s*` property shape.
- **Legacy blog MDX**: `src/content/blog/` holds the 71 pre-Directus files as
  the trial rollback path. They are **not** loaded; editing them changes nothing.
- **Snapshot**: the loader writes `.cache/directus/blog.json` on every
  successful fetch (gitignored) and falls back to it if the API is unavailable.
  The build logs a warning when the snapshot is used; a stale snapshot is a
  content problem, not a success.
- **Status**: only Directus `published` posts and Notion `Published` listings
  are built.
- **Blog tags**: the canonical names and descriptions live in
  `src/lib/blog-tags.ts`; the tag rows live in Directus `blog_tags`. A tag must
  exist in both. Tags absent from `BLOG_TAGS` are filtered out of cards, paths
  and descriptions.
- **Blog SEO**: `@directus-labs/seo-plugin` on `blog_posts` (`seo.title`,
  `seo.meta_description`, `no_index`, `no_follow`), with code fallbacks. Do not
  append the brand to blog SEO titles.
- **Dates**: `published_at` is stamped on first publication by a Directus Flow,
  `updated_at` changes on save, and `created_at` is set on creation.

### Directus
- Hosted on Pikapods (Postgres, EU, nightly backups). Headless only; the Studio
  is the editing surface. Astro never renders on demand.
- **CI uses the Pikapods origin URL** (`https://advanced-coati.pikapod.net`)
  because Cloudflare's managed challenge blocks GitHub Actions on the custom
  domain. The Studio stays on `db.giveback.guide`.
- CI authenticates with a **read-only build user**. Its policy must include read
  access to the junction collections (`blog_posts_tags`, `blog_posts_authors`,
  `blog_posts_related_projects`, …), or Directus silently drops the relations.
  The loader fails loudly if no published post has tags or authors.
- **Publishing**: Matt presses **Publish site** on Globals (a Button Links field
  driving a manual Flow). It dispatches `repository_dispatch` type
  `directus-publish`, which runs the normal deploy workflow. There is no
  scheduled build yet. Editors do not have access to Globals, so they save and
  ask for a build.
- **MCP user**: content only — read, create, update, drafts. No item deletes
  (junction rows are the exception, since that is how a relation is removed)
  and no schema changes.
- **Editor role (Jade)**: four policies — studio access (comments, notifications,
  saved layouts), listings (projects, stays and trips, including delete),
  read-only taxonomies, and locations (add, edit and remove). Settings, blog,
  Flows and taxonomy editing are absent rather than locked. `parent` and
  `status` are withheld on locations, so a new place stays a draft until Matt
  places it in the tree; a Flow notifies him, attributed to the editor who
  added it. Codified in `scripts/directus/editor-access.mjs` and
  `location-notification.mjs`.
- **Schema changes**: additive fields/collections can go straight to production
  after a snapshot. Renames, removals, type or relation changes need a database
  dump, a paused build and a rehearsal. See
  `docs/plans/directus-migration.md` §10.
- **GB Button extension**: `directus-extensions/gb-button` adds the toolbar
  Button action (prompts for URL and label, emits a Bearnie-styled anchor). It
  must be installed on the pod and enabled on the Body field.
- **Cloudinary previews in the Studio** work now that Pikapods has set
  `CONTENT_SECURITY_POLICY_DIRECTIVES__IMG_SRC` to allow `res.cloudinary.com`.
  That is a pod-level environment setting, not part of this repository.

### Authentication & User Data
- Pocketbase OTP authentication via `src/lib/pocketbase.ts`
- User state in localStorage, accessed via `getCurrentUser()`
- API rules protect collections: `lists`, `list_items`, `user_item_status`
- Client-side hydration for interactive features

### Performance Considerations
- Static-first approach with minimal client-side JavaScript
- Responsive image optimization with multiple widths
- Pagefind integration for fast client-side search
- Lazy loading for images and components where appropriate

### Code Quality
- TypeScript strict mode with proper type definitions
- Avoid `any` types - use proper interfaces/types
- Comment complex logic but keep code self-documenting
- Follow existing patterns in codebase for consistency
- Use Astro's island architecture for interactive components

### TypeScript Strict Mode Compliance (Client-Side Scripts)
When writing JavaScript in `<script>` tags within `.astro` files, the project uses strict TypeScript configuration (`astro/tsconfigs/strict` with `strictNullChecks: true`). This enforces additional type safety requirements:

1. **Always type function parameters** - Prevent implicit `any`:
   ```typescript
   // Bad: function showStatus(message) { ... }
   // Good: function showStatus(message: string) { ... }
   ```

2. **Type variables without inference** - Declare types for variables that can't be inferred:
   ```typescript
   // Bad: let pagefind;
   // Good: let pagefind: any;  // or better, define a proper interface
   ```

3. **Use proper DOM element types** - `document.getElementById()` returns `HTMLElement | null`, cast to specific types when needed:
   ```typescript
   // Bad: const input = document.getElementById("search-input");
   // Good: const input = document.getElementById("search-input") as HTMLInputElement | null;
   ```

4. **Handle null checks explicitly** - Elements may not exist:
   ```typescript
   // Bad: statusEl.textContent = message;
   // Good: if (statusEl) { statusEl.textContent = message; }
   ```

5. **Type event targets properly** - Event targets need explicit casting:
   ```typescript
   // Bad: searchInput?.addEventListener("input", (e) => { const value = e.target.value; });
   // Good: searchInput?.addEventListener("input", (e) => { 
   //   const target = e.target as HTMLInputElement; 
   //   const value = target.value; 
   // });
   ```

6. **Define interfaces for complex objects** - Use interfaces for data structures:
   ```typescript
   interface SearchResult {
       url: string;
       title: string;
       excerpt: string;
   }
   ```

### Environment Variables
Server-side (never `PUBLIC_`-prefixed, so they are not shipped to the browser):
- `DIRECTUS_URL` - Directus base URL (CI uses the Pikapods origin)
- `DIRECTUS_TOKEN` - read-only build token for Directus; the build throws without it
- `DIRECTUS_MCP_TOKEN` - local MCP content-editor token; not used by the build
- `NOTION_TOKEN` - Notion integration token (projects and stays only)
- `PROJECTS_NOTION_DATABASE_ID` - Projects database ID
- `STAYS_NOTION_DATABASE_ID` - Stays database ID
- `BLOG_NOTION_DATABASE_ID` - legacy; the blog no longer reads Notion
- `GSC_SERVICE_ACCOUNT_JSON` - path to the Search Console service account key
  (`.secrets/`, gitignored). Read-only `siteRestrictedUser`; used by the
  `seo:gsc*` scripts only, never by the build.
- `GSC_SITE` - optional property override, e.g. `sc-domain:giveback.guide`

Public:
- `PUBLIC_POCKETBASE_URL` - PocketBase instance URL (auth and user data)
- `PUBLIC_WORKER_URL` - Cloudflare Worker origin

Local values live in `.env` (gitignored). CI gets the same names from GitHub
secrets and variables; see `.github/workflows/deploy.yml`.

## Key Development Notes

- **Dev server runs continuously** - don't prompt to start unless needed
- **Blog content changes do not need a code deploy.** Press **Publish site** in
  Directus; the workflow fetches fresh content. Code or pipeline changes deploy
  on push to `main` (or `workflow_dispatch`).
- **Do not edit `src/content/blog/*.mdx` expecting a site change.** The blog
  reads Directus; the MDX files are the rollback copies until the trial ends.
- **Directus is production.** There is no permanent staging instance, so treat
  schema scripts and maintenance scripts as production changes.
- **Database migrations are manual** via the PocketBase admin UI or
  `pb_migrations` JS files
- **Deployments**: push to GitHub → GitHub Action → Cloudflare Workers. The
  Action also runs `seo:listings` after the build and fails on a broken listing.
- Always test accessibility before completing UI changes
- When in doubt, follow existing patterns in similar components

## Critical Files

- `src/content.config.ts` - Content schemas; Directus blog loader, Notion projects/stays
- `src/lib/directus-loader.ts` - Directus blog fetch, field mapping, snapshot fallback
- `src/lib/directus.ts` - Directus SDK client and content types
- `src/lib/directus-html.ts` - Build-time image and YouTube transforms for blog HTML
- `src/lib/notion-loader.ts` - Notion projects/stays loader (migrating later)
- `src/lib/pocketbase.ts` - Authentication and database helpers
- `src/lib/blog-tags.ts` - Canonical blog tags, descriptions and slugs
- `scripts/directus/` - Schema, import, token, flow and maintenance scripts
- `directus-extensions/gb-button/` - Rich-text Button extension (source and zip)
- `.github/workflows/deploy.yml` - Build, listing check and deploy; the
  `directus-publish` dispatch target
- `src/layouts/BlogPostLayout.astro` - Blog SEO, byline and related listings
- `src/components/` - All UI components
- `src/utils/remark-responsive-images.mjs` - MDX image transformation
- `src/mdx-components.ts` - Global MDX components
- `src/styles/global.css` - Custom theme and Tailwind configuration
- `src/styles/bearnie.css` - Bearnie component library theme tokens
- `astro.config.mjs` - Astro configuration and integrations
- `wrangler.jsonc` - Cloudflare Workers settings (used by GitHub Action)
- `docs/plans/directus-migration.md` - Authoritative migration state and rules
