# Location gazetteer — review notes

Generated 2026-12-09 from the Stage 1 Notion cache and GeoNames.

**The rule:** ISO 3166-1 alpha-2 defines a country. If a place has a code it is a `country`;
if it does not it is a `nation`, `region` or `city`. England, Scotland, Wales and Northern
Ireland have no code, so they are nations under GB. Kosovo (`XK`) is the documented exception.

**How to review:** read the first section only. Everything below it is a skim.
The full row-per-value list is `location-mapping.csv`, sorted by how many listings use each value.

## Needs a decision (0)

None.

## Inferred — skim these (35)

Not found in the gazetteer, but the listing names one country, so the place was created
under that country rather than dropped. Usually right; worth a glance for a wrong country.

- Villimalé → `maldives/villimale` (4)
- Tamraght → `morocco/tamraght` (4)
- Chi Phat → `cambodia/chi-phat` (3)
- Salawas → `india/salawas` (3)
- Akaroa → `new-zealand/akaroa` (2)
- Burnside → `united-kingdom/burnside` (2)
- Badrashin → `egypt/badrashin` (2)
- Outram → `singapore/outram` (2)
- Rocher → `singapore/rocher` (2)
- Domazhyr → `ukraine/domazhyr` (2)
- Aït Benhaddou → `morocco/ait-benhaddou` (2)
- Liscarroll → `ireland/liscarroll` (2)
- Gradil → `portugal/gradil` (2)
- Kadlín → `czechia/kadlin` (2)
- Lumbini → `nepal/lumbini` (2)
- Kuterevo → `croatia/kuterevo` (2)
- Pieterburen → `netherlands/pieterburen` (2)
- Sólheimar → `iceland/solheimar` (2)
- Naranjito → `costa-rica/naranjito` (2)
- Dhanotu → `india/dhanotu` (2)
- Khayelitsha → `south-africa/khayelitsha` (1)
- Built Lawang → `indonesia/built-lawang` (1)
- Bukit → `indonesia/bukit` (1)
- Abiansemal → `indonesia/abiansemal` (1)
- Diani → `kenya/diani` (1)
- High Falls → `united-states/high-falls` (1)
- Palmdale → `australia/palmdale` (1)
- Palmdale NSW → `australia/palmdale-nsw` (1)
- Cape Maclear → `malawi/cape-maclear` (1)
- Dol Dol → `kenya/dol-dol` (1)
- Paraa → `uganda/paraa` (1)
- Chilha → `nepal/chilha` (1)
- Mount Victoria → `australia/mount-victoria` (1)
- Phaplu → `nepal/phaplu` (1)
- Steung Areng Valley → `cambodia/steung-areng-valley` (1)

## Not places (4)

- **Nationwide** — A scope, not a location.
- **Worldwide** — A scope, not a location. Use the listing `scope` field.
- **Remote** — A scope, not a location. One published listing is affected.
- **Dutch Caribbean** — A grouping. Split into Aruba (AW) and Bonaire, Sint Eustatius and Saba (BQ).

## Tree shape

| Type | Count |
|---|---|
| country | 104 |
| nation | 4 |
| region | 332 |
| city | 482 |
| **total** | **922** |

Deepest paths:
- 4 · `united-kingdom/england/borough-of-oldham/oldham`
- 4 · `united-kingdom/england/borough-of-stockport/stockport`
- 4 · `united-kingdom/england/bournemouth-christchurch-and-poole-council/bournemouth`
- 4 · `united-kingdom/england/calderdale/todmorden`
- 4 · `united-kingdom/england/cambridgeshire/cambridge`
- 4 · `united-kingdom/england/cheshire-east/crewe`
- 4 · `united-kingdom/england/city-and-borough-of-leeds/leeds`
- 4 · `united-kingdom/england/city-and-borough-of-wakefield/knottingley`
- 4 · `united-kingdom/england/city-of-bristol/bristol`
- 4 · `united-kingdom/england/city-of-leicester/leicester`
- 4 · `united-kingdom/england/city-of-york/york`
- 4 · `united-kingdom/england/cornwall/looe`
- 4 · `united-kingdom/england/cumbria/carlisle`
- 4 · `united-kingdom/england/devon/newton-abbot`
- 4 · `united-kingdom/england/greater-london/london`
