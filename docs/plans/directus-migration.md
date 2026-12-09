# Directus Migration Plan — Give Back Guide

**Status:** Phase 1 live — blog served from Directus, two-week trial running
**Created:** 30 November 2026
**Last updated:** 2 December 2026
**Scope:** Replace Notion with Directus 12 as the content layer, keep Astro static, keep PocketBase for user data.

---

## Handoff

**Current state.** Phase 1 is live on `giveback.guide`: all 71 posts are served from Directus, and the build deploys through the existing GitHub Action. The read-only build token is in GitHub secrets. SvelteCMS and the preview route are removed. MDX posts remain in the repo for the two-week rollback window.

**Next action.** Use the **Publish site** button on Globals to rebuild when a batch of edits is ready. Run the two-week trial, then decide whether to delete the MDX files and the `directus-pilot` branch.

**Do not start without approval:**

- Any Flow that can trigger a build — manual trigger, schedule, webhook, or `needs_rebuild` — except the approved manual publish button.
- Deleting the MDX posts before the two-week trial ends.
- Deleting the `directus-pilot` branch before the trial ends.
- Any PocketBase change.
- Any schema change to a production instance without a database dump.

Phase 0 has its own guardrails in §3.1. They apply for the whole phase.

---

## 1. Why Directus

The content model is the driver, not the editor.

- Locations need a self-referential hierarchy (UK → nation → region → city), which Notion handles badly and Directus handles natively.
- Projects and stays share Impact Areas and Locations through relations, which Directus models properly.
- Native MCP (Directus 11.12+) gives an agent a permissions-aware content API, with drafts.
- Drafts, revisions, roles, file metadata, Flows and schema snapshots are all things the current setup lacks.

The editor was the open question and is now settled: the built-in WYSIWYG was tested in the Directus sandbox and is acceptable.

---

## 2. Decisions

| Area | Decision |
|---|---|
| Hosting | Directus 12 on Pikapods, EU region, nightly backups. Headless. |
| Licensing | **Open Innovation Grant** — free, full-featured self-hosted licence for organisations under $5M revenue and 50 employees. Annual renewal. |
| Front end | Astro stays fully static. No SSR, no on-demand rendering. |
| Notion | Retire fully, in phases. No permanent two-system parallel run. |
| PocketBase | **Keep.** Auth, saved lists and completion status stay where they are. |
| Images | **Cloudinary stays the CDN.** Store public ID/URL plus alt in Directus. Keep `ResponsiveImage` and the existing presets. |
| Schema shape | Clean fields (`title`, `slug`, `primary_location`, `impact_areas`), not the Notion `pProperty` shape. |
| Blog body | **Native WYSIWYG, stored as HTML.** |
| Listing embeds | Removed from bodies. Replaced by `related_listings` on blog posts. |
| SEO | `@directus-labs/seo-plugin` on blog posts, projects, stays, locations and globals. |
| MCP access | Dedicated content-editor user: read, create, update, drafts. **No deletes, no schema changes.** |
| Staging | **No permanent staging.** Snapshot + database dump + paused nightly build for risky changes. Temporary copy only for locations and blog conversion. |
| Build trigger | Manual button + nightly schedule + `needs_rebuild` flag. **Not built during the pilot.** |
| Missing-content resilience | Build-time fetch plus a durable JSON snapshot, cached in CI, never committed. |

### Editor decision detail

Directus 12's WYSIWYG is Tiptap, stores HTML, and normalises unsupported markup on first edit. It has an official rich-text extension API with a round-trip check.

Flexible Editor was considered and rejected as the default:

- Its main advantage was block insertion, which `related_listings` removes the need for.
- Its cursor-jump issues (#85, #86) are open, and #86 is very recent.
- It adds one M2A junction per body field and needs a custom Astro renderer.

It stays on the shelf as a fallback if the native editor proves too limited for long-form writing.

### The `related_listings` change

All 12 inline embeds are `<ListingEmbed>` pointing at **projects**, across 10 posts. Every one already sits at the end of a "Giving back in…" section.

Replace them with an optional `related_listings` M2M field on blog posts:

1. Pinned listings first, in editor-chosen order.
2. Automatic place matches (`findRelatedListings`) fill the remaining slots to a maximum of three, excluding duplicates.
3. Empty field = current automatic behaviour, so most posts need no data entry.
4. Section still hides when there is nothing to show.

Benefits: internal links preserved, no duplicate links, project pages can gain "As seen in" backlinks, no build failure from a bad slug.

Cost: mid-article card placement is lost. Only `is-lille-worth-visiting` uses two cards in two different sections; inline prose links cover the in-context route.

---

## 3. Phase 0 — Pilot and testing

**Purpose:** decide with Jade whether the Directus Studio is a good fit for the actual workflow, and with Matt whether a real build renders correctly. Nothing is committed to production in this phase.

**Gate:** explicit go/no-go from Matt and Jade. Phase 1 does not start until then.

### 3.1 Guardrails

These are hard constraints for the whole phase.

- **No Flows.** No manual publish trigger, no 18:00 schedule, no `needs_rebuild` flag, no webhooks. Nothing exists that can start a build.
- **No push to `main`.** Work on a branch or worktree. `deploy.yml` runs only on `main`, `workflow_dispatch`, and `repository_dispatch: sveltia-cms-publish`.
- **No `pnpm run deploy` and no `wrangler deploy`.** Local `pnpm dev` only, and optionally a local `pnpm run build` which writes `dist/` and stops there.
- **The pilot pod has no CI credentials** — no GitHub token, no deploy hook, no repository dispatch.
- **MCP testing only against the pilot instance**, still with deletes disabled.
- `main` keeps reading Notion and MDX throughout. The Directus loader lives on the branch.

Worth restating for Jade: publishing an item in Directus only sets a status field. It does not touch the live site. Draft → review → publish → revision can all be tested safely.

### 3.2 Instance setup

- Directus 12 on Pikapods, EU region, backups on, Postgres if offered (SQLite acceptable for a pilot).
- Users: Matt as admin, Jade as editor, plus a separate migration token for the import.
- Install `@directus-labs/seo-plugin`.
- No Flexible Editor install initially. Native WYSIWYG only.
- OIG grant application can run in parallel; the pilot fits inside Core limits.

**Needed from Matt:** the instance URL and a **migration token**, not the admin password.

### 3.3 Collections for the pilot

Blog-focused, plus enough listings for the related section to be meaningful.

| Collection | Notes |
|---|---|
| `blog_posts` | title, slug, description, body (WYSIWYG/HTML), published_at, updated_at, tags (M2M), authors (M2M), cover_image (Cloudinary), destinations (interim), related_listings (M2M, optional), seo (JSON), status |
| `authors` | name, slug, bio, avatar, links |
| `blog_tags` | name, slug, description — mirrors `src/lib/blog-tags.ts` |
| `impact_areas` | name, code, description, category, status |
| `projects` | as-is plus **nullable** `primary_location` and `locations` |
| `stays` | as-is plus **nullable** `primary_location` and `locations` |
| `globals` | site_name, site_description, social_profiles, default SEO, contact_email, `needs_rebuild` (unused in pilot) |
| `redirects` | from, to, status_code, note |

Locations are **not** built in the pilot. The nullable location fields on listings exist now so the listings import does not have to be repeated later.

Design assets stay in code: the gradient and SVG icon maps in `src/utils/impactAreas.ts` are not content.

### 3.4 Content

- **Five posts:** `is-lille-worth-visiting` (two embeds, images), `morocco-travel-guide` (affiliate links, duplicate link), `budapest-13-things-know-go` (table), `vegan-glasgow-scotland` (YouTube), plus one plain image-heavy post. A sixth, `carbon-offsetting-apps-for-travel`, covers the `<Button>` conversion.
- All tags, authors and impact areas.
- 10–20 listings so the related section has something to match.
- Globals.

### 3.5 Tests, in order

1. **Round-trip.** Import a real post, open it, save with no changes, diff. This is the make-or-break test.
2. **Typing and autosave.** A few hundred words, pause, continue. Check content versions do not disturb the cursor.
3. **Images.** Cloudinary URLs survive as HTML and still become `srcset` through a build-time transform.
4. **Edge cases.** Two tables, one YouTube embed, affiliate links, relative and absolute links.
5. **SEO tab.** Title, description, slug and keyphrase read the HTML body sensibly.
6. **Related listings.** Pins, automatic fill, no duplicates, hub link intact.
7. **MCP.** A real content query and a draft edit as the scoped user.
8. **Phone.** Fix a typo, save, confirm on the site.
9. **Resilience.** Stop Directus, build from the snapshot.
10. **Licence.** Grant applied, correct tier reported.

### 3.6 Go/no-go criteria

Go only if all four hold:

- Content survives a save without loss or normalisation damage.
- The editor is pleasant enough that Jade would choose it over Notion.
- The built page matches what is live today.
- MCP and mobile quick edits are workable.

No-go if the build is fragile, the HTML conversion loses structure, or the writing experience would push you back to Notion. A no-go is cheap at this stage.

### 3.7 Pilot findings (30 November 2026)

**Passed**

- **Round-trip.** The Lille post was opened in the Studio and saved. The stored body went from 21,585 to 21,503 characters, and the only difference was newlines between block elements (`</p>\n<p>` → `</p><p>`). No headings, links, images or lists were lost.
- **Rendering.** `/directus-preview/` renders six posts through `BlogPostLayout`. Body images become Cloudinary `srcset` sets, the Budapest table survives, the YouTube embed and five `<Button>`s become links, and pinned related listings appear before country matches.
- **Resilience.** With `DIRECTUS_URL` pointed at a dead host, the preview still served from `.cache/directus/` in 158ms.
- **MCP.** Registry mode exposes `search`, `execute` and `schema`. The scoped user read the six posts, created a draft, and was refused a delete with "Delete actions are disabled". The test draft was removed with the admin token.
- **SEO.** The plugin is installed and configured on blog posts, projects, stays and globals, with the keyphrase reading `body`.
- **Dashboard.** "Content health" in Insights: published, draft, missing-SEO and project metrics; projects by country; recently updated; posts by year. SEO was prefilled for four posts, leaving two deliberate gaps for the metric to surface.
- **Project data.** 20 projects with name, title, country, locale, types, impacts, URL, maps URL, image, free, the three dates, body and SEO. Review is intentionally blank. Instagram and Get Involved are only partially populated (12/20 and 15/20) because the Notion records genuinely lack them.
- **Licence.** `/server/info` reports the OIG entitlement with production enabled.

**Open**

- **Cloudinary images render in the Studio (resolved 3 Dec 2026).** Pikapods exposed `CONTENT_SECURITY_POLICY_DIRECTIVES__IMG_SRC`, which now allows `res.cloudinary.com`. Earlier the admin CSP was `img-src 'self' data: blob: …` and blocked previews; the public site was never affected.
- **MCP policy scope.** The scoped user cannot see `globals` or `redirects`. Fine for the pilot; widen deliberately if the agent should manage them.
- **Jade's evaluation** on desktop and phone, including creating a post and inserting an image.
- **Phone quick edit** through the responsive Studio.

**Notes**

- Directus has no rich-text display, so a Body column in the list view is never useful. Judge posts by title, status, date and the SEO chip.
- Converted `<Button>`s are plain links. Phase 1 should restore styling with a Custom Formats class.
- Content collections use native Content and SEO tabs (`group-tabs`). Group fields need `special: ["alias", "group", "no-data"]`; without `no-data` the API tries to select them as columns.
- Status fields use the native `labels` display, with draft, published and archived choices.

---

## 4. Phase 1 — Blog migration and SEO

**Gate:** pilot approved by Matt and Jade (2 December 2026).

**Goal:** all 71 posts served from Directus at the same URLs, edited in the Tiptap WYSIWYG with SEO fields, for a two-week production trial. Reversible at any point.

### 4.1 Extraction

- `scripts/directus/import-blog.mjs` reads every `src/content/blog/*.mdx`.
- Parse frontmatter; render Markdown to HTML with `createMarkdownProcessor`.
- Component conversion:
  - `<ListingEmbed>` → a `related_projects` relation; remove from the body. The card appears in the existing related-listings section at the bottom.
  - `<Button>` → `<a>` carrying Bearnie's exact utility classes and tokens, plus `not-prose`. No new CSS.
  - `<YouTube>` → a native `<iframe>` stored in Directus; the build swaps it for the `lite-youtube` click-to-play facade already used by the site.
- Images:
  - No caption splitting. Keep alt as authored; fall back to the post title when empty.
  - Fetch intrinsic dimensions with Cloudinary `fl_getinfo` once per unique image; cache to `.cache/directus/image-dimensions.json`.
  - Write real `width`/`height`; send width-only transforms so images keep their natural aspect ratio. No 3:2 crop.
- SEO: `seo.title` from the title, `seo.meta_description` from the description, for every post.
- Dry run first: write a JSON preview and a report of leftovers, unknown tags, missing assets and thin alt text. Review before writing to Directus.

### 4.2 Loader and content config

- `src/lib/directus-loader.ts`: custom Astro loader for `blog`.
  - Deep query: tags, authors, related projects/stays.
  - Map to the existing blog data shape plus `html`.
  - Snapshot to `.cache/directus/blog.json`; fall back when the API is unavailable.
  - **Junction reads matter.** The build policy must have read access to `blog_posts_tags`, `blog_posts_authors`, `blog_posts_related_projects` and the other junctions; without it Directus silently omits the relations. The loader now fails loudly if no published post has tags or authors.

### 4.2.1 Editor settings and dates

- **Body:** `noContainerParagraphs` and `keepLegacyAttributes` accept the imported Markdown (tight lists, table cells, iframe attributes), so the WYSIWYG no longer locks read-only.
- **`updated_at`:** uses the `date-updated` special, so it changes on every save.
- **`created_at`:** uses `date-created`, read-only, backfilled from each post's published date. (The backfill touched `updated_at`; the original values were restored from the import cache.)
- **`published_at`:** set on first publication by the `Set first published date` flow — event hook on `items.create`/`items.update` → Run Script (current time) → Update Items (published posts with a null date). Tested for create-as-published and draft → publish.
- **Destinations:** interim JSON place data; a field note explains it is replaced by Locations.
- `src/content.config.ts`: replace the `glob` loader with `directusLoader`; add `html`.
- Projects and stays stay on `notionLoader`.

### 4.3 Rendering

- `src/pages/blog/[slug].astro`: `set:html` with `transformBodyImages`, replacing `render(post)`.
- Keep tag pages, pagination, RSS and `findRelatedPosts` on `getCollection("blog")`.
- Add prose styles only for converted buttons and responsive iframes.
- Pagefind indexes the rendered HTML as before.

### 4.4 SEO

- Render `seo.title`, `seo.meta_description` and `seo.no_index` in `BaseHead`/`BlogPostLayout`, with the current generated values as fallbacks.
- Verify canonical URLs, structured data, OG tags and sitemap output against the live site.

### 4.5 Cleanup

- **SvelteCMS:** delete `public/cms/`; remove `sveltia-cms-publish` from `.github/workflows/deploy.yml`.
- **Preview:** delete `src/pages/directus-preview/`; remove the sitemap exclusion. Keep `src/lib/directus*.ts`.
- **Branch:** commit, merge, then delete `directus-pilot`. Do not delete before the work exists in git.

### 4.6 Deployment and trial

- Create a read-only build user in Directus; store its token as a GitHub Actions secret, not the admin token.
- **CI uses the Pikapods origin URL** (`https://advanced-coati.pikapod.net`) because Cloudflare's managed challenge blocks GitHub Actions on the custom domain. The Studio stays on `db.giveback.guide`.
- Add `DIRECTUS_URL` and `DIRECTUS_TOKEN` secrets.
- Rebuilds use `workflow_dispatch` during the trial. No Flows yet.
- Keep MDX posts for the two-week rollback window.
- **Publish button (done).** A manual Flow `Publish site` on `globals`, hidden from the normal flow buttons (`location: "hidden"`, not `"none"` — Presentation Links only renders flows it considers runnable, and `"none"` makes the button invisible), triggered from a Button Links field on the Globals item. It POSTs a `repository_dispatch` (`directus-publish`) to GitHub, with a confirmation dialog. The request operation currently uses the maintainer's `gh` OAuth token (repo scope); replace it with a dedicated fine-grained PAT when convenient by re-running `scripts/directus/publish-flow.mjs` with `GITHUB_TOKEN`.

### 4.7 Verification

- All 71 URLs return 200; titles, descriptions, canonicals and OG tags match or improve.
- Spot-check the 10 component posts, 2 table posts, the YouTube post and an image-heavy post.
- Tag pages, pagination, RSS, related posts/listings and search.
- `pnpm build` locally; record build time.
- `pnpm seo:links` and `pnpm seo:schema` pass.
- No `ListingEmbed`/`Button`/`YouTube` markup reaches the HTML.

**Exit criteria:** all 71 posts render from Directus, the build is green, no URL or SEO regressions, and MDX remains available as the rollback path.

**Deferred:** the button rich-text extension is **built** at `directus-extensions/gb-button`; it awaits SFTP upload and enabling on the body field. The six imported buttons remain plain anchors.

---

## 5. Phase 2 — Build triggers and snapshot resilience

**Gate:** blog is live from Directus.

1. Add `needs_rebuild` handling: event hooks on published content set it; the publish flow clears it.
2. Manual "Publish site now" button on a `site_publish` singleton, with confirmation.
3. Nightly flow at 18:00 Europe/London that builds only when `needs_rebuild` is true.
4. Deploy hook: `repository_dispatch` to the existing workflow. Add a `directus-publish` type alongside `sveltia-cms-publish`.
5. Debounce so a bulk edit session results in one build.
6. Commit the snapshot workflow: live fetch, `.cache/directus/snapshot.json`, CI cache, `pnpm content:snapshot`, never committed.
7. Document the pause procedure for migrations.

**Exit criteria:** an editor can publish a batch of work and trigger exactly one build, and a build still succeeds with Directus offline.

---

## 6. Phase 3 — Listings import

> **Superseded (8 December 2026).** Phases 3, 4 and 5 are replaced by
> [`listings-and-locations.md`](./listings-and-locations.md), which covers the
> listings import, the shared Locations hierarchy and the Notion retirement in
> one staged plan. The notes below are kept for the reasoning only; the new plan
> is authoritative.

**Gate:** Phase 1 and 2 stable.

1. Import projects and stays as-is, including images, booking links, reviews, facilities and stay types.
2. Populate `impact_areas` relations.
3. Leave `primary_location` and `locations` null.
4. Update `ProjectCard`, `StayCard`, listing pages, country and locale hubs to the clean field names.
5. Move listings off the Notion loader; keep Notion read-only as a fallback until verified.
6. Verify all 496 listings, country counts, URL structure, redirects and pagination.

**Exit criteria:** listings render identically, Notion is no longer required for listings, and no URL changes.

---

## 7. Phase 4 — Locations hierarchy

> **Superseded (8 December 2026).** See
> [`listings-and-locations.md`](./listings-and-locations.md) §6. The model below
> is kept as background; note that the `primary_location` idea was dropped in
> favour of ordering on a junction.

**Gate:** listings stable.

This is the risky one. Follow the change rules in section 10.

1. Build `locations`: `name`, `slug`, `path` (unique, parent-aware), `type`, `parent`, `status`, `intro`, `aliases`, `image`, SEO fields.
2. Import the UK hierarchy and the countries, regions and cities actually referenced by content.
3. Handle duplicate names under different parents (Valencia, Spain vs Valencia, Venezuela) through `path`, not `slug` alone.
4. Backfill `primary_location` and `locations` on listings; add `destinations` locations to blog posts.
5. Derive URLs and breadcrumbs from `path`. Replace the interim country/locale matching in `src/utils/related.ts`.
6. Generate location hub pages.
7. Keep redirects for any URL that changes.

**Exit criteria:** every listing has a primary location, related content matches on hierarchy not string equality, and no live URL breaks.

---

## 8. Phase 5 — Retire Notion

> **Superseded (8 December 2026).** The retirement steps are folded into
> [`listings-and-locations.md`](./listings-and-locations.md) Stage 7, once
> listings and locations are both served from Directus.

**Gate:** all content served from Directus.

1. Remove `src/lib/notion-loader.ts` and the Notion environment variables.
2. Delete or archive the Notion backup script and docs that describe the old flow.
3. Final content audit: nothing left only in Notion.
4. Keep one exported Notion archive for reference.

PocketBase is untouched throughout.

---

## 9. Deferred or rejected

- **Replacing PocketBase.** Rejected for now: no native OTP, and item-level permission rules are paywalled on Core.
- **Flexible Editor.** Fallback only.
- **Builder/M2A page builder.** Wrong shape for prose.
- **Markdown bodies.** Viable fallback if WYSIWYG disappoints, since prose-only Markdown keeps the remark pipeline working.
- **Permanent staging pod.** Not needed.
- **Directus as the image CDN.** Cloudinary stays.
- **True live preview.** WYSIWYG is not site preview. Would need a preview deployment or iframe integration; revisit later.
- **The SEO plugin as a substitute for SEO work.** It is an editor, not a fix. Titles, descriptions, structured data, alt text, sitemap rules and canonical URLs remain code work.

---

## 10. Working rules

**Schema changes**

- Additive (new optional field, new collection): production directly, snapshot first.
- Rename, remove, type change, relation or constraint change, data move: database dump + pause the nightly build + change schema and code in one window. Rehearse on a temporary local or temporary pod copy for the locations and blog conversions.
- Production MCP user never has schema access.

**Content safety**

- Pikapods nightly S3 backups are the real backup.
- The snapshot is build resilience, not a backup.
- Snapshot before any flow or schema change.

**Editing**

- Schema changes outside editing hours.
- Pause the nightly build during migrations.

---

## 11. Open questions

- Postgres vs SQLite on Pikapods for the pilot and for production.
- Whether `destinations` survives as an interim field or is replaced wholesale by locations in Phase 4.
- Whether any post genuinely needs a mid-article listing card (only `is-lille-worth-visiting` is a candidate).
- Preview expectations: if Jade wants to see the page design while editing, that is a separate project.

---

## 12. Reference

| Path | Relevance |
|---|---|
| `src/content.config.ts` | current blog, project and stay schemas |
| `src/lib/notion-loader.ts` | existing fetch and render pipeline; source for migration HTML |
| `src/utils/related.ts` | `findRelatedListings`, `findRelatedPosts`, `findPostsForPlace` |
| `src/layouts/BlogPostLayout.astro` | existing related listings and related posts sections |
| `src/components/content/ListingEmbed.astro` | component to retire |
| `src/mdx-components.ts` | MDX component registry |
| `src/utils/remark-responsive-images.mjs` | Markdown image transform; will not see HTML bodies |
| `src/components/ui/Image/ResponsiveImage.astro` | Cloudinary image pipeline |
| `src/utils/impactAreas.ts` | impact-area design assets, staying in code |
| `src/consts.ts` | fallbacks for Directus globals |
| `src/utils/schema.ts` | structured data generation |
| `.github/workflows/deploy.yml` | deploy triggers to be aware of |
| `docs/plans/roadmap.md` | locations plan and SEO roadmap |

---

## Progress

| Date | Phase | What changed | By |
|---|---|---|---|
| 30 Nov 2026 | — | Plan agreed after the sandbox editor test; moved into `docs/plans/`. Still awaiting the pilot instance. | Matt + agent |
| 30 Nov 2026 | 0 | Instance connected. Pilot schema created (8 collections, 6 junctions). Seeded 6 posts, 17 projects, 2 stays, 4 tags, 2 authors, 19 impact areas. Preview route renders at `/directus-preview/`; server-side round-trip clean; snapshot fallback verified. Awaiting Studio round-trip by Matt and Jade, SEO plugin install and MCP setup. | Agent |
| 30 Nov 2026 | 0 | Studio round-trip passed on the Lille post (whitespace-only change). SEO plugin installed and wired on four collections. MCP connected with a scoped user; read and create verified, delete blocked. Content and SEO tabs, status badges and SEO chip display added. Blocker: Pikapods must expose `CONTENT_SECURITY_POLICY_DIRECTIVES__IMG_SRC` for Cloudinary previews. | Agent |
| 30 Nov 2026 | 0 | "Content health" Insights dashboard added (7 panels). SEO prefilled for four posts, two left as gaps. Panel data verified through the API. | Agent |
| 1 Dec 2026 | 0 | Projects schema completed for the pilot: `summary` and `booking_url` removed; name, URL, maps, Instagram, Get Involved, three dates and a `project_types` taxonomy added. All 20 projects imported from Notion with bodies and SEO. Instagram and Get Involved have genuine source gaps. | Agent |
| 2 Dec 2026 | 1 | Blog migrated: all 71 posts imported from MDX with bodies, SEO, tags, authors and pinned listings. The site reads the blog from Directus through a custom loader; the build is green (1,302 pages). SvelteCMS and the preview route removed. Awaiting a read-only build token in CI, then the first production deploy. | Agent |
| 2 Dec 2026 | 1 | Deployed live. CI reads Directus through the Pikapods origin because Cloudflare challenges GitHub Actions on the custom domain. Live checks: 71 posts, RSS 71 items, pinned listings, responsive images, YouTube facade, buttons; `/cms/` and `/directus-preview/` return 404. Two-week trial started. | Agent |
| 2 Dec 2026 | 1 | Publish site button added on Globals (Button Links + manual Flow). It dispatches `repository_dispatch` and the dispatched deploy succeeded. Uses the `gh` OAuth token for now; rotate to a dedicated PAT. | Agent |
| 2 Dec 2026 | 1 | Fixed the empty categories and authors: the build token lacked read on the M2M junction collections, so Directus stripped them silently. Granted junction reads to the build and MCP policies and added a loader guard. | Agent |
| 2 Dec 2026 | 1 | SEO polish: `no_follow` now reaches the robots meta (verified), the Article schema uses the SEO description, tag slugs strip punctuation (`News & Updates` → `/blog/news-updates/`), and tag pages emit an ItemList. | Agent |
| 2 Dec 2026 | 1 | Content settings: the WYSIWYG accepts tight lists and legacy iframe attributes; `updated_at` auto-updates; `published_at` is stamped on first publication by a Flow (tested on create and draft → publish); Destinations note added. | Agent |
| 2 Dec 2026 | 1 | Added `created_at` (auto-fill on create) and backfilled the 71 posts from their published dates. Restored the original `updated_at` values after the backfill touched them. | Agent |
| 2 Dec 2026 | 1 | Built the GB Button rich-text extension: a toolbar action prompts for URL and label and stores a Bearnie-styled anchor. Packaged for SFTP; awaiting upload and field enablement. | Agent |
| 2 Dec 2026 | 1 | Updated `AGENTS.md` and `README.md` for the Directus content layer, publishing flow, environment variables and extension; refreshed the plans index and a stale code comment. | Agent |
| 3 Dec 2026 | 1 | Fixed the missing Publish site button: the flow used `location: "none"`, which Presentation Links treats as not runnable, so it rendered only the field note. Changed to `"hidden"`. | Agent |
| 3 Dec 2026 | 1 | Pikapods set `CONTENT_SECURITY_POLICY_DIRECTIVES__IMG_SRC`; Cloudinary images now render in the Studio editor. Blocker closed. | Matt + Pikapods |
