# Listings and Locations Migration — Notion to Directus

**Status:** Stage 0 complete (9 December 2026). Stage 1 awaiting approval.
**Created:** 8 December 2026
**Last updated:** 9 December 2026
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

**Stage 0 is complete** (9 December 2026). Schema, permissions, a 1,241-page
baseline crawl, three Notion CSVs and the link/ID record are all in
`docs/migration-snapshots/2026-12-09/`, with a report at `README.md` in that
folder. One item is outstanding from that stage: **confirming the Pikapods
database dump**, which must be done before Stage 4.

**Next action.** Approve **Stage 1** — raw extraction of 1,214 rows and their
page bodies to a local immutable store. Read-only against Notion, no Directus
writes.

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
to Incomplete that afternoon, after the last deploy, so the live site still shows
56. That is the expected one-row gap between the deployed baseline and current
Notion content, not a discrepancy to fix — see
`docs/migration-snapshots/2026-12-09/README.md`.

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
| 1 | Trips migrated in Stage 8, after the listings | 21 rows, 0 published; small but non-blocking |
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
2. **Auto-generate on create** with a Flow: event hook on `items.create` reads
   the highest existing number, adds one, and writes `PRO-<n>` / `STA-<n>`. The
   format must match the imported values exactly (`PRO-777`, not `PRO-0777`) or
   the tokens stop being uniform. At your edit volume — one editor, one create
   at a time — `max()+1` is safe. If concurrent imports ever become real, swap
   the Flow for a Postgres sequence with a column default.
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

### Stage 1 — Raw extraction (read-only, ~2–3 h)

Pull everything to a local immutable store. No cleaning, no Directus writes.

- [ ] `scripts/notion/export.mjs` — generalises the existing
      `notion-extract.mjs`. Queries **without a status filter**.
- [ ] Writes `.cache/notion/raw/projects.json`, `stays.json`,
      `project_types.json`, `impact_areas.json`, plus one file per page body.
- [ ] Each record keeps the raw property payload, `last_edited_time`, and
      `notion_id`. Bodies rendered to HTML with the existing
      `notion-rehype-k` pipeline.
- [ ] A manifest with row counts, a content hash per file, and the extraction
      timestamp.
- [ ] Retry and rate-limit handling: ~1,193 pages means ~1,193 block walks.
      Expect 20–45 minutes of API time.

**Checks I run:**
- counts match the §2 table exactly;
- status distributions match exactly;
- no page failed to render (any failure is written to the manifest, not skipped);
- body-length distribution has no unexplained zero-length cluster;
- every relation target ID resolves inside the same export.

**Your review:** read `.cache/notion/raw/reports/extraction.md`. It shows the
counts, the status split, the 20 largest and 20 smallest bodies by character
count, and any failures. You are checking one thing: does it look like your
database?

**Nothing is written to Directus in this stage.**

---

### Stage 2 — The location gazetteer (1–2 days, mostly your review)

The hard stage, and the one that decides whether the rest works. This produces a
versioned, human-approved list of every place in the data.

- [ ] Extract every distinct `pCountry`, `pRegion`, `pCity`, `pLocale` value with
      its row count, across Projects, Stays **and Trips**.
- [ ] **Country table, generated from ISO 3166-1.** Not hand-reviewed from
      scratch: load the official code list, match each Notion value by name and
      by known alias, and keep only the rows content actually references. The
      hand-review is for the unmatched residue and the aliases, not for 76
      decisions.
- [ ] **Invariant check.** Every `country` row has a valid ISO alpha-2; no other
      row has one. Applied to every row in the tree, not a sample.
- [ ] **Region and city classification.** Union of `pRegion`, `pCity` and
      `pLocale`; each value classified as region or city. `Cornwall`,
      `California` and `Yorkshire` are regions even though they sit in
      `pLocale`. `Highland` is a region used as a locale.
- [ ] **Auto-resolution.** Match unresolved names against an offline gazetteer
      (`country-state-city` or a GeoNames extract) to propose type, parent and
      coordinates. Only the residue needs a human.
- [ ] **Typo and alias pass.** `Tblisi` → alias of Tbilisi; `Utrect`/`Uterecht`
      → Utrecht; `Manilla` → Manila; `Stockholm`/`Stokholm`; `Sofía` → Sofia.
- [ ] **Tree assembly.** Create intermediate rows where the data implies them:
      Scotland → Highland → Findhorn exists because a listing names both.
- [ ] **Outputs, all versioned in the repo:**
      - `data/locations.seed.json` — the canonical tree
      - `reports/location-mapping.csv` — one row per distinct Notion value
      - `reports/location-problems.md` — residual ambiguity, unpairable values
- [ ] Every raw value maps to a location, an alias, or an explicit `unmapped`
      flag with a reason. Nothing is dropped silently.

