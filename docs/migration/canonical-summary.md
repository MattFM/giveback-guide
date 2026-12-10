# Canonical dataset summary

Generated 2026-12-10T12:10:35.084Z. Inputs: Stage 1 raw cache + Stage 2 gazetteer.

## Rows

| Collection | Rows | Published | Reference | With locations | With types | With impact areas | With body |
|---|---|---|---|---|---|---|---|
| projects | 1089 | 440 | 1089 | 1067 | 907 | 761 | 744 |
| stays | 104 | 55 | 104 | 102 | 76 | 74 | 71 |
| trips | 21 | 0 | 21 | 18 | 0 | 0 | 2 |

## Status vocabulary

**projects**

- Published: 440
- Pending: 268
- Incomplete: 149
- To Check: 91
- Repository: 37
- Closed: 31
- AI Query: 24
- Rejected: 24
- AI Rejected: 14
- Not Sure: 11

**stays**

- Published: 55
- Incomplete: 20
- Pending: 14
- Rejected: 6
- Closed: 3
- To Check: 2
- Repository: 2
- AI Query: 2

**trips**

- Incomplete: 17
- Pending: 2
- (none): 1
- To Check: 1

## Slugs

383 slug changes in total. See `slug-changes.csv`.
- generated from title: 349
- normalised, unpublished only: 1
- de-duplicated: 4

## Location tagging

Tags by location type: nation 39, city 1144, region 238, country 190
- projects: **22** with no location (the row names no place at all)
- stays: **2** with no location (the row names no place at all)
- trips: **3** with no location (the row names no place at all)

A listing with no location still gets its own page; it simply appears on no hub.

## Body cleanup

- callouts converted to blockquotes: 1
- bodies with `<b>` rewritten to `<strong>`: 78
- video embeds dropped: 2
- notion-* classes stripped: 2
- dead `notion.so` links unwrapped: 1
  - Stay in homestays, guesthouses or forest camps at this community ecotourism project → https://www.notion.so/7732d0bc67e847bb9f266d3fc5ee7f84

## Taxonomies

- project types: 12
- stay types: 10
- stay facilities: 22
- impact areas: 19

Unmatched relation targets would appear above as a shortfall against the source counts.

## Data gaps preserved, not papered over

- **29 untitled rows**, all non-published research notes: Repository 20, To Check 7, Rejected 2. They keep the placeholder title so they remain findable in the Studio.
- **1 published row without a date**: `rascals-cafe`. Left null on purpose — the live site already sorts it last, and backfilling would move it up the list as a side effect of the migration.

## Blog pins

The 12 blog→project pins live in Directus, not Notion, so they are not part of this dataset.
They survive the import because the demo rows are matched by `notion_id`. Verified in Stage 5.
