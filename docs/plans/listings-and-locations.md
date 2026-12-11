# Listings and Locations Migration — Notion to Directus

**Status:** Stage 6 deployed live (10 December 2026). Stage 7 waiting on a settling period.
**Created:** 8 December 2026
**Last updated:** 10 December 2026
**Scope:** Move Projects, Stays and Trips out of Notion into Directus, with a shared
Locations hierarchy, for every row regardless of status.
**Supersedes:** Phases 3, 4 and 5 of [`directus-migration.md`](./directus-migration.md).
That plan's Phase 1 (blog) and Phase 2 (build triggers) still stand.

---

## Handoff

**Current state.** The blog is live from Directus. Projects and stays are still
read from Notion at build time by `src/lib/notion-loader.ts`, filtered to
`Status = Published`. Directus holds 20 demo projects and 2 demo stays, all of
which are genuine copies of Notion rows (verified: 20/20 and 2/2 by slug), plus
12 blog→project pins that point at them. Trips was shared with the Notion
integration on 8 December and is inventoried in §2.1: 21 rows, none published.

**Stage 0 is complete** (9 December 2026), and the baseline was re-captured after
the midday rebuild so it describes a healthy site. Schema, permissions, a
1,241-page baseline crawl, three Notion CSVs and the link/ID record are all in
`docs/migration-snapshots/2026-12-09/`, with a report at `README.md` in that
folder. That folder is **gitignored** — it contains a live credential copied from
Directus flow operations, and it was removed from git history on 9 December. One
item is outstanding from Stage 0: **confirming the Pikapods database dump**, which
must be done before Stage 4.

**Stage 1 is complete** (9 December 2026). Every row of Projects, Stays and Trips
plus both taxonomies is in `.cache/notion/raw/`, with 1,214 page bodies rendered
to HTML. No failures, no unresolved relations, every Published row has a body.
Run it again with `pnpm migration:extract`; bodies are cached by
`last_edited_time`, so a re-run takes seconds.

**Stage 2 is complete and approved** (9 December 2026).
`data/locations.seed.json` holds 922 locations (104 countries, 4 nations, 332
regions, 482 cities) built from 756 distinct values. Nothing needs a decision; 35
inferred rows are listed in `docs/migration/location-problems.md` for a skim and
become follow-up 1 in §15. Every invariant is enforced by
`pnpm migration:locations`, which rebuilds and verifies the tree.

**Stage 6 is deployed live** (10 December 2026). The site reads every collection
from Directus and builds 1,086 pages: 495 listings at their existing URLs, 407
location pages, and 621 redirects. Live checks pass — listings, location pages,
type lists and blog posts all return 200, old hubs 301 to the right place, and
`/api/items.json` still carries all 495 saved-list ids. Notion remains configured
as the rollback copy until Stage 7.

**Next action.** Let it settle for a week or two with Notion still in place as a
rollback path, then approve **Stage 7** — remove the Notion loader, the env vars
and the legacy MDX files, and close the migration. Watch Search Console for
redirect errors in the meantime.

**Do not start without approval:**

- Any write to Directus, including the schema in Stage 4.
- Deleting the demo projects, stays, taxonomies or blog pins.
- Removing `destinations` from `blog_posts`.
- Changing any URL, redirect or `astro.config.mjs` sitemap rule.
- Deleting `src/lib/notion-loader.ts` or the Notion environment variables.
- Any change to PocketBase.
- Pressing **Publish site** on Globals from Stage 4 onwards without telling me —
  it would deploy whatever state the content layer is in at that moment.

Notion is read-only throughout. Nothing in this plan writes to Notion.

---

## 1. What this plan does

Three jobs, done in one sequence because they cannot be separated cleanly:

1. **Migrate every Project and Stay row** from Notion into Directus — all 1,089
   projects and 104 stays, every property, every body, every relation, every
   status. Not just the 496 that are published.
2. **Build a shared Locations hierarchy** that the listings, the blog and Trips
   all reference, so a place exists once. Countries follow **ISO 3166-1**
   strictly (§6.5).
3. **Move the site onto those records** without changing listing URLs or
   breaking saved lists.

Trips is a skeleton content type — 21 rows, none published (§2.1). Its schema is
designed in Stage 3b and delivered in Stage 8, so it does not block the listings.

---

## 2. What is actually in Notion

Measured against the live API on 8 December 2026, not estimated.

| Source | Rows | Published | Notes |
|---|---|---|---|
| Projects | **1,089** | 440 | 649 non-published across 9 statuses |
| Stays | **104** | 55* | 49 non-published across 7 statuses |
| Trips | **21** | **0** | Skeleton; see §2.1 |
| Project Types | 12 | — | with descriptions |
| Impact Areas | 19 | — | with descriptions and an order |
| "Give Back DB (1)" ×4 | 131 each | — | legacy schema; 4 copies; out of scope |

**Project status distribution**

| Status | Rows | Slugs | Will ever be public? |
|---|---|---|---|
| Published | 440 | 440 | Yes |
| Pending | 268 | 265 | Possibly |
| Incomplete | 149 | 0 | Possibly |
| To Check | 91 | 13 | Possibly |
| Repository | 37 | 0 | No — a holding pen |
| Closed | 31 | 13 | No |
| AI Query | 24 | 12 | No — pipeline state |
| Rejected | 24 | 7 | No |
| AI Rejected | 14 | 0 | No |
| Not Sure | 11 | 4 | Possibly |

**Stay status distribution:** Published 55, Incomplete 20, Pending 14, Rejected 6,
Closed 3, To Check 2, Repository 2, AI Query 2.

\* 56 at the first survey on 8 December. "The Gray Barn" was moved from Published
to Incomplete that afternoon, and a production rebuild on 9 December brought the
live site into line, so the deployed baseline and Notion now both report 55 — see
`docs/migration-snapshots/2026-12-09/README.md`, which retains the pre-rebuild
capture for comparison.

**Slug coverage.** 754 of 1,089 projects and 72 of 104 stays have a slug. Every
published project has one; one published stay ("The Gray Barn") does not.

**Duplicate slugs.** Three pairs collide (`akha-ama-coffee`,
`refugee-voices-tours`, `i-love-coffee`). Two of those pairs contain a published
row, so the published row must keep the slug and the other gets a suffix.

**Same organisation, several rows.** 17 URLs appear on more than one project.
The largest: Trash Hero (12 rows), GreenKayak (6), Migrantour (5), Invisible
Cities (3), Loaf (2). There are also four organisations duplicated as separate
published listings (Redwings, Million Mile Clean, Marine Conservation Society,
Social Bite).

**Property fill rate** (projects): `pTitle` 1,061 · `pURL` 1,066 · `pCountry`
1,068 · `pLocale` 943 · `pCity` 663 · `pRegion` 232 · `pImageURL` 460 ·
`pImpacts` 761 · `pTypes` 907 · `pGetInvolved` 447 · `pMapsURL` 247 ·
`pInstagramURL` 78 · `pReview` 6 · `pVerifier` 0.

Full property lists, with types, are in §7.

### 2.1 Trips — now visible

Shared with the integration on 8 December 2026. It is a skeleton, not a mature
database, which changes how much effort it deserves.

| Property | Fill (of 21) | Note |
|---|---|---|
| `tTitle` | 21 | |
| `tURL` | 21 | Every row has a website |
| `tID` | 21 | **`prefix: null`** — bare numbers, not `TRIP-1` |
| `tCountries` | 18 | Same messy list as projects (76 values, UK nations included) |
| `tOrg` | 16 | |
| `tSlug` | 10 | |
| `Internal Notes` | 7 | |
| `tInstagramURL` | 5 | |
| `tVerify` | 2 | |
| `Status` | 20 | All non-published: Incomplete 17, Pending 2, To Check 1, none 1 |
| `tImageURL` | **0** | No images at all |
| `tPublished` | **0** | |
| `tGroupSize` | 0 | |
| `pName`, `pLocale`, `pCity` | 1 each | Reuses project field names |
| `tVerifier` | 0 | |

What that means:

- **No impact areas and no types.** Trips has neither relation, so the listings
  model is genuinely thinner here. Do not invent them.
- **No `pRegion`.** Only `tCountries` plus the rarely-used `pCity`.
- **Inconsistent naming** — `tCountries` for country but `pLocale`/`pCity` for
  places. Normalised in the new schema, not carried over.
- **No reference prefix.** Since nothing is published and nothing is saved,
  assign `TRIP-<n>` at import rather than keeping bare numbers (§7.4).
- **Three Trips share a URL with a Project** — Kiri Adventures, Spiti Ecosphere,
  Leswa Ethiopia Tour. One row's own notes say it is "listed under projects and
  live on the website but might fit better under tours". So a listing can
  legitimately exist in two collections; the model must not forbid it, and the
  migrations must not treat it as a duplicate to resolve.
- **The field-level work is small.** 21 rows, none public, no images. Trips is a
  schema decision plus a data entry backlog, not a migration risk.

---

## 3. What is wrong with the location data

This is the reason the migration cannot be a straight copy.

**Countries are not countries.** 76 distinct values, including:

- `UK`, `England`, `Scotland`, `Wales`, `Northern Ireland` as five separate
  "countries", used inconsistently. 113 published listings carry a UK nation;
  111 also carry `UK`. Two carry the nation alone.
- `Turkiye` and `Türkiye`, `USA`, `South Korea` (projects) vs
  `Republic of Korea` (stays), `Turkey` (stays) vs `Türkiye` (projects).
- `Panana` (typo), `Eriteria` (typo).
- Islands used as countries: `Corfu`, `Madeira`, `Bali`, `Hong Kong`,
  `Dutch Caribbean`.
- 21 projects have no country at all.

**ISO 3166-1 resolves almost all of this** (§6.5). Every value above is either a
country with a code, a subdivision without one, or a grouping that is not a place
at all. Adopting the standard turns a series of editorial judgement calls into a
lookup, which is the main reason it is the right rule.

**`pLocale` is not a city field.** 523 distinct values, mixing:

- cities (`Seville`, `Taghazout`), counties (`Cornwall`, `Devon`,
  `Aberdeenshire`), US states (`California`, `Florida`), Canadian provinces
  (`Ontario`, `Nova Scotia`), Spanish communities (`Catalonia`), Thai provinces
  (`Chiang Mai`), and typos (`Tblisi`, `Utrect`, `Uterecht`, `Manilla`,
  `Conneticut`, `Stokholm`, `Alice springs`).
- one non-place: `Remote`.

**`pRegion` and `pCity` are a half-finished hierarchy.** Someone already started
splitting locale into region and city. It covers 232 and 663 of 1,089 rows
respectively and is cleaner than `pLocale`, but it is incomplete, it is not read
by the site, and `pLocale` still holds the values the URLs depend on.

**The good news.** 91 locale names sit under more than one country, but once the
UK nations are collapsed, **only one genuine collision exists**: `London`, in the
UK and in Ontario, Canada. A proper tree resolves almost all ambiguity by itself.
The rest is UK/England/Scotland bookkeeping, which the hierarchy removes.

**The cost of the current model.** 496 published listings generate **450
distinct (country, locale) hub pages**. Most hold one or two listings. That is
the thin-page problem in `roadmap.md` §3.5, and it is a location-model problem,
not a template problem.

---

## 4. Why local-first, and where I would refine it

Your instinct is right, and it is the correct default for this migration. Here
is the reasoning, plus the two places I would add to it.

**Pull to a local immutable store first.** Directus is production. There is no
staging pod. If the import is wrong, you are diffing against a live database
whose only backup is a nightly snapshot. A local raw store gives you:

- an unchanged source you can re-read forever, so a bad transformation costs
  nothing to redo;
- the ability to diff raw against canonical, and canonical against the live
  site, without any API in the way;
- a permanent record of what Notion said on the day, which matters because
  Notion will be retired;
- idempotent imports keyed on Notion page ID rather than slug.

**Two refinements I would add:**

1. **Split "pull" from "transform".** The raw store is exactly what Notion
   returned — no cleaning. A separate, deterministic transformation turns raw
   into canonical. When something is wrong you fix the transform and re-run it,
   never the raw data. Mixing the two is what makes migrations unauditable.
2. **Verify against the live site, not only against Notion.** The real question
   is not "did all 1,089 rows arrive" but "does the built site still say the same
   thing". So take a baseline crawl of the current build before touching
   anything, and diff the new build against it. That catches anything the data
   comparison cannot see — a card that lost its country label, a hub that lost a
   listing, a title that shifted.

The one place where "verify then migrate" needs an amendment: **you cannot fully
verify a Directus import without importing it.** So the import happens twice,
both times safely. First into a local canonical dataset (fully verifiable, zero
risk). Then into Directus with every row in a **non-published status**, which is
a real staging state — the site ignores those rows entirely. You check counts and
relations there, then flip the 440 published rows. That is the closest thing to
staging this setup allows, and it is safe.

---

## 5. Decisions taken

| # | Decision | Rationale |
|---|---|---|
| 1 | Trips data migrated in Stage 5, page code in Stage 8 | Pulled forward on 9 Dec so every database leaves Notion in one pass |
| 2 | Canonical `/locations/…` hubs, shared by all listing types | One place page beats 450 thin ones; listing URLs unchanged |
| 3 | All 10 project statuses kept **verbatim** | Zero information loss; site publishes `Published` only |
| 4 | Duplicates imported as-is and flagged | Nothing destroyed; consolidation stays an editorial choice |
| 5 | No `primary_location` field | Replaced by ordering on the junction (§6.3) |
| 6 | Demo rows reconciled in place, not deleted | Preserves 12 blog pins, revisions and IDs |
| 7 | `notion_id` stored on every imported row | Makes imports idempotent and auditable |
| 8 | Legacy "Give Back DB (1)" excluded | 4 copies of a 131-row superseded schema |
| 9 | Internal editorial fields imported but hidden | "All properties" means all; they must not reach the public API |
| 10 | `reference` (PRO-/STA-) imported verbatim, then auto-generated | Keeps saved lists working and gives new rows an identity (§7.4) |
| 11 | Countries are **ISO 3166-1**, exactly | Removes every judgement call, including the colonial one (§6.5) |

---

## 6. The location model

This is the part worth arguing about, so here is the reasoning before the schema.

### 6.1 One tree, not four levels

`locations` is a single self-referencing collection. A row points at its parent,
and `type` says what it is. The depth is data, not schema, because the UK needs
four levels and most countries need two or three.

```
United Kingdom      country
└─ Scotland         nation
   └─ Highland      region
      └─ Findhorn   city

Spain               country
└─ Andalusia        region
   └─ Seville       city
```

Scotland is a `nation` rather than a `country` because it has no ISO 3166-1 code
(§6.5). It keeps its own page; it just stops pretending to be a sovereign state
alongside the UK, which is what produced the current duplication.

`nation` exists as a type because the UK genuinely has one, and pretending
England is a country alongside the UK is what produced the current mess. No other
country uses it today; the type is available if one ever does.

### 6.2 Same-name places

Three mechanisms, in order of importance:

1. **`full_path` is the real key.** `spain/valencia` and `venezuela/valencia`
   coexist because the path differs. `slug` is unique *within a parent*, not
   globally. This is what the roadmap proposed and it is correct.
2. **`country_code` is denormalised onto every row.** A city carries the ISO
   3166-1 code of its country even though it only points at its region. That
   means "every Valencia" is a filter, not a tree walk, and a bug where a city
   drifts under the wrong country is detectable by comparison.
3. **`aliases` holds every name the place has been called.** `Tblisi` is not a
   second Tbilisi; it is an alias of it. This kills the typo problem at the root
   and feeds search.

`iso_3166_2` is optional but worth having on regions and nations (e.g. `GB-SCT`,
`ES-VC`) so a future import can match on code rather than name.

### 6.3 Listings in several locations, with no "primary"

You are right that "primary location" plus "other locations" does not work. For
Planet Patrol — Leeds, Nottingham, Bristol, London, Bedford and five more — there
is no primary. The concept only existed because hub pages needed each listing to
have one home.

The fix is that **a listing has no home**. It has memberships:

- `projects_locations` is a plain many-to-many junction: listing, location,
  `sort`, optional `role`.
- The same for `stays_locations` and (later) `trips_locations`.
- **Hubs aggregate descendants.** A listing tagged only `Glasgow` appears on
  Glasgow, Scotland and United Kingdom pages automatically. Listings are tagged
  with the *most specific* place, once, and the tree does the roll-up.
- **`sort` replaces `primary`.** It decides only which place appears in a
  two-line card caption. It has no effect on URLs, canonicals or hub membership.
  If you do not care, the first one you entered wins.

That answers your objection directly: you never have to decide which location is
*the* location. You occasionally decide which one looks best in a card, and that
is a five-second reorder, not an editorial judgement.

`role` is optional and defaults to `operates_in`. It exists for the handful of
cases where a listing is based somewhere but serves elsewhere; leave it empty
unless it earns its keep.

### 6.4 What `locations` holds

| Field | Type | Notes |
|---|---|---|
| `id` | integer | PK |
| `name` | string | Canonical display name |
| `slug` | string | Unique within `parent` |
| `full_path` | string | Computed: parent path + slug. **Unique globally** |
| `type` | string | `country` · `nation` · `region` · `city` (extensible: `area`) |
| `parent` | M2O → locations | Null for countries |
| `country_code` | string(2) | ISO 3166-1 alpha-2, on every row |
| `iso_3166_2` | string | Optional subdivision code |
| `aliases` | json | Array of strings, for search and matching |
| `latitude` / `longitude` | decimal | Optional; needed for maps later |
| `intro` | text (HTML) | Hub page body; doubles as the meta description source |
| `image` | string | Cloudinary URL |
| `featured` | boolean | Force a hub page regardless of threshold |
| `status` | string | `published` · `draft` · `archived` |
| `seo` | json | SEO plugin, as on the other content collections |
| `wikidata_id` | string | Optional, for future disambiguation |

Design notes:

- **`full_path` is stored, not computed at read time.** It makes the unique
  index possible and lets the redirect generator match old URLs without
  walking the tree.
- **No grouping nodes.** Do not invent "Caribbean" or "Worldwide" rows. A
  grouping that is not a place creates a hub with no honest title.
- **`Worldwide` / `Remote` / `Nationwide` are not locations.** Only one
  published listing is affected (a London/Bristol cooking class that is also
  remote). Recommendation: add `scope` to the listing (`local` · `national` ·
  `international` · `online`), keep the physical locations it does have, and
  leave the tree honest. See §13.
- **Islands.** Corfu, Madeira, Bali, Zanzibar, Gozo, Menorca, Tenerife, Lanzarote
  become `region` rows under their sovereign country, not `country` rows. Hong
  Kong is the exception and follows the ISO rule below.

### 6.5 Countries are ISO 3166-1, exactly

Adopted 8 December 2026. One rule replaces every judgement call in this
section:

> **If a place has an ISO 3166-1 alpha-2 code, it is a `country`. If it does
> not, it is not.**

This is a checkable invariant, not a guideline:

- every `country` row has a valid code;
- every non-country row has none;
- `country_code` on any row is the code of its nearest `country` ancestor, so a
  city can never sit under the wrong country without the check failing.

**What it decides, applied to your data:**

| Value | Type | Under | Why |
|---|---|---|---|
| Hong Kong | `country` | — | `HK` exists |
| Aruba | `country` | — | `AW` exists |
| Curaçao, Sint Maarten | `country` | — | `CW`, `SX` exist |
| Bonaire, Saba, Sint Eustatius | `region` | `BQ` | ISO has one code for the three: "Bonaire, Sint Eustatius and Saba" |
| Puerto Rico | `country` | — | `PR` exists |
| Taiwan, Palestine, Kosovo* | `country` | — | `TW`, `PS` |
| England, Scotland, Wales, Northern Ireland | `nation` | GB | **No ISO 3166-1 code** — they are `GB-ENG` etc. |
| Corfu, Madeira, Bali, Zanzibar, Galapagos, Gozo, Menorca, Tenerife, Lanzarote, Azores, Canary Islands | `region` | Greece, Portugal, Indonesia, Tanzania, Ecuador, Malta, Spain… | No code of their own |
| `Dutch Caribbean` | not a place | — | A grouping; split to BQ and the three islands |
| `Worldwide` | not a place | — | `scope` field |
| `Panana`, `Eriteria` | aliases | Panama, Eritrea | Typos |