**Checks I run:**
- every distinct raw value appears exactly once in the CSV;
- every published listing resolves to at least one `city` or `region` or
  `country` row (target: 496/496, with `unmapped` only by your decision);
- **ISO invariant holds on every row:** a code ⟺ `type = country`; Kosovo the
  only documented exception;
- no duplicate `full_path`; no city whose `country_code` disagrees with its
  ancestor;
- UK nations sit under United Kingdom, not beside it;
- Hong Kong, Aruba, Curaçao and Sint Maarten are standalone countries with no
  parent;
- the 450 old hub pairs all have a target.

**Your review:** this is the one file you must actually read —
`reports/location-mapping.csv`. It is one line per distinct value, sorted by row
count, with the raw name, proposed location and type, parent, and a confidence
flag. **The ISO rule should cut this from roughly 60 decisions to under 15** —
mostly the `Dutch Caribbean` split, the Kosovo note, and any aliases you want
worded differently. I will mark those at the top of `location-problems.md` so you
only read those.

---

### Stage 3 — Canonical dataset (1 day, still no Directus)

Turn raw + gazetteer into exactly what Directus will receive.

- [ ] `scripts/migrate/build-canonical.mjs` — deterministic, re-runnable.
- [ ] Applies the §7 field maps, the status vocabulary, and the location
      relations.
- [ ] Slug resolution: keep existing slugs; generate from title where missing
      (335 projects, 32 stays); suffix the three duplicate pairs, never moving a
      published slug.
- [ ] Relationship graph: types, impacts, locations, blog pins.
- [ ] Writes `.cache/canonical/*.json` plus:
      - `reports/canonical-summary.md` — counts per collection and status
      - `reports/slug-changes.csv` — every generated or changed slug
      - `reports/duplicate-listings.md` — the 17 same-URL groups
      - `reports/field-coverage.csv` — every Notion property and how many rows
        survived into Directus, so nothing is dropped unnoticed

**Checks I run:**
- 1,089 / 104 row counts preserved;
- every project has ≥1 location and ≥1 type where the source had one;
- referential integrity across the whole graph;
- `field-coverage.csv` shows no property at 0 unless the source was 0;
- a side-by-side diff of five records (one published, one pending, one
  incomplete, one stay, the no-slug stay) — raw on the left, canonical on the
  right.

**Your review:** `reports/canonical-summary.md` and the five-record diff. You are
checking that a listing you know well survived intact.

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

### Stage 4 — Directus schema (half a day)

Additive and scripted, following `directus-migration.md` §10.

- [ ] **Database dump first.** Take it immediately before this stage, and record
      the timestamp in the report.
- [ ] `scripts/directus/locations-schema.mjs` — `locations`, the junctions, the
      `stay_types` collection, `blog_posts_locations`.
- [ ] `scripts/directus/listings-schema.mjs` — `projects` and `stays` rebuild.
      Because this renames and removes fields, it needs the dump window, not a
      casual re-run.
- [ ] Field-level read restrictions so `internal_notes`, `ai_notes`, `outreach`
      and `last_contacted` are invisible to the build token and the MCP user.
- [ ] Grant the build token read on every new junction. This is the known
      silent-failure trap from the blog migration.
- [ ] `reference` field on `projects` and `stays`: unique, read-only after
      create. The creation Flow is built in Stage 5, once the imported values
      are in place.
- [ ] `previous_slugs` JSON on both, for redirect generation.
- [ ] Studio ergonomics: content/relations/internal tabs, status labels,
      `sort` on junctions, `full_path` read-only.

**Checks I run:**
- schema dump round-trips;
- permissions verified by querying as the build token (not the admin token);
- creating a test location with a child in the Studio produces a correct
  `full_path`;
- the blog and all 71 posts still render unchanged after the schema change.

**Your review:** open Studio, add a test location and a child, tag a demo project
with it, confirm the caption and ordering behave. Delete the test afterwards.

---

### Stage 5 — Import, unpublished (1 day)

Location rows first, then taxonomies, then listings with **every status mapping
to a non-publishing value**.

- [ ] **Reconcile, do not delete.** Write `notion_id` onto the 22 demo rows by
      slug first (verified 1:1). Imports then match on `notion_id`, so IDs,
      revisions and the 12 blog pins survive.
- [ ] Import `locations` from the seed.
- [ ] Import `stay_types`, reconcile `project_types` (8 → 12) and
      `impact_areas` (curly-apostrophe `Women’s Empowerment`).
- [ ] Import all 1,089 projects and 104 stays with bodies.
- [ ] Import the junction rows, with `sort` preserving the source order.
- [ ] Once all references are imported, build the **reference Flow**: event hook
      on `items.create` for `projects` and `stays` → read highest existing
      number → write `PRO-<n+1>` / `STA-<n+1>`. Test on a throwaway row.