\* Kosovo is the single exception: `XK` is user-assigned, not official ISO. Treat
it as a country with `country_code: XK` and a documented note, because treating
it as a region of Serbia would be a political statement the standard does not
make.

**Three consequences worth being explicit about:**

1. **Scotland does not lose its page.** It stops being a country and becomes a
   `nation` under `GB`, but it is still a location row with its own hub, its own
   breadcrumb and its own listings. What changes is that a Glasgow listing now
   rolls up to Scotland *and* United Kingdom through the tree, instead of
   appearing under two unrelated "countries".
2. **Small countries do not get a hub page automatically.** Hong Kong and Aruba
   have 2 published listings each. The threshold is 3 at every level, so neither
   gets a page — mark `featured` on the ones you want and leave the rest to the
   collection index. Confirmed as decision 14; the alternative was a return to
   thin pages.
3. **Names come from the standard too.** Canonical `name` is the ISO English
   short name — `Türkiye`, `Czechia`, `Eswatini`, `United Kingdom`, `United
   States` — with the common forms as `aliases` (`Turkey`, `UK`, `USA`, `US`,
   `Britain`). That deletes the 76-value country list as a problem and makes
   `PLACE_SYNONYMS` in `src/utils/related.ts` redundant, because the synonyms
   now live in the data.

**Do not seed all 249 entries.** ISO is the classifier, not the content list.
Rows are created only for places that content references, plus their ancestors.

---

## 7. The listing model

### 7.1 Collections

| Collection | Change |
|---|---|
| `projects` | Rebuilt: clean field names, `locations` M2M, internals tab |
| `stays` | Rebuilt: gains type, facilities, three images; loses `summary` |
| `trips` | New; schema in §7.5, delivered in Stage 8 |
| `locations` | New |
| `stay_types` | New taxonomy (10 values) |
| `project_types` | Existing; reconciled to Notion's 12 |
| `impact_areas` | Existing; reconciled (curly-apostrophe mismatch today) |
| `projects_locations`, `stays_locations`, `trips_locations` | New junctions |
| `blog_posts_locations` | New, replaces the `destinations` JSON |

### 7.2 Projects — full property map

Every Notion property, so nothing is silently dropped.

| Notion | Directus | Type | Notes |
|---|---|---|---|
| `pTitle` | `title` | string | |
| `pName` | `name` | string | |
| `pSlug` | `slug` | string | Nullable + unique; generated where missing |
| `pID` | `reference` | string | `PRO-777`; **keep — saved lists may use it** |
| `Status` | `status` | string | All 10 values verbatim |
| `pCountry` `pLocale` `pRegion` `pCity` | → `locations` M2M | relation | Merged through the gazetteer |
| `pTypes` | `types` | M2M | → `project_types` |
| `pImpacts` | `impact_areas` | M2M | → `impact_areas` |
| `pURL` | `url` | string | |
| `pMapsURL` | `maps_url` | string | |
| `pInstagramURL` | `instagram_url` | string | |
| `pGYGURL` `pViatorURL` `pKlookURL` | `gyg_url` `viator_url` `klook_url` | string | Affiliate targets, 14 / 2 / 2 rows |
| `pImageURL` | `image` | string | Cloudinary |
| `Featured Image` | `image_source` | string | Stock / Ours / Theirs / Requested… |
| `pFree` | `free` | boolean | |
| `pGetInvolved` | `get_involved` | text | |
| `pReview` | `review` | text | 6 rows |
| `pVerify` | `verified` | string | Verified by Us / Community Verified |
| `pOrg` | `organisation` | string | 44 rows |
| `pPublished` | `published_at` | timestamp | |
| `pCreated` | `created_at` | timestamp | |
| `pLastUpdated` | `updated_at` | timestamp | |
| body blocks | `body` | HTML | Rendered at extraction time |
| `Internal Notes` | `internal_notes` | text | **Hidden from build + MCP** |
| `AI Notes` | `ai_notes` | text | Hidden |
| `Outreach` | `outreach` | string | Hidden |
| `Last contacted` | `last_contacted` | date | Hidden |
| `pVerifier` | — | — | Unused: 0 filled values in all 1,089 rows. Recorded as not migrated |
| `pTypesNames` `pImpactsNames` | — | — | Rollups; derived from relations |
| `notion_id` | `notion_id` | string | New; unique; provenance + idempotency |

### 7.3 Stays — full property map

The current demo `stays` schema does not match the source: it has `summary` and
`booking_url` but no stay type, facilities or second/third image. It gets
rebuilt.

| Notion | Directus | Notes |
|---|---|---|
| `sTitle` `sName` `sSlug` `sID` | `title` `name` `slug` `reference` | |
| `Status` | `status` | All 8 values verbatim |
| `sCountry` `sLocale` | → `locations` M2M | |
| `sType` | `types` M2M → `stay_types` | 10 values |
| `sFacilities` | `facilities` | JSON array of 22 values; no descriptions, so no collection |
| `sImpacts` | `impact_areas` M2M | |
| `sURL` `sOtherURL` `sBookingURL` `sHotelsURL` `sAgodaURL` `sMapsURL` `sInstagramURL` | same names | |
| `sImageURL1` `sImageURL2` `sImageURL3` | `image` `image_2` `image_3` | |
| `sStockPhoto` | `stock_photo` | boolean |
| `Featured Images` | `image_source` | |
| `sReview` `sVerify` | `review` `verified` | |
| `sPublished` `sCreated` `sUpdated` | `published_at` `created_at` `updated_at` | |
| body blocks | `body` | |
| `Internal Notes` `AI Notes` `Outreach Status` | `internal_notes` `ai_notes` `outreach` | Hidden |
| — | `summary` | **Removed** — not in the source |

### 7.4 Identity, and how saved lists survive

Two things are load-bearing outside Directus: `pID`/`sID` and `pSlug`.

- **`pSlug`.** Listing URLs are `/projects/{slug}/` and `/stays/{slug}/`. They
  do not change. A slug only changes if the row is one of the three known
  duplicate pairs, and then only the non-published twin moves.
- **`pID` / `sID`.** These are the saved-list keys. See below.

**How saving actually works today** (verified against the code and the PocketBase
migration, not assumed):

- `list_items.item_id` and `user_item_status.item_id` are **plain text**, not
  relations. There is no foreign key and no referential integrity.
- The value written is `pID || pSlug` for a project and `sID || sSlug` for a
  stay. In practice `pID` is always present, so every saved row holds `PRO-777`
  or `STA-12`.
- `/api/items.json` publishes each item's `id` plus `altIds` (the fallback
  identity). `account/dashboard.astro` builds a lookup map keyed on **both**
  `type:id` and `type:altId`, so a saved row resolves whether it stored the
  Notion reference or the slug.
- A saved row that matches nothing is silently skipped. Nothing errors; the item
  just disappears from the user's dashboard. That is why an identity break is
  invisible in monitoring.
- `item_type` is a Directus-independent PocketBase **select** limited to
  `project` and `stay`, so Trips needs that vocabulary widened.

**The answer to "do pID and sID have to keep being generated?"**

Yes, but only as an identifier — not as a Notion artefact. The reference becomes
a first-class Directus field, auto-assigned at creation, and the editor never
touches it:

1. **Import every existing value verbatim** into a new `reference` field on
   `projects` and `stays` (all 1,089 + 104 rows). Every saved token keeps
   resolving, and PocketBase is never touched.
2. **Assign the next number automatically with a Flow.** Three operations, none of
   which need database access from the script: **Read Data** pulls every existing
   reference into the flow's data chain, **Run Script** does the arithmetic, and
   **Update Data** writes the result onto the new item. The write is filtered to
   rows whose reference is still empty, so a row created *with* a reference — a
   bulk import, say — is never overwritten. Non-blocking, so the save completes
   first and the number appears a moment later.
   `pnpm directus:references` remains as a safety net for rows created while the
   flow is disabled.
3. **Lock it after creation.** Read-only interface, unique index, plus a loader
   guard that fails the build if two rows share a reference. A reference that
   can be edited is not an identity.
4. **Keep `altIds` emitting `[reference, slug]`.** No change to the dashboard
   lookup. Slug-based saves from earlier in the site's life keep working.
5. **Add `previous_slugs` to both collections** — not for save lists, but
   because a renamed listing needs a redirect, and this is the field the
   redirect generator reads. It costs one JSON field and removes a class of
   broken-link reports.

**Why not simplify to a single token?** Three candidates were considered:

| Approach | Existing saves | New rows | Verdict |
|---|---|---|---|
| Keep `reference` (recommended) | Resolve unchanged | Auto-generated | Human-readable support ID, never changes, one Flow |
| Slug only | Resolve via `altIds` | Free | Orphans a save whenever a slug is edited — the exact failure `altIds` exists to prevent |
| Directus numeric `id` or a UUID | **Break** | Free | Cleanest in the abstract, but needs a write to every user's PocketBase records and is irreversible. Not worth it |

The reference is also the thing you can ask an editor for over the phone when a
listing misbehaves, which a UUID is not.

**One operational rule that follows from this.** Because `item_id` has no foreign
key, deleting a listing silently removes it from every user's saved list and their
completion history, with no error anywhere. Listings must therefore be archived,
never deleted. Add that to the Studio guidance and to the MCP policy note.

**Trips.** New collection, so `TRIP-<n>` from the start, same Flow pattern. The
only external change is adding `"trip"` to the two PocketBase select fields —
a PocketBase schema change, needing the usual care and your approval, and the
one thing in this plan that touches user data.

This is the single most likely way to cause invisible damage, so it is a
verification item in its own right (§9, Stage 6).

### 7.5 Trips — property map

Small and thin, so this is short. Note what is absent as much as what is present.

| Notion | Directus | Notes |
|---|---|---|
| `tTitle` | `title` | |
| `tSlug` | `slug` | 10 of 21; generated where missing |
| `tID` | `reference` | Bare number in Notion; stored as `TRIP-<n>` |
| `Status` | `status` | Verbatim, as for projects |
| `tCountries` | → `locations` M2M | ISO-normalised like everything else |
| `pCity` | → `locations` M2M | Only 1 row; same gazetteer |
| `tURL` | `url` | 21 of 21 |
| `tInstagramURL` | `instagram_url` | |
| `tOrg` | `organisation` | |
| `tImageURL` | `image` | Field exists, 0 values |
| `tGroupSize` | `group_size` | Field exists, 0 values |
| `Featured Image` | `image_source` | Field exists, 0 values |
| `tVerify` | `verified` | |
| `tPublished` | `published_at` | 0 values |
| `tCreated` `tLastUpdated` | `created_at` `updated_at` | |
| `Internal Notes`, `AI Notes` | `internal_notes`, `ai_notes` | Hidden |
| `pName` | — | 1 row, duplicate of `tTitle`; drop |
| `pLocale` | → `locations` M2M | Legacy; 1 row |
| — | `body` | No page bodies exist yet |
| — | `scope` | New, same as projects (§13.1) |

**No `types` and no `impact_areas`.** Trips has neither relation in Notion. If
they are wanted later they are additive — do not invent values now, because a
`trip` with no impact area would break any filter that assumes one exists.

**Same URL as a project.** Three rows (Kiri Adventures, Spiti Ecosphere, Leswa
Ethiopia Tour) point at the same website as an existing project. They are
deliberately separate content types, not duplicates. If you later want one
organisation to span both, that is a "related listings" idea, not a merge.

---

## 8. What happens to the site

**Listing pages: unchanged.** `/projects/{slug}/`, `/stays/{slug}/`, and later
`/trips/{slug}/`.

**Hub pages: new.** `/locations/{full_path}/`, e.g.
`/locations/united-kingdom/scotland/highland/findhorn/`. A location page shows
projects, stays (and later trips) together, plus related posts, which the
existing `findPostsForPlace` already does by name.

**Old hubs: redirected.** All 450 (country, locale) pairs and their 76 country
parents, for both projects and stays, 301 to the matching location hub. Generated
from the dataset into the `redirects` collection, not typed by hand, and kept
permanently (`roadmap.md` §2.4).

**Threshold.** A hub is built when it has ≥3 listings, or `featured` is true, or
it is an ancestor of a built hub. This applies at **every** level, countries
included — the alternative was returning to the thin pages this migration
exists to remove. Country hubs therefore exist whenever they aggregate something
real, and `featured` covers the handful you want deliberately.

**Pagination.** Page 2+ stays `noindex, follow`, as it is today.

**Blog.** `destinations` JSON → `blog_posts_locations` M2M. Add the relation and
backfill first; switch `src/utils/related.ts` to it second; drop the JSON in a
later cleanup once the new matching is proven. Do not remove the JSON in the same
release that changes matching — you would lose the fallback.

**Search.** `src/pages/search.astro` reads the same collections and keeps
working once the field names change. It is a 68 KB file with the Notion property
shape woven through it; budget time for it specifically.

---

## 9. The stages

Stages 0–8, with Trips split into discovery (3b) and delivery (8). Each ends with
checks I run and a review step for you. **No stage starts until you say so.** The
review notes are written so you can do them in the Studio or a text editor
without reading code.

### Stage 0 — Safety net and baseline (done 9 December 2026)

Result: `docs/migration-snapshots/2026-12-09/`. Summary in that folder's
`README.md`.

- [x] Snapshot the Directus schema (collections, fields, relations, permissions,
      policies, roles, flows) with a hash per file.
- [ ] Confirm a Pikapods database dump exists and record its timestamp. **Still
      outstanding — required before Stage 4.**
- [x] Confirm the build trigger state. There is **no scheduled build yet**; the
      only trigger is the **Publish site** button, so the safeguard is a rule:
      nobody presses it from Stage 4 onwards without telling me.
- [x] Capture the baseline: 1,241 URLs with title, description, canonical,
      robots, H1 and hub listing counts, plus `/api/items.json`.
- [x] Record the 12 blog pins and the 22 demo row IDs.
- [x] Export Projects, Stays and Trips to CSV as a durability copy.

---

### Stage 1 — Raw extraction (done 9 December 2026)

Pull everything to a local immutable store. No cleaning, no Directus writes.

- [x] `scripts/migration/extract-notion.mjs` — queries **without a status
      filter**, accepts a database or data-source id, and finds the taxonomies by
      title.
- [x] Writes `.cache/notion/raw/{projects,stays,trips,project_types,impact_areas}.json`
      plus one HTML file per page body under `bodies/`.
- [x] Each record keeps the verbatim property payload, `last_edited_time`,
      `notion_id` and the body filename. No reshaping — Stage 3 owns that.
- [x] A manifest with row counts, a hash per collection, body statistics,
      relation integrity and this run's API telemetry.
- [x] Rate limiting at ~2.9 req/s through one global queue. 1,236 requests, **0
      rate-limit responses**, 8 minutes.

**Result**

| Source | Rows | Bodies | Empty |
|---|---|---|---|
| projects | 1,089 | 440 | 649 |
| stays | 104 | 55 | 49 |
| trips | 21 | 2 | 19 |
| project_types | 12 | — | — |
| impact_areas | 19 | — | — |

Empty bodies track workflow status almost exactly: Incomplete 149/149, Repository
37/37, AI Query 24/24. **Every Published row has a body.** No failures, and **0
relation references point outside the export**.

**What the bodies actually contain** — and this matters for Stage 3, because
listings are far simpler than the blog:

| Feature | Bodies |
|---|---|
| images | **0** — every image lives in `pImageURL` / `sImageURL*`, never the body |
| tables | 0 |
| iframes | 0 |
| figures | 0 |
| lists (`ul` / `ol`) | 14 / 2 |
| headings (`h2` / `h3`) | 34 / 9 |
| `<b>` | 78, and zero `<strong>` |
| `notion-video` / `notion-callout` classes | 3 bodies |
| internal `notion.so` links | 1 |

Median body is 725 characters and the largest is 3,543, so these are short
blurbs rather than articles. Three cleanup items for Stage 3: convert or strip
`notion-callout` and `notion-video` (no styling exists for them on the site),
resolve the one `notion.so` page link, and normalise `<b>` to `<strong>` so Tiptap
does not rewrite it on first save.

**Checks I ran:**
- counts match the §2 table exactly;
- status distributions match exactly;
- no page failed to render; failures would be listed in the manifest, not skipped;
- the zero-length cluster is fully explained by status, not by render failure;
- every relation target ID resolves inside the same export.

**Your review:** `.cache/notion/raw/reports/extraction.md`. It carries the counts,
status split, body statistics, the largest and smallest bodies by title, the body
feature table, and any failures. One question: does it look like your database?

**Nothing is written to Directus in this stage.**

---

### Stage 2 — The location gazetteer (done 9 December 2026)

The hard stage, and the one that decides whether the rest works. Result: **922
locations** built from 756 distinct values, with **nothing needing a decision**
and 35 inferred rows to skim.

- [x] Extracted every distinct country, region, city and locale value with its
      row count, across Projects, Stays **and Trips**, split by role — a country
      field and a place field are different problems. `Georgia` is a country in
      one and a US state in the other.
- [x] **Country table generated from ISO 3166-1**, not hand-written. 110 distinct
      country values reduced to 104 ISO countries, 4 UK nations and 2 non-places.
- [x] **Invariant check** on every row, as a script, not a spot check.
- [x] **Region and city classification** from GeoNames, not from which field the
      value happened to sit in.
- [x] **Auto-resolution** against GeoNames `cities1000`, `admin1` and `admin2`.
- [x] **Typo and alias pass** — folded names plus an explicit table for what
      folding cannot reach (`British Colombia`, `Praestø`, `Koh Tao`).
- [x] **Tree assembly** with intermediate rows: `united-kingdom/scotland/moray/findhorn`.
- [x] **Outputs, versioned in the repo:**
      - `data/locations.seed.json` — the canonical tree
      - `data/locations.mapping.json` — raw value → path, for Stage 3
      - `docs/migration/location-mapping.csv` — one row per distinct value
      - `docs/migration/location-problems.md` — what needs you
- [x] Every raw value maps to a location, an alias, or an explicit flag with a
      reason. Nothing dropped silently.

**Result**

| Type | Count |
|---|---|
| country | 104 |
| nation | 4 |
| region | 332 |
| city | 482 |
| **total** | **922** |

Depth: 1 (104) · 2 (470) · 3 (302) · 4 (46). Values: 752 mapped, 4 excluded as
non-places, 0 unresolved.

**Checks that pass** (`pnpm migration:locations` runs them):

- every distinct value appears exactly once in the CSV;
- **ISO invariant:** a valid alpha-2 code ⟺ `type = country`, on every row;
- **code inheritance:** every child's `country_code` equals its parent's;
- no orphaned paths, no duplicate siblings, no place nested inside a city;
- nations exist only under `united-kingdom`;
- Hong Kong, Aruba and the other coded territories are standalone countries;
- every mapping target resolves to a row that exists.

**Nothing needs a decision.** The two values that looked ambiguous resolve on
evidence rather than judgement, so they are recorded as notes, not questions:

| Value | Resolved to | Evidence |
|---|---|---|
| London | `united-kingdom/england/greater-london/london` | 148 of 150 country mentions are GB; 2 are CA |
| Athens | `greece/attica/athens` | Greece for all but one mention |

`Kisima` was the only genuine unknown and turned out not to be ambiguous: it is
in Samburu County, Kenya, and resolves to `kenya/samburu-county/kisima`.

**The dominance rule.** When a place is named under more than one country, the
resolved country must account for at least 80% of the mentions to pass without
review; below that it is marked contested. That separates "London is in the UK"
from a name genuinely used for two different settlements.

**Your review:** `docs/migration/location-problems.md`. The first section is now
empty; skim the 35 inferred rows below it. They are places no gazetteer holds,
created under the listing's country rather than dropped, and they are the subject
of follow-up 1 in §15.