- [ ] Flip only the 440 + 56 `Published` rows last, in a single pass, after
      checks pass.

**Checks I run:**
- counts match the canonical dataset exactly, per status;
- random sample of 20 rows compared field by field against the raw export;
- every project has its locations, types and impacts;
- the 12 blog pins still resolve to the same project IDs;
- body HTML spot-check for a table, an image, a link, and a long post;
- `/api/items.json` identity check: every published `pID`/`sSlug` still present.

**Your review:** browse the Studio — a published project, a Pending one, a stay,
and a location with several children. Then confirm the 12 pinned projects on
those blog posts are the ones you expect.

---

### Stage 6 — Code cutover (2–3 days)

The site starts reading Directus.

- [ ] `src/lib/directus-loader.ts` gains loaders for `projects`, `stays`,
      `locations` (and `trips` later), sharing a helper with the blog loader.
- [ ] `src/content.config.ts` swaps `notionLoader` for them.
- [ ] Refactor the 28 files that read `data.properties.pX`. Highest risk first:
      `ProjectPage.astro`, `StayPage.astro`, `[...page]` hubs, `search.astro`,
      `api/items.json.ts`, `related.ts`, the cards and dropdowns.
- [ ] New `/locations/[...path].astro` plus a `/locations/` index.
- [ ] Tree roll-up helper: given a location, return the listing set for its
      subtree.
- [ ] Redirect generation from the dataset into `redirects`, consumed by
      `astro.config.mjs`.
- [ ] Keep `notion-loader.ts` and the env vars in place until Stage 7 passes.

**Checks I run:**
- full build, page count compared to baseline;
- every baseline URL either returns 200 or has a 301 to a hub that exists;
- listing URLs byte-identical in slug terms;
- `/api/items.json` diff: no published item lost its ID;
- hub listing counts reconcile against the tree;
- `pnpm seo:schema`, `pnpm seo:links`, `pnpm seo:listings` all pass;
- tag pages, RSS, search, related sections, saved lists.

**Your review:** a staging build at a preview URL — spot-check five pages you
know well, plus a location hub and a country hub.

---

### Stage 7 — Clean up and retire

- [ ] Delete demo-only taxonomy rows and any row with no `notion_id`.
- [ ] Remove `destinations` from `blog_posts` and delete its note.
- [ ] Remove `src/lib/notion-loader.ts`, `notion-extract.mjs` and the Notion
      env vars from `.env`, `.env.example` and the deploy workflow.
- [ ] Archive one Notion export for reference.
- [ ] Update `AGENTS.md`, `docs/plans/directus-migration.md` (close Phases 3–5)
      and this file's Progress table.

**Your review:** confirm nothing is left in Notion that only exists there.

---

### Stage 8 — Trips

Runs once the listings are stable. Access and the field map are already done
(§2.1, §7.5), so this is the same pattern in miniature: schema → import
unpublished → code → publish when you are ready. No published trips exist, so
there is no live behaviour to preserve and no deadline.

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

## Progress

| Date | Stage | What changed | By |
|---|---|---|---|
| 8 Dec 2026 | — | Plan written after a read-only survey of Notion (Projects 1,089 / Stays 104 / 496 published), the demo Directus data and the current hub structure. | Agent |
| 8 Dec 2026 | — | Decisions 1–8 confirmed, with Hong Kong set as a region of China. Added §7.4 (saved-list identity and the `reference` field), §13.2 (islands and colonial legacy framework) and Trips access steps. | Agent |
| 8 Dec 2026 | — | Trips shared and inventoried (21 rows, 0 published, no images, no impact areas). **Country rule changed to ISO 3166-1** (§6.5): Hong Kong, Aruba and the other coded territories become countries; England, Scotland, Wales and Northern Ireland become nations under GB. Added §2.1, §7.5 and the ISO invariant checks in Stage 2. | Agent |
| 8 Dec 2026 | — | Closed the last two planning decisions: hub threshold stays at ≥3 at every level with `featured` for exceptions; Trips migrates as-is with impact areas and types added later. §13.3 now holds only two Stage 8 items. Plan fully decided. | Agent |
| 9 Dec 2026 | 0 | Stage 0 complete. Directus schema/permissions snapshot, 1,241-page baseline crawl, three Notion CSVs (1,089 + 104 + 21), 12 blog pins and 22 demo IDs captured to `docs/migration-snapshots/2026-12-09/`. Found 585 real hubs, 474 of them with 1–2 listings; three pre-existing duplicate titles; one orphaned published stay with no slug. Corrected the plan: no scheduled build exists. Outstanding: Pikapods dump timestamp. Awaiting approval for Stage 1. | Agent |