**Design notes worth knowing:**

- A province often shares its name with its capital (Chiang Mai, Arequipa,
  Valencia, Zurich). Inserting both would create a duplicate page, so the
  intermediate is skipped and the child attaches to the country. Flatter than
  ideal, never invalid.
- `admin2` (county, council area) is inserted for GB only, because there the
  nation is not the region people mean. Elsewhere `admin1` is the right level.
- Country context from a listing is a tie-breaker, never an override. A trip
  covering eight countries tells us nothing about where its cities are, and
  weighting it was what made the first pass noisy.

---

### Stage 3 — Canonical dataset (done 9 December 2026)

Turned raw + gazetteer into exactly what Directus will receive. Still no Directus
writes.

- [x] `scripts/migration/build-canonical.mjs` — deterministic, re-runnable.
- [x] Applies the §7 field maps, the status vocabulary and the location
      relations.
- [x] Slug resolution: existing slugs keep their value; missing ones are
      generated; duplicates are suffixed; a published slug never moves.
- [x] Relationship graph: types, impacts, locations.
- [x] Writes `.cache/canonical/*.json` plus four reports in `docs/migration/`:
      `canonical-summary.md`, `slug-changes.csv`, `duplicate-listings.md`,
      `field-coverage.csv`.

**Result**

| Collection | Rows | Published | Reference | Locations | Types | Impacts | Body |
|---|---|---|---|---|---|---|---|
| projects | 1,089 | 440 | 1,089 | 1,067 | 907 | 761 | 744 |
| stays | 104 | 55 | 104 | 102 | 76 | 74 | 71 |
| trips | 21 | 0 | 21 | 18 | 0 | 0 | 2 |

Taxonomies: 12 project types, 10 stay types (derived from the multi-select), 19
impact areas.

**Slugs.** 383 changes: 349 generated (307 projects, 31 stays, 11 trips), 1
normalised (an unpublished `Scran-cafe-edinburgh`), 4 de-duplicated. Every
published row keeps the slug it had: 440/440 projects and 55/55 stays.

The 4 de-duplications are the three known pairs plus one generated collision —
in each case the published twin keeps the clean slug and the other becomes
`-2`.

**Slugs are deliberately absent on 29 rows.** 28 projects and 1 stay have no
title at all: all Repository, To Check or Rejected research notes. They keep
`(untitled)` as a title and get **no slug**, so a scratch row cannot be published
by accident and the Studio is not filled with `untitled-2`. Publishing one
requires naming it first.

**Body cleanup.** 1 callout converted to a blockquote, 78 bodies with `<b>`
rewritten to `<strong>` (Tiptap would otherwise do it silently on first save),
and 1 dead `notion.so` link unwrapped. All bodies are free of `notion-*` classes
and `[object Object]`.

**A renderer bug found, and the video dropped.** `notion-rehype-k` renders a
Notion video block as `<video src="[object Object]">`; the URL lives at
`video.external.url`. Only two bodies contained one. Rather than build an embed
for two listings, the block is removed entirely — the source page already hosts
the video — and Stage 3 strips the leftover wrapper. This bumped the body cache
to version 2 and re-rendered all 1,214 bodies.

**Checks that pass** (`pnpm migration:canonical` runs them):

- 1,089 / 104 / 21 row counts preserved, no rows invented or lost;
- every slug unique within its collection; no published row lacks one;
- **every place value resolved to a location** — no listing that names a place is
  untagged;
- relation parity with the source for types and impacts, with no taxonomy slug
  outside the taxonomy;
- every published row has a body;
- no Notion leftovers in any body.

**Your review:** `docs/migration/canonical-summary.md`, and the five-record diff
below. Everything else is a reference file.

| Record | Title | Slug | Locations |
|---|---|---|---|
| Published project | Visit Europe's 1st dog cafe… | `le-waf` (unchanged) | `france/hauts-de-france/lille` |
| Pending project (duplicate) | Taste award-winning coffee… (1) | `akha-ama-coffee-2` | `thailand/chiang-mai` |
| Incomplete project | Nature's Gems | `natures-gems` (generated) | `united-kingdom/england` |
| Published stay | …sustainability-minded hostel… | `the-hat-madrid` (unchanged) | `spain/madrid` |
| Untitled stay | (untitled) | *null* | none |

**Two data gaps preserved rather than papered over:**

- `rascals-cafe` is Published with no `published_at`. The live site already sorts
  it last; backfilling a date would move it up the list as a side effect of the
  migration.
- 27 listings name no place at all (22 projects, 2 stays, 3 trips). They keep
  their own pages but appear on no hub.

**Fixed during this stage:** three scripts each defined their own name-folding
function and they had drifted, so `Præstø` produced a mapping key the builder
could not reconstruct. Now shared from `scripts/migration/lib/fold.mjs`.

---

### Stage 3b — Trips (discovery done)

**Access granted 8 December 2026.** The inventory is in §2.1 and the field map in
§7.5, so this stage is now mostly confirmation rather than discovery.

- [x] Full schema and fill-rate inventory.
- [x] Field map to a `trips` collection.
- [ ] Confirm the open questions: `TRIP-<n>` reference prefix, `group_size` kept
      as text, no impact areas or types at launch.
- [ ] Confirm the three project/trip URL overlaps stay as separate records.

**Your review:** §7.5. It is short because the database is thin.

---

### Stage 4 — Directus schema (done 9 December 2026)

The first stage that wrote to production. Database dump confirmed at
**2026-12-09 14:09:36 Europe/London**; a schema snapshot was taken immediately
before (`docs/migration-snapshots/2026-12-09-pre-stage4/`) and after
(`-post-stage4/`).

- [x] `scripts/directus/locations-schema.mjs` — `locations` (18 fields,
      self-relation), `stay_types`, and the `blog_posts_locations` junction.
- [x] `scripts/directus/listings-schema.mjs` — `projects` and `stays` reshaped,
      junctions to locations, stay types, tabs.
- [x] `scripts/directus/stage4-permissions.mjs` — new collections granted; the
      four editorial fields hidden from the build token and the MCP user.
- [x] `scripts/directus/stage4-check.mjs` — the checks, run against the real
      build token and the MCP token rather than the admin.
- [x] `reference` and `notion_id` on both, unique and read-only.
- [x] `previous_slugs` on both, for redirects.
- [x] Studio: content / relations / seo / internal tabs, the 10 and 8 status
      values, `sort` on the location junctions, and `full_path` **hidden** — it
      is a duplicate detector, not something an editor should fill in.

**Result**

| Change | Count |
|---|---|
| New collections | 6 — `locations`, `stay_types`, `projects_locations`, `stays_locations`, `stays_types`, `blog_posts_locations` |
| `locations` fields | 18 |
| `projects` fields | +17, −2 (`country`, `locale`) |
| `stays` fields | +23, −3 (`summary`, `country`, `locale`) |
| Total fields | 586 → 660 |

**`full_path` is stored but derived.** Directus cannot compute it without a
Flow, and a Flow that rewrites paths on every move is more machinery than this
needs. Instead the unique column exists to stop duplicate places at import, while
**the site computes a location's URL by walking `parent`**. So an editor can add a
place in the Studio without filling in a path, and moving a place updates its
descendants automatically. A recompute script can tidy the stored column later
(§15).

**Checks that pass** (`pnpm directus:stage4` runs all four scripts):

- the build token reads every new collection and junction;
- `internal_notes`, `ai_notes`, `outreach` and `last_contacted` are **absent** for
  both the build token and the MCP user, on read, create and update;
- the blog's deep query still resolves: 3 rows, 3 with tags, 3 with authors — the
  silent-junction-drop trap did not recur;
- a country and child created through the API resolve through the parent
  relation, then delete cleanly;
- a **local build produced 1,302 pages**, the same as the baseline, with Pagefind
  indexing 1,302.

**Three things found and fixed during the stage:**

- The new tab groups were created without a parent, so Relations and Internal
  would have rendered as standalone sections rather than tabs.
- The MCP user could read the `projects_types` junction but **not the
  `project_types` taxonomy itself** — a pre-existing gap, now granted read.
- `read_only` is not a Directus field option; the correct key is `readonly`. The
  protected fields (`reference`, `notion_id`, `full_path`) were therefore not
  protected at all. Corrected, and verified in the schema.

**Expected until Stage 5:** the 20 demo projects and 2 demo stays still carry
lowercase `published` statuses, which no longer match the new choices. They will
be re-imported in Stage 5, so the Studio looks slightly odd for now. The live site
is unaffected — it reads Notion, not Directus.

**Your review:** open the Studio and confirm the Projects and Stays items show
four tabs (Content, Relations, SEO, Internal), that Locations appears with a
parent/children relation, and that the internal fields are visible to you but
absent from the API for the build user. No data changes are needed.

---

### Stage 5 — Import, unpublished (done 9 December 2026)

Location rows first, then taxonomies, then listings with every Published row held
at Pending, then the flip.

- [x] **Reconciled, not deleted.** The 22 demo rows were adopted by slug, so they
      keep their database IDs, their revisions and the 12 blog pins.
- [x] Imported 922 locations, parents before children.
- [x] Reconciled the taxonomies (see the problems below).
- [x] Imported all 1,089 projects and 104 stays with bodies.
- [x] Imported the junction rows, `sort` preserving source order.
- [x] Published the 440 projects and 55 stays after checks passed.

**Result**

| Collection | Rows | Published |
|---|---|---|
| projects | 1,089 | 440 |
| stays | 104 | 55 |
| locations | 922 | 922 |
| project types | 12 | — |
| stay types | 10 | — |
| impact areas | 19 | — |

Junction links: 1,442 project↔location, 136 stay↔location, 1,492 and 167
impact-area links, 1,037 and 81 type links.

**Checks that pass** (`pnpm migration:verify-import` runs them):

- every collection matches the canonical row count;
- **every row has a `notion_id`** — no duplicated demo rows;
- status counts match, before and after the flip;
- junction counts match the canonical relations exactly;
- **every slug matches the canonical value**, so Stage 6 keeps every URL;
- the **12 blog pins** still resolve, and still point at the same listings;
- a 21-row sample compared field by field: title, slug, reference, status, body,
  free, get_involved;
- 744 projects carry a body, matching the source.

**Five problems found and fixed during the stage** — worth recording, because
each would have failed quietly:

1. **Taxonomies duplicated instead of reconciling.** `impact_areas` rows carry
   design codes (`E01`, `S01`, `C01`) that `src/utils/impactAreas.ts` uses for
   gradients and icons, so matching on them could not work. The import created 19
   twins. Fixed by adding a `slug` field to `impact_areas`, keeping `code` as the
   design key, and matching on the folded name with the **oldest row winning** so
   the row that owns the relations survives. `project_types` had a similar twin
   from a plural ("community-clean-up" vs "community-clean-ups").
2. **Impact links were matched on `code`.** After the design codes were restored,
   that lookup found nothing and **deleted 47 existing links**. Corrected to match
   on `slug`; the links were recreated by the re-run.
3. **One URL exceeded 255 characters**, because a research row has a note pasted
   into its URL field. URL fields on projects, stays and locations were widened to
   2,048.
4. **A field type change dropped a column.** Attempting to turn `stays.url` from
   string to text via the API does not change the type; it removes the column and
   leaves an alias field behind. Recreated. **Rule: never change a Directus field
   type via the API — widen it, or add a new field.**
5. **The reference Flow does not work on this build.** A Flow was created and
   tested as planned; this Directus version does not expose `ItemsService` to Run
   Script, so it ran and silently wrote nothing. Removed rather than left looking
   functional. Replaced with `pnpm directus:references`, which assigns the next
   `PRO-`/`STA-` number to any row missing one.

**Two follow-up changes, same day, after Matt reviewed the Studio:**

- **`image_source` was a text box, not a multi-select.** In Notion it is a
  multi-select, and 100 listings legitimately carry two values, so the joins were
  losing structure. The field was dropped and recreated as a JSON multi-select with
  six fixed choices, and the value re-imported from canonical. `projects.outreach`
  had the same flaw and was fixed in the same pass. Verified: 461 projects and 65
  stays carry the values Notion has, including the 75 and 25 with two each.
  *Note: a Directus column type still cannot be converted in place — the field has
  to be dropped and recreated and the value re-imported. This is the second time
  that trap appeared.*
- **Trips was pulled forward from Stage 8.** The `trips` collection and
  `trips_locations` junction were created, permissions granted, and all 21 rows
  imported with references (`TRIP-1`–`TRIP-21`), locations and statuses. One trip
  has no status in Notion and was left empty rather than assigned one. Trips have
  no impact areas and no types, per decision 15. **All content is now out of
  Notion**; only the trip pages remain for Stage 8.

**The site is untouched.** It still reads Notion for projects and stays, so
nothing about this import is live yet.

**Your review:** browse the Studio. Open a published project, a Pending one, a
stay, and a location with children. Check that Locations shows 922 rows and that
Spain's regions appear underneath it.

---

### Stage 6 — Code cutover (done 10 December 2026)

The site now reads everything from Directus. Notion is still configured and still
contains the source data, but nothing in the build touches it.

- [x] New loaders: `directusCollectionLoader("projects" | "stays" | "trips")` and
      `directusLocationsLoader()`, sharing the blog loader's snapshot-and-fallback
      behaviour.
- [x] `src/content.config.ts` describes the Directus shape, not the Notion one.
      `notionLoader` is no longer imported anywhere.
- [x] All 25 files that read `data.properties.p*` refactored to clean fields.
- [x] `/locations/[...path]/` and `/locations/` replace the old hub routes.
- [x] 585 redirects generated from the Stage 0 baseline.
- [x] `notion-loader.ts` and the Notion env vars left in place for the rollback
      window, per the plan.

**Result**

| | Before | After |
|---|---|---|
| Pages built | 1,302 | **1,086** |
| Listing pages | 495 | **495** (identical slugs) |
| Hub pages | 585 country/locale | **407 location pages** |
| Sitemap URLs | 1,241 | **1,055** |
| Redirects | 36 hand-written | **621** (585 generated, 0 retired) |
| `items.json` items | 495 | **495**, zero IDs lost |

The page count falls because 585 thin hubs became 139 real place pages. No
listing lost its URL.

**Checks that pass**

- every baseline listing URL still resolves — 495 of 495;
- `pnpm seo:schema`, `seo:links`, `seo:listings` — no problems;
- **zero broken internal links**, checked for both `/projects|stays/` and
  `/locations/` hrefs across all 818 pages;
- saved-list identity intact: same 495 ids in `/api/items.json`, and every entry
  now also publishes a derived `PRO-<id>` alias;
- duplicate titles back to the 3 pre-existing ones from the source data;
- the blog's pinned listings render again.

**What the refactor changed in behaviour**

- **Places are derived, not stored.** A listing's card shows its nation (England)
  rather than the raw "UK, England" pair, so the display is unchanged but no
  longer depends on two overlapping fields.
- **One hub per place, projects and stays together.** `/locations/france/lille/`
  did exist; it is now `/locations/france/hauts-de-france/lille/` when Lille
  clears the threshold, otherwise it redirects up to France.
- **Place links resolve upward.** A listing in a village below the threshold links
  to its region rather than nowhere; the rule lives in `src/lib/location-hubs.ts`
  so the page builder and every link generator agree.

**Fixes applied after review (10 December)**

- **Bodies were missing on every listing page.** `[...slug].astro` still called
  `render()`, which only works for the old Notion loader; a custom loader keeps
  the body in `data.html`. The layouts now output it directly. Every listing page
  shows its prose again.
- **Place pills were missing.** `ProjectMetadata`/`StayMetadata` expected the old
  `locales`/`countries` strings and ignored the new `locations` prop. They now
  render one pill per place, resolved to the nearest built page.
- **Every country and nation with a listing now has a page**, whatever the count.
  This removes the last orphaning case: 49 listings in 32 small countries were
  reachable only through the paginated collection index. Regions and cities keep
  the three-listing threshold, which is where one-listing places pile up.
- **Split listing routes with pagination.** `/locations/<place>/projects/` and
  `/stays/`, 24 per page, page 2+ `noindex, follow`. The overview shows a preview
  of each with "All N →". Astro allows only one catch-all segment, so the
  addresses are generated by `getStaticPaths` rather than parsed from the request.
- **Redirects are generated after the build**, not once by hand:
  - 585 legacy hub URLs, resolved against the pages actually built, so a rule can
    never point at a 404;
  - **one hop only** — the generator resolves chains rather than emitting them;
  - exact paths, never wildcards, because Cloudflare counts everything after the
    first wildcard against a 100-rule budget and silently drops the rest;
  - a rule is dropped if it would shadow a real page;
  - `data/retired-location-paths.json` records every location page ever built, so
    a page that disappears gets a tombstone to its nearest surviving parent.
    Without it, a page that vanishes simply 404s.

**Two bugs found that predate this stage**

- **The blog's pinned listings had been broken since Stage 4.** Its relation query
  still asked for the deleted `country`/`locale` fields, so the fetch failed and
  the build silently fell back to a cached snapshot. Fixed by deriving the display
  places from locations.
- **Stays never had `published_at`, `created_at` or `updated_at`.** The pilot
  schema omitted them, so publishing dates had nowhere to go. Added and
  backfilled from the canonical data.

**Known, deliberate outcomes**

- **Every legacy hub now resolves to a real page.** With countries always built,
  the former 87 that fell back to the index now land on the country's project or
  stay list.
- **543 titles exceed 60 characters**, up from 495: the new hub pages follow the
  same long-title pattern as listings. Shortening titles is the existing
  roadmap item and is deliberately not mixed into this release.
- **Blog destinations are still strings.** The `blog_posts_locations` junction
  exists but is empty; matching still uses the destination strings, which work.
  Backfilling is follow-up 3 below.

**Your review:** browse the site locally with `pnpm dev`, then open a location
page, a listing page and a blog post. Check the place pill on a listing goes to a
real page.

---

### Stage 7 — Clean up and retire

- [ ] Delete demo-only taxonomy rows and any row with no `notion_id`.
- [ ] Remove `destinations` from `blog_posts` and delete its note.
- [ ] Remove `src/lib/notion-loader.ts`, `notion-extract.mjs` and the Notion
      env vars from `.env`, `.env.example` and the deploy workflow.
- [ ] Archive one Notion export for reference.
- [ ] Update `AGENTS.md`, `docs/plans/directus-migration.md` (close Phases 3–5)
      and this file's Progress table.
- [ ] **Surface the post-migration follow-ups in §15**, which are editorial and
      deliberately deferred.

**Your review:** confirm nothing is left in Notion that only exists there, and
pick up the §15 list.

---

### Stage 8 — Trips pages

**The schema and data are already done** — pulled forward into Stage 5 on 9
December, so all 21 trips are in Directus with references, locations and statuses
preserved. Nothing is left in Notion.

What remains is site code: a `trips` loader, `/trips/{slug}/` pages, listing cards,
and a place in the location hubs. No published trips exist, so there is no live
behaviour to preserve and no deadline. This is additive and can happen at any
time after Stage 6.

---

## 10. Verification, concretely

Four comparisons, each catching something the others cannot.

| # | Compare | Catches |
|---|---|---|
| 1 | Raw export vs Notion UI | Lost rows, wrong status counts, failed body renders |
| 2 | Canonical vs raw | Dropped properties, broken relations, slug damage |
| 3 | Directus vs canonical | Import errors, silent junction drops, permission gaps |
| 4 | New build vs baseline crawl | Rendering regressions, lost hubs, broken cards, redirect gaps |

Baseline capture (Stage 0) is what makes #4 possible. Without it, "the site still
works" is an opinion.

---

## 11. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Saved lists break on changed IDs/slugs | Medium | `reference` imported verbatim and locked read-only; slug preserved; identity check in Stages 5 and 6 |
| The reference Flow double-assigns | Low | `max()+1` is safe at one-editor volume; unique index and loader guard catch it; Postgres sequence is the documented upgrade |
| Build token silently loses relations | Medium | Already happened once on the blog; explicit permission check in Stage 4 |
| Location gazetteer is a large manual job | High | Auto-resolution, alias folding, and a CSV review of ~60 rows rather than 900 |
| Tiptap mangles 1,089 unseen bodies | Medium | Bodies stored as HTML; round-trip sample in Stage 5 before publishing |
| 450 hub URLs change | Certain | 301s generated from data, one release, rankings expected to wobble 2–6 weeks |
| Body render time for 1,193 pages | Low | Cached in Stage 1; Directus serves stored HTML |
| Trips schema discovered late | Low | Closed — inventory and field map done (§2.1, §7.5) |
| ISO strictness creates more small countries | Medium | Threshold of 3 applies at every level; `featured` forces the ones you want (§13.3) |
| `search.astro` is a 68 KB monolith | Medium | Named as its own task, not a line item inside "refactor" |

---

## 12. Effort

| Stage | My time | Your time |
|---|---|---|
| 0 Baseline | 30 min | 5 min |
| 1 Raw extraction | 2–3 h | 10 min read |
| 2 Gazetteer | 1–2 days | **2–3 h of real review** |
| 3 Canonical | 1 day | 30 min |
| 4 Schema | half a day | 30 min, in Studio |
| 5 Import | 1 day | 30 min |
| 6 Cutover | 2–3 days | 1 h |
| 7 Cleanup | half a day | 15 min |
| 8 Trips | half a day | 30 min |

Roughly **8–11 days of work, spread over 2–3 calendar weeks** with review gates.
Stage 2 is the bottleneck, and it is your attention rather than my build time —
though the ISO rule has shrunk it considerably.

---

## 13. Decisions

### 13.1 Settled

Confirmed 8 December 2026.

| # | Decision | Outcome |
|---|---|---|
| 1 | `Worldwide` / `Remote` / `Nationwide` | Attribute, not place. A `scope` field on listings |
| 2 | Hong Kong | **A country.** `HK` is an ISO 3166-1 code (§6.5) |
| 3 | Islands and colonial legacy | **Settled by the ISO rule.** Code → country; no code → region under the ISO country. No judgement calls left (§6.5) |
| 4 | Hub contents | Projects and stays (and later trips) together on one page |
| 5 | Hub threshold | ≥3 listings, or `featured`, or ancestor of a built hub |
| 6 | `notion_id` | Kept permanently as an internal field |
| 7 | `facilities` | Multi-select. Types stay as collections |
| 8 | Same-organisation listings | Merged later, by hand, from the duplicate report |
| 9 | Saved-list identity | `reference` field, imported verbatim then auto-generated. §7.4 |
| 10 | Demo rows | Reconciled in place via `notion_id`, not deleted |
| 11 | Country definition | **ISO 3166-1 alpha-2, exactly. No exceptions except Kosovo** (§6.5) |
| 12 | Trips reference format | `TRIP-<n>`, not the bare Notion number |
| 13 | Trips and Projects with the same URL | Kept separate. Not a duplicate to merge |
| 14 | Hub threshold for small countries | **Keep ≥3 at every level.** Use `featured` for the handful worth having (Hong Kong, Aruba) rather than generating thin pages |
| 15 | Trips: impact areas and types | **Not now.** Migrate the 21 rows as they are; add both later, additively, when trips are real |

### 13.2 Why the ISO rule is the right answer to the colonial question

Your instinct to standardise on ISO 3166-1 solves a problem that was otherwise
going to be a series of judgement calls, so it is worth recording what it buys:

- **The framework is external and neutral.** "Hong Kong is a country because ISO
  says `HK`" is not a brand taking a position. That matters most for exactly the
  places where a position would be awkward — Aruba, Curaçao, Hong Kong, Taiwan,
  Palestine, Kosovo.
- **It protects autonomy where autonomy exists.** Aruba, Curaçao and Sint Maarten
  get their own top-level pages rather than appearing as appendages of the
  Netherlands. Bonaire, Saba and Sint Eustatius share `BQ`, which is what the
  standard actually says.
- **It removes the metropole framing without inventing one.** Madeira is a
  `region` of Portugal because it has no code of its own, not because anyone
  decided it belongs to Portugal. There is no "overseas territory" vocabulary
  anywhere in the generated labels.
- **It is checkable.** A build-time assertion that every `country` row has a
  valid code catches the `Panana` class of error permanently, rather than relying
  on review.

The one editorial choice left is **naming**, and it should stay editorial:
canonical `name` is the ISO English short name, `aliases` carry everything else
people call it, and the hub `intro` is where nuance lives ("a constituent country
of the Kingdom of the Netherlands"). Labels, breadcrumbs and generated meta
descriptions stay neutral and assert nothing about sovereignty.

Kosovo is the documented exception: `XK` is user-assigned rather than official
ISO. Calling it a region of Serbia would be a political statement the standard
declines to make, so it is a country with `XK` and a note.

### 13.3 Open

Only Stage 8 items remain. Nothing blocks Stage 0.

| # | Decision | Blocks | Note |
|---|---|---|---|
| 1 | Add `"trip"` to the PocketBase `item_type` selects? | Stage 8 only | The sole PocketBase change in this plan; needs explicit approval |
| 2 | Trips: `group_size` as free text or a number? | Stage 8 | All 21 rows are empty, so there is no data to constrain the choice |

---

## 14. Reference

| Path | Relevance |
|---|---|
| `src/lib/notion-loader.ts` | Current fetch + body render pipeline; source for Stage 1 |
| `src/content.config.ts` | `p*`/`s*` schemas; the shape Stage 6 replaces |
| `scripts/directus/notion-extract.mjs` | Existing extractor to generalise |
| `scripts/directus/schema.mjs` | Existing schema pattern and helpers |
| `scripts/directus/client.mjs` | REST client used by all migration scripts |
| `src/utils/related.ts` | Place matching in one module; the intended swap point |
| `src/pages/projects/[country]/[locale]/[...page].astro` | The 450-hub pattern being replaced |
| `src/pages/api/items.json.ts` | Identity contract for saved lists |
| `src/pages/search.astro` | Largest single consumer of listing data |
| `src/data/country-aliases.ts` | Acknowledgement prose; stays in code, not merged into `aliases` |
| `docs/plans/roadmap.md` §2 | Original locations plan; URL and threshold rules still apply |
| `docs/plans/directus-migration.md` §10 | Schema-change rules; this plan obeys them |

---

## 15. Post-migration follow-ups

Deliberately deferred: each needs live data or editorial judgement, not a script.
**Stage 7 surfaces this list.** Recorded here so it is not lost when the migration
machinery is retired.

### 15.1 Location curation pass

The gazetteer was built from the places listings happened to name, then matched
against a gazetteer. It is a good first pass, not a curated gazetteer. Once the
site is live and location pages exist:

- **Review the 35 inferred rows** (listed in `location-problems.md`). Each was
  placed under the listing's country because no gazetteer entry existed. Some are
  likely too specific — a village where the useful hub is the nearest town — and
  some need an intermediate region adding for breadcrumbs to make sense.
- **Merge duplicates that only become obvious with pages**, e.g.
  `australia/palmdale` alongside `australia/palmdale-nsw`.
- **Check the type of borderline rows**: a region recorded as a city still gets a
  page, but the breadcrumb and the hub filter are wrong.
- **Add `intro` copy and `featured` flags** to the locations worth promoting,
  since hub pages need something to say and the threshold of 3 leaves small
  places without a page.

Edit `data/locations.seed.json` and run `pnpm migration:locations`; the
invariants catch mistakes before anything reaches Directus. After Stage 5,
Directus is the source of truth and the seed stops changing — edit in the Studio
instead.

### 15.3 Finish the blog's move onto locations

`blog_posts_locations` exists but is empty. The blog still matches places through
its `destinations` strings, which works but means a post's place and a listing's
place are two different things. Backfill the junction from `destinations` through
the gazetteer, switch `src/utils/related.ts` to use it, then drop
`destinations`.

### 15.4 Hub page titles

The 139 location pages inherit the same long-title pattern as listings, which
pushes the site's over-60-character count from 495 to 543. Shorten them with the
rest of the title backlog rather than in a release that also moves URLs.

### 15.2 Publish the gazetteer source, for consistency

The gazetteer is **GeoNames** (<https://download.geonames.org/export/dump/>),
using four extracts:

| File | Supplies |
|---|---|
| `cities1000.txt` | Places of 1,000+ people: name, country, admin1/admin2, coordinates, population |
| `admin1CodesASCII.txt` | States, provinces, nations, and their codes |
| `admin2Codes.txt` | Counties and council areas |
| `countryInfo.txt` | ISO 3166-1 codes and names |

**Matching rules**, so a hand-added location behaves the same way:

1. Fold the name — case, accents, ligatures (`æ`→`ae`, `ø`→`o`), punctuation.
2. Strip trailing region codes (`Charlotte NC` → `Charlotte`) and expand `Co.` to
   `County`.
3. Look up in the order: curated table, city, admin1, admin2.
4. Prefer a city when a city of that name has 100,000+ people; otherwise prefer
   the region. "Chiang Mai" is the city; "California" is the state.
5. Take the listing's country as a tie-breaker, never an override.
6. Record a place's own `country_code`, `iso_3166_2` and coordinates when adding
   one by hand, so a later import does not create a second page for the same
   place.

`pnpm migration:geonames` re-downloads the extracts into `.cache/geonames`.

---

## 16. Studio notes

Hard-won details worth not rediscovering.

**Status pill colours need two lists.** The dropdown and the table view read
different option lists:

| Where | Reads | Needs |
|---|---|---|
| Item page dropdown dots | `meta.options.choices` | `color` (a CSS colour) |
| Table and card pills | `meta.display_options.choices` | `background` and `foreground` |

Setting only the first leaves every pill grey, because the display cannot match
the value to a choice and falls back to the theme's neutral colours. Both are
written by `scripts/directus/lib/status-colours.mjs`, which every schema script
uses, so a re-run keeps them in step.

**Facilities are a taxonomy.** `stay_facilities` holds the 22 options and stays
link to them through `stays_facilities`. They were free-form tags until 10
December.

**A Directus field type cannot be changed through the API.** Attempting it drops
the column and leaves an alias behind — it has happened twice. Widen the column
(`schema.max_length`) or drop and recreate the field, then re-import the value.

**Flows cannot reach the database from a script.** Run Script is a sandbox with
no services, filesystem or network. Anything that needs data must use Read Data
first and the data chain to pass it in.

---

## Progress

| Date | Stage | What changed | By |
|---|---|---|---|
| 8 Dec 2026 | — | Plan written after a read-only survey of Notion (Projects 1,089 / Stays 104 / 496 published), the demo Directus data and the current hub structure. | Agent |
| 8 Dec 2026 | — | Decisions 1–8 confirmed, with Hong Kong set as a region of China. Added §7.4 (saved-list identity and the `reference` field), §13.2 (islands and colonial legacy framework) and Trips access steps. | Agent |
| 8 Dec 2026 | — | Trips shared and inventoried (21 rows, 0 published, no images, no impact areas). **Country rule changed to ISO 3166-1** (§6.5): Hong Kong, Aruba and the other coded territories become countries; England, Scotland, Wales and Northern Ireland become nations under GB. Added §2.1, §7.5 and the ISO invariant checks in Stage 2. | Agent |
| 8 Dec 2026 | — | Closed the last two planning decisions: hub threshold stays at ≥3 at every level with `featured` for exceptions; Trips migrates as-is with impact areas and types added later. §13.3 now holds only two Stage 8 items. Plan fully decided. | Agent |
| 9 Dec 2026 | 0 | Stage 0 complete. Directus schema/permissions snapshot, 1,241-page baseline crawl, three Notion CSVs (1,089 + 104 + 21), 12 blog pins and 22 demo IDs captured to `docs/migration-snapshots/2026-12-09/`. Found 585 real hubs, 474 of them with 1–2 listings; three pre-existing duplicate titles; one orphaned published stay with no slug. Corrected the plan: no scheduled build exists. Outstanding: Pikapods dump timestamp. | Agent |
| 9 Dec 2026 | 0 | Snapshot folder gitignored after finding the publish flow's GitHub token in `directus/operations.json`; removed from the unpushed commit and pruned from the object database. Site rebuilt to clear the `/stays//` broken link; baseline re-captured and the pre-rebuild capture retained for comparison. | Agent |
| 9 Dec 2026 | 1 | Raw extraction complete: 1,089 projects, 104 stays, 21 trips, 12 project types, 19 impact areas, 1,214 bodies to `.cache/notion/raw/`. 1,236 API requests with 0 rate-limit responses, 0 failures, 0 unresolved relations. Established that listing bodies contain no images or tables and are short (median 725 chars), with three cleanup items for Stage 3. | Agent |
| 9 Dec 2026 | 2 | Location gazetteer built. 756 distinct values (110 country, 646 place) resolved to 922 locations using ISO 3166-1 and GeoNames. 752 mapped, 4 non-places, 0 unresolved, 0 needing a decision; 35 inferred to review. ISO, inheritance, parent and duplicate invariants enforced by script. Fixed a province/capital name collision nesting places inside cities, and a dominance test that was computed on single-country rows only. Added §15 post-migration follow-ups (location curation; publishing the gazetteer source). Approved by Matt. | Agent |
| 9 Dec 2026 | 3 | Canonical dataset built: 1,089 projects, 104 stays, 21 trips, 12 project types, 10 stay types, 19 impact areas, all joined to the location tree. 349 slugs generated, 4 de-duplicated, 0 published slugs moved; 29 untitled rows deliberately left slugless. Bodies cleaned (1 callout, 78 bold rewrites, 1 dead notion link). Fixed a renderer bug that dropped video URLs and bumped the body cache to v2. Unified three diverging `fold` implementations into `scripts/migration/lib/fold.mjs`. All invariants pass. Awaiting approval for Stage 4. | Agent |
| 9 Dec 2026 | 4 | Directus schema applied with the database dump confirmed at 14:09:36. Six new collections (`locations`, `stay_types`, four junctions), 18 location fields, projects +17/−2, stays +23/−3; 586 → 660 fields. Editorial fields hidden from the build token and MCP user, verified against their real tokens. Local build still 1,302 pages, blog relations intact. Fixed two issues found by the checks: unparented tab groups, and a pre-existing MCP gap on `project_types`. Awaiting approval for Stage 5. | Agent |
| 9 Dec 2026 | 5 | Imported 922 locations, 12 project types, 10 stay types, 19 impact areas, 1,089 projects and 104 stays; Published rows held at Pending, verified, then 495 published. Demo rows adopted by slug so IDs and the 12 blog pins survived. Fixed five silent failures: taxonomy twinning (design codes vs slugs), impact links matched on the wrong field (−47 links, restored), a 255-character URL, a column destroyed by a field-type change, and a reference Flow that this Directus build cannot run. Replaced the Flow with `pnpm directus:references`. | Agent |
| 9 Dec 2026 | 5 | Post-review corrections. `image_source` (projects and stays) and `projects.outreach` were plain text despite being multi-selects in Notion; dropped, recreated as JSON multi-selects and re-imported, restoring 75 projects and 25 stays with two values. Trips pulled forward from Stage 8: `trips` + `trips_locations` created, 21 rows imported with references, locations and statuses. All content is now out of Notion. Verification passes including trips. | Agent |
| 10 Dec 2026 | 5 | Three post-review fixes. **Status pills** were grey in table view because `display_options.choices` still held the pilot defaults; both option lists are now written from a shared palette module (projects 10, stays 8, trips 13). **Facilities** became a `stay_facilities` taxonomy with a junction: 22 options, 261 links across 63 stays, matching the source exactly. **References** are now assigned automatically by a working Flow (Read → Script → Update), after the first attempt failed because the script sandbox has no database access. Verified a new row gets PRO-1183 and an explicitly supplied reference is left alone. Tabs, colours and the reference flow all confirmed. | Agent |
| 10 Dec 2026 | 6 | Site cut over to Directus. New loaders for projects, stays, trips and locations; 25 files refactored off the Notion property shape; `/locations/` pages replace 585 country/locale hubs; 585 redirects generated from the Stage 0 baseline. Build 1,302 → 818 pages with all 495 listing URLs identical, 495 items in `items.json` with zero IDs lost, all SEO checks passing and zero broken internal links. Found and fixed two pre-existing bugs: the blog's pinned-listings query had been failing since Stage 4 (falling back to a snapshot), and stays had no date fields at all. Awaiting a live deploy check, then Stage 7. | Agent |
| 10 Dec 2026 | 6 | Post-review fixes. Restored listing bodies (custom loaders need `set:html`, not `render()`), place pills, and rebuilt the hub rule so every country/nation with a listing has a page. Split `/locations/<place>/projects/` and `/stays/` with 24-per-page pagination. Redirects now generated after the build from 585 legacy URLs plus a committed list of every location page ever built, so a page that disappears is tombstoned rather than 404ing. Build 818 → 1,086 pages, 407 location pages, 1,055 sitemap URLs, 621 redirects, zero broken internal links. | Agent |
| 10 Dec 2026 | 6 | Deployed. First workflow run was rejected by Cloudflare: two legacy wildcard rules (`/project/*`, `/stay/*`) sat early in `_redirects`, and Cloudflare counts every rule after the first wildcard against a 100-rule dynamic budget, so the 585 generated rules were refused. The generator now emits exact rules first and wildcards last. Second run deployed successfully. Live checks: home, listing, location overview, type list and blog all 200; small countries that previously had no page return 200; old hubs 301 to the correct type list; listing bodies and place pills present; `/api/items.json` 495 items, `PRO-28` intact. | Agent |
| 10 Dec 2026 | — | Editor access built, with no user attached yet. Three policies: `Studio app access` (app access, comments, colleague names, notifications, saved layouts), `Listings editor` (create/read/update on projects, stays and trips; junctions need full CRUD because Directus writes relations through them) and `Taxonomy read-only` (five taxonomies). Grouped into an `Editor` role, so Settings, blog, Flows and Users are absent rather than disabled. Also fixed the MCP user, which had read-only on every junction — relation edits were silently dropped — and no `directus_comments` read. Codified in `scripts/directus/editor-access.mjs` and `stage4-permissions.mjs`, which no longer rewrites `trips` twice per run. | Agent |
| 11 Dec 2026 | — | Listing dates are automatic. `created_at` takes `date-created` and is read-only; `updated_at` takes `date-created` + `date-updated` so it is set when the item is created instead of staying null until the first edit. A new flow, `Set first published date — listings`, stamps `published_at` when a project, stay or trip first becomes Published, which also stops new listings sorting to 1970. Verified create-as-published and draft → publish on all three collections; the flow also dated project 665, the one published row that had no date. See `scripts/directus/listing-dates.mjs`. | Agent |
| 11 Dec 2026 | — | Fixed the Trips form: its tab container was created with the `group-raw` interface, so Content, Taxonomy, SEO and Internal rendered flat rather than as tabs. It is now `group-tabs` with `fillWidth`, matching the other three collections, and the four tab labels are set. Cause was `rawGroup("tabs")` in `trips-schema.mjs`; a `groupTabs` builder now lives in `lib/fields.mjs`, and the script patches the existing collection on every run so this cannot recur silently. | Agent |
| 11 Dec 2026 | — | Jade's account created (`jadelouiseweston@gmail.com`) with the `Editor` role, confirmed in use. Two additions: a fourth policy, `Locations editor`, gives create and update on `locations` without `parent`, `status` or `full_path`, so a new place arrives as a draft with no position in the tree and a typo can be fixed without touching the hierarchy; delete is granted on projects, stays, trips and locations so a mistake can be undone. A flow, `Notify Matt of new locations`, pushes an in-app notification naming the place and linking to the item, so the parent and publish step can follow. Verified against a temporary user with the real `Editor` role: she can add a location from inside a new listing and the junction is written on save; rename succeeds; `parent`, `status` and publishing are refused. The notification first ran `$trigger` and was silently dropped, because the role could not insert into `directus_notifications`; the role now holds create there and the operation runs `$trigger`, so the notification is attributed to Jade rather than the system. Test rows, notification and user all removed. | Agent |
