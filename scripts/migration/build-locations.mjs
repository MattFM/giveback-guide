#!/usr/bin/env node
/**
 * Stage 2, step 2 — resolve the inventory into a locations tree.
 *
 * Rules, in order of authority:
 *
 *   1. A country value resolves through an alias table to ISO 3166-1. If a
 *      place has an alpha-2 code it is a `country` (§6.5 of the plan).
 *   2. England, Scotland, Wales and Northern Ireland have no ISO 3166-1 code,
 *      so they are `nation` rows under GB.
 *   3. A place value resolves through GeoNames by name. Country context from the
 *      listing is a tie-breaker, never an override.
 *   4. admin1 (state, province, nation) is always inserted as a `region` when
 *      its name differs from the place's. admin2 (county, council area) is
 *      inserted only for GB, because there the nation is not the region people
 *      mean — "UK → Scotland → Highland → Findhorn" is the shape the plan asks
 *      for, and "US → County → State → City" is not.
 *   5. Anything unmatched is reported, never guessed silently.
 *
 * Outputs:
 *   data/locations.seed.json              the tree, for Stage 4
 *   data/locations.mapping.json           raw value → location path, for Stage 3
 *   docs/migration/location-mapping.csv   the review file
 *   docs/migration/location-problems.md   only what needs a decision
 *
 * Needs the GeoNames extracts in .cache/geonames (see download-geonames.mjs).
 *
 * Usage: node scripts/migration/build-locations.mjs
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fold, slugify } from "./lib/fold.mjs";

const root = process.cwd();
const inventory = JSON.parse(readFileSync(path.join(root, ".cache", "locations", "inventory.json"), "utf8"));
const geoDir = path.join(root, ".cache", "geonames");
const seedDir = path.join(root, "data");
const docsDir = path.join(root, "docs", "migration");
mkdirSync(seedDir, { recursive: true });
mkdirSync(docsDir, { recursive: true });

// ---------------------------------------------------------------------------
// Normalisation and slugs
// ---------------------------------------------------------------------------

/**
 * Fold a name to a comparison key. NFD handles accents; ligatures and stroked
 * letters need explicit mapping because they do not decompose — without this,
 * "Præstø" folds to "pr st" and never matches "Praesto".
 */
// ---------------------------------------------------------------------------
// GeoNames
// ---------------------------------------------------------------------------

const admin1ByKey = new Map();
for (const line of readFileSync(path.join(geoDir, "admin1CodesASCII.txt"), "utf8").split("\n")) {
  if (!line.trim()) continue;
  const [code, name] = line.split("\t");
  const [cc] = code.split(".");
  push(admin1ByKey, fold(name), { cc, code, name });
}

const admin2ByKey = new Map();
for (const line of readFileSync(path.join(geoDir, "admin2Codes.txt"), "utf8").split("\n")) {
  if (!line.trim()) continue;
  const [code, name] = line.split("\t");
  const [cc, a1] = code.split(".");
  push(admin2ByKey, fold(name), { cc, admin1: a1, code, name });
}

const citiesByKey = new Map();
const cityRows = readFileSync(path.join(geoDir, "cities1000.txt"), "utf8").split("\n");
for (const line of cityRows) {
  if (!line.trim()) continue;
  const cols = line.split("\t");
  const [id, name, ascii, alternates, lat, lng, , , cc, , a1, a2, , , pop] = cols;
  const city = {
    id,
    name,
    cc,
    admin1: a1 || null,
    admin2: a2 || null,
    lat: Number(lat),
    lng: Number(lng),
    pop: Number(pop) || 0,
  };
  push(citiesByKey, fold(name), city);
  if (ascii && fold(ascii) !== fold(name)) push(citiesByKey, fold(ascii), city);

  // English exonyms live here: Copenhagen, Florence, Rome, Munich, Vienna.
  // Without them the matcher only knows the local name and misses most of the
  // data. Alternates are ASCII-only and length-capped to keep the index sane.
  if (alternates) {
    const seen = new Set([fold(name), fold(ascii ?? "")]);
    for (const alternate of alternates.split(",")) {
      const candidate = alternate.trim();
      if (candidate.length < 3 || candidate.length > 40) continue;
      if (!/^[\x20-\x7E]+$/.test(candidate)) continue;
      const key = fold(candidate);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      push(citiesByKey, key, city);
    }
  }
}

function push(map, key, value) {
  if (!key) return;
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

// ---------------------------------------------------------------------------
// Countries: ISO 3166-1
// ---------------------------------------------------------------------------

const isoByCode = new Map();
const isoByFold = new Map();
for (const line of readFileSync(path.join(geoDir, "countryInfo.txt"), "utf8").split("\n")) {
  if (!line.trim() || line.startsWith("#")) continue;
  const cols = line.split("\t");
  const code = cols[0];
  const rawName = cols[4];
  if (!code || !rawName) continue;
  // GeoNames writes "The Netherlands" and "The Bahamas"; ISO short names drop
  // the article, and so should the seed.
  const name = rawName.replace(/^The\s+/i, "").trim();
  isoByCode.set(code, { code, name });
  push(isoByFold, fold(name), { code, name });
  push(isoByFold, fold(rawName), { code, name });
}

/**
 * Values in the data that the ISO name does not cover. Everything else resolves
 * through the folded ISO name, so this table only holds the exceptions — which
 * is what keeps it reviewable.
 */
const COUNTRY_ALIASES = {
  uk: "GB",
  "u.k.": "GB",
  "u.k": "GB",
  britain: "GB",
  "great britain": "GB",
  "united kingdom of great britain and northern ireland": "GB",
  usa: "US",
  "u.s.a.": "US",
  "u.s.": "US",
  "united states of america": "US",
  "south korea": "KR",
  "north korea": "KP",
  czechia: "CZ",
  "czech republic": "CZ",
  turkiye: "TR",
  turkey: "TR",
  "hong kong": "HK",
  kosovo: "XK",
  "dr congo": "CD",
  "democratic republic of the congo": "CD",
  "republic of the congo": "CG",
  "ivory coast": "CI",
  "cote divoire": "CI",
  "cape verde": "CV",
  "swaziland": "SZ",
  eswatini: "SZ",
  burma: "MM",
  laos: "LA",
  "lao pdr": "LA",
  "viet nam": "VN",
  "east timor": "TL",
  "holland": "NL",
  "the netherlands": "NL",
  "uae": "AE",
  "united arab emirates": "AE",
  "saudi arabia": "SA",
  "cabo verde": "CV",
  macau: "MO",
  macao: "MO",
  "palestinian territory": "PS",
  palestine: "PS",
  // Typos present in the source data.
  panana: "PA",
  eriteria: "ER",
  "tblisi": "GE",
};

/** UK nations are rows, not countries: they have no ISO 3166-1 code. */
const NATIONS = {
  england: { name: "England", code: "GB-ENG" },
  scotland: { name: "Scotland", code: "GB-SCT" },
  wales: { name: "Wales", code: "GB-WLS" },
  "northern ireland": { name: "Northern Ireland", code: "GB-NIR" },
};

/** Values that are not places at all. */
const NON_PLACES = {
  worldwide: "A scope, not a location. Use the listing `scope` field.",
  remote: "A scope, not a location. One published listing is affected.",
  nationwide: "A scope, not a location.",
  "dutch caribbean": "A grouping. Split into Aruba (AW) and Bonaire, Sint Eustatius and Saba (BQ).",
};

/** Extra English aliases worth storing on the country row for search. */
const COUNTRY_EXTRA_ALIASES = {
  GB: ["UK", "U.K.", "Britain", "Great Britain"],
  US: ["USA", "U.S.", "U.S.A.", "United States of America"],
  TR: ["Turkey"],
  CZ: ["Czech Republic"],
  KR: ["Republic of Korea"],
  SZ: ["Swaziland"],
  MM: ["Burma"],
  LA: ["Lao PDR"],
  NL: ["Holland", "The Netherlands"],
  XK: ["Kosovo"],
  HK: ["Hong Kong SAR"],
  MO: ["Macao"],
  PS: ["Palestinian Territory"],
};

// ---------------------------------------------------------------------------
// Tree
// ---------------------------------------------------------------------------

const tree = new Map();

function insertLocation({ name, type, countryCode, parentPath, iso31662 = null, lat = null, lng = null, aliases = [], source = null }) {
  // Identity is name + parent. Check that before de-duplicating, or every repeat
  // visit to the same country creates a "-2" twin.
  const baseSlug = slugify(name) || "place";
  const basePath = parentPath ? `${parentPath}/${baseSlug}` : baseSlug;
  const existing = tree.get(basePath);
  if (existing) {
    for (const alias of aliases) if (alias && !existing.aliases.includes(alias)) existing.aliases.push(alias);
    return existing;
  }

  const slug = uniqueSlug(parentPath, baseSlug);
  const fullPath = parentPath ? `${parentPath}/${slug}` : slug;
  const row = {
    path: fullPath,
    name,
    slug,
    type,
    parent: parentPath,
    countryCode,
    iso31662,
    aliases: [...new Set(aliases.filter(Boolean))],
    lat: Number.isFinite(lat) ? Number(lat.toFixed(4)) : null,
    lng: Number.isFinite(lng) ? Number(lng.toFixed(4)) : null,
    featured: false,
    source,
  };
  tree.set(fullPath, row);
  return row;
}

function uniqueSlug(parentPath, slug) {
  let candidate = slug;
  let n = 2;
  while (tree.has(parentPath ? `${parentPath}/${candidate}` : candidate)) {
    candidate = `${slug}-${n}`;
    n += 1;
  }
  return candidate;
}

const countryRowCache = new Map();
function countryRow(code) {
  if (countryRowCache.has(code)) return countryRowCache.get(code);
  const iso = isoByCode.get(code);
  if (!iso) return null;
  const row = insertLocation({
    name: iso.name,
    type: "country",
    countryCode: code,
    parentPath: null,
    aliases: COUNTRY_EXTRA_ALIASES[code] ?? [],
    source: "iso3166",
  });
  countryRowCache.set(code, row);
  return row;
}

function nationRow(nationKey) {
  const nation = NATIONS[nationKey];
  if (!nation) return null;
  const gb = countryRow("GB");
  return insertLocation({
    name: nation.name,
    type: "nation",
    countryCode: "GB",
    parentPath: gb.path,
    iso31662: nation.code,
    source: "iso3166-2",
  });
}

/**
 * A province often shares its name with its capital — Chiang Mai, Arequipa,
 * Valencia, Zurich. Inserting the province would collide with the city row, so
 * the intermediate is skipped and the child attaches to the country instead.
 * Flatter than the ideal, but never invalid, and never a duplicate page.
 */
function siblingNamed(parentPath, name) {
  return tree.get(`${parentPath}/${slugify(name)}`) ?? null;
}

/** Insert the admin1 chain between a country and a place, returning the parent path. */
function ensureRegionChain(cc, admin1, admin2, targetName, addAdmin2) {
  const country = countryRow(cc);
  if (!country) return null;
  let parentPath = country.path;

  const a1 = resolveAdmin1(cc, admin1);
  if (a1 && fold(a1.name) !== fold(targetName)) {
    // In GB the admin1 is the nation, so it is reused rather than re-created.
    const nation = cc === "GB" ? NATIONS[fold(a1.name)] : null;
    if (nation) {
      parentPath = nationRow(fold(a1.name)).path;
    } else if (!siblingNamed(parentPath, a1.name)) {
      const region = insertLocation({
        name: a1.name,
        type: "region",
        countryCode: cc,
        parentPath,
        iso31662: `${cc}-${a1.code.split(".")[1]}`,
        source: "geonames-admin1",
      });
      parentPath = region.path;
    }
  }

  if (addAdmin2 && admin2) {
    const a2 = resolveAdmin2(cc, admin1, admin2);
    if (a2 && fold(a2.name) !== fold(targetName) && fold(a2.name) !== fold(a1?.name ?? "")) {
      if (!siblingNamed(parentPath, a2.name)) {
        const node = insertLocation({
          name: a2.name,
          type: "region",
          countryCode: cc,
          parentPath,
          source: "geonames-admin2",
        });
        parentPath = node.path;
      }
    }
  }

  return parentPath;
}

// Reverse lookups for admin codes → names, built once.
const admin1ByCode = new Map();
for (const list of admin1ByKey.values()) for (const row of list) admin1ByCode.set(`${row.cc}.${row.code.split(".")[1]}`, row);
const admin2ByCode = new Map();
for (const list of admin2ByKey.values()) for (const row of list) admin2ByCode.set(row.code, row);

// Replace the two lookups above with O(1) versions.
function resolveAdmin1(cc, code) {
  return code ? admin1ByCode.get(`${cc}.${code}`) ?? null : null;
}
function resolveAdmin2(cc, admin1, code) {
  if (!code) return null;
  return admin2ByCode.get(`${cc}.${admin1 ?? ""}.${code}`) ?? null;
}

// ---------------------------------------------------------------------------
// Resolve
// ---------------------------------------------------------------------------

const mapping = {};
const rows = [];

function resolveCountryValue(entry) {
  const key = entry.key;
  if (NON_PLACES[key]) {
    return { kind: "non-place", note: NON_PLACES[key] };
  }
  if (NATIONS[key]) {
    const node = nationRow(key);
    return {
      kind: "resolved",
      path: node.path,
      name: node.name,
      type: "nation",
      countryCode: "GB",
      confidence: "high",
      note: "ISO 3166-1 has no code; nation under GB",
    };
  }
  const aliasCode = COUNTRY_ALIASES[key];
  const folded = isoByFold.get(key)?.[0];
  const code = aliasCode ?? folded?.code;
  if (!code) return { kind: "unresolved" };
  const node = countryRow(code);
  if (!node) return { kind: "unresolved", note: `ISO code ${code} not in countryInfo` };
  return {
    kind: "resolved",
    path: node.path,
    name: node.name,
    type: "country",
    countryCode: code,
    confidence: "high",
    note: aliasCode ? `alias of ${code}` : null,
  };
}

function contextCountryCodes(entry) {
  return [
    ...new Set(
      entry.countries
        .map((c) => resolveCountryValue({ key: fold(c.name) }))
        .filter((result) => result.kind === "resolved")
        .map((result) => result.countryCode),
    ),
  ];
}

/**
 * Explicit fixes for values that no folding rule reaches. Everything here is a
 * typo, an exonym, or a name the gazetteer spells differently — it is not a
 * place to hide judgement calls, which belong in the review CSV.
 */
const PLACE_ALIASES = {
  "british colombia": "british columbia",
  "worchestershire": "worcestershire",
  conneticut: "connecticut",
  tennesse: "tennessee",
  "winston salam": "winston salem",
  utrect: "utrecht",
  utrechte: "utrecht",
  bethlethem: "bethlehem",
  "san sabastian": "san sebastian",
  mondulkiri: "mondul kiri",
  "koh tao": "ko tao",
  "koh lanta": "ko lanta",
  "koh samui": "ko samui",
  "praesto": "praesto",
  "isle of skye": "skye",
  "cape breton": "cape breton island",
  "manitoulin island": "manitoulin",
  "county armagh": "armagh",
  "co durham": "county durham",
  "co clare": "county clare",
  "county durham": "durham",
  "co. durham": "durham",
  "st julians": "saint julians",
  "st albans": "saint albans",
  "steung areng valley": "steung areng",
  "dol dol": "doldol",
  xela: "quetzaltenango",
  "built lawang": "built lawang",
  "toa payoh": "toa payoh",
  "los valles": "valles",
  "kanto": "kanto",
  "diani": "diani beach",
  "chilha": "chilha",
  "phaplu": "phaplu",
  "kisima": "kisima",
  "paraа": "para",
  "callander": "callander",
  "tam dao": "tam dao",
  "himalayas": "himalayas",
  "sumatra": "sumatra",
  "gozo": "gozo",
  "lanzarote": "lanzarote",
  "menorca": "menorca",
  "mallorca": "mallorca",
  "santorini": "santorini",
  "andros": "andros",
  "eigg": "eigg",
  "shetland": "shetland",
  "orkney": "orkney",
  "lamma": "lamma",
};

/**
 * Lookup keys to try, most literal first. Trailing state codes are the single
 * biggest mechanical win: the source writes "Charlotte NC", "Geelong VIC",
 * "Winnipeg MB".
 */
function candidateKeys(entry) {
  const keys = [entry.key];

  const bare = entry.label
    .replace(/\s*\([A-Za-z]{2,3}\)\s*$/, "")
    .replace(/\s+[A-Z]{2,3}\s*$/, "")
    .trim();
  if (bare && fold(bare) !== entry.key) keys.push(fold(bare));

  if (entry.key.startsWith("co ")) keys.push(`county ${entry.key.slice(3)}`);
  if (entry.key.startsWith("county ")) keys.push(entry.key.slice(7));

  for (const key of [...keys]) {
    const alias = PLACE_ALIASES[key];
    if (alias && alias !== key) keys.push(alias);
  }

  return [...new Set(keys.filter(Boolean))];
}

/**
 * Structural places the gazetteer cannot supply as a city: islands, retired
 * local-government areas, and regions that only exist as groupings. Each entry
 * states its own type and parent, so nothing here is a guess about hierarchy.
 */
const DIRECT_LOCATIONS = {
  // Islands: they behave as regions, not towns.
  lanzarote: { cc: "ES", name: "Lanzarote", admin1Name: "Canarias" },
  mallorca: { cc: "ES", name: "Mallorca", admin1Name: "Illes Balears" },
  menorca: { cc: "ES", name: "Menorca", admin1Name: "Illes Balears" },
  santorini: { cc: "GR", name: "Santorini", admin1Name: "South Aegean" },
  andros: { cc: "GR", name: "Andros", admin1Name: "South Aegean" },
  gozo: { cc: "MT", name: "Gozo" },
  shetland: { cc: "GB", name: "Shetland", nation: "scotland" },
  orkney: { cc: "GB", name: "Orkney", nation: "scotland" },
  "isle of skye": { cc: "GB", name: "Isle of Skye", nation: "scotland" },
  skye: { cc: "GB", name: "Isle of Skye", nation: "scotland" },
  eigg: { cc: "GB", name: "Eigg", nation: "scotland" },
  lamma: { cc: "HK", name: "Lamma Island" },
  "cape breton": { cc: "CA", name: "Cape Breton Island", admin1Name: "Nova Scotia" },
  "manitoulin island": { cc: "CA", name: "Manitoulin Island", admin1Name: "Ontario" },
  sumatra: { cc: "ID", name: "Sumatra" },
  "tierra bomba": { cc: "CO", name: "Tierra Bomba", admin1Name: "Bolívar" },
  himalayas: { cc: "NP", name: "Himalayas", note: "Mountain range used as a locale; placed under Nepal from the listing" },
  kashmir: { cc: "IN", name: "Kashmir", note: "Disputed region; placed under India from the listing" },
  kanto: { cc: "JP", name: "Kantō" },

  // UK and Irish local-government areas the gazetteer lists only as history.
  merseyside: { cc: "GB", name: "Merseyside", nation: "england" },
  "south yorkshire": { cc: "GB", name: "South Yorkshire", nation: "england" },
  "west yorkshire": { cc: "GB", name: "West Yorkshire", nation: "england" },
  "north yorkshire": { cc: "GB", name: "North Yorkshire", nation: "england" },
  "greater manchester": { cc: "GB", name: "Greater Manchester", nation: "england" },
  northamptonshire: { cc: "GB", name: "Northamptonshire", nation: "england" },
  worcestershire: { cc: "GB", name: "Worcestershire", nation: "england" },
  flintshire: { cc: "GB", name: "Flintshire", nation: "wales" },
  lanarkshire: { cc: "GB", name: "Lanarkshire", nation: "scotland" },
  "scottish borders": { cc: "GB", name: "Scottish Borders", nation: "scotland" },
  lothian: { cc: "GB", name: "Lothian", nation: "scotland" },
  perthshire: { cc: "GB", name: "Perthshire", nation: "scotland" },
  "perth and kinross": { cc: "GB", name: "Perth and Kinross", nation: "scotland" },
  "western ross": { cc: "GB", name: "Wester Ross", nation: "scotland" },
  "county armagh": { cc: "GB", name: "County Armagh", nation: "northern ireland" },
  "co armagh": { cc: "GB", name: "County Armagh", nation: "northern ireland" },
  "co durham": { cc: "GB", name: "County Durham", nation: "england" },
  "county durham": { cc: "GB", name: "County Durham", nation: "england" },
  "co clare": { cc: "IE", name: "County Clare" },
  "county clare": { cc: "IE", name: "County Clare" },
  donegal: { cc: "IE", name: "County Donegal" },

  // Named places the gazetteer omits, with the parent the listing implies.
  findhorn: { cc: "GB", name: "Findhorn", nation: "scotland", region: "Moray", type: "city" },
  gairloch: { cc: "GB", name: "Gairloch", nation: "scotland", region: "Wester Ross", type: "city" },
  aberfoyle: { cc: "GB", name: "Aberfoyle", nation: "scotland", region: "Stirling", type: "city" },
  ullapool: { cc: "GB", name: "Ullapool", nation: "scotland", region: "Wester Ross", type: "city" },
  callander: { cc: "GB", name: "Callander", nation: "scotland", region: "Stirling", type: "city" },
  "ross on wye": { cc: "GB", name: "Ross-on-Wye", nation: "england", type: "city" },
  "little irchester": { cc: "GB", name: "Little Irchester", nation: "england", region: "Northamptonshire", type: "city" },
  "cat tien": { cc: "VN", name: "Cát Tiên", type: "city" },
  kisima: { cc: "KE", name: "Kisima", admin1Name: "Samburu County", type: "city" },
  stonetown: { cc: "TZ", name: "Stone Town", admin1Name: "Zanzibar Urban/West", type: "city" },
  gili: { cc: "ID", name: "Gili Islands", admin1Name: "West Nusa Tenggara" },
  "south moravia": { cc: "CZ", name: "South Moravia" },
  bagmati: { cc: "NP", name: "Bagmati" },
  "hauts de france": { cc: "FR", name: "Hauts-de-France" },
  "marrakesh safi": { cc: "MA", name: "Marrakesh-Safi" },
  "san sabastian": { cc: "ES", name: "San Sebastián", admin1Name: "Basque Country", type: "city" },
};

function insertDirect(entry, spec) {
  const country = countryRow(spec.cc);
  if (!country) return null;
  let parentPath = country.path;

  if (spec.nation) {
    parentPath = nationRow(spec.nation).path;
  } else if (spec.admin1Name) {
    const admin1 = (admin1ByKey.get(fold(spec.admin1Name)) ?? []).find((row) => row.cc === spec.cc);
    if (admin1) {
      parentPath = insertLocation({
        name: admin1.name,
        type: "region",
        countryCode: spec.cc,
        parentPath,
        iso31662: `${spec.cc}-${admin1.code.split(".")[1]}`,
        source: "geonames-admin1",
      }).path;
    }
  }

  if (spec.region) {
    parentPath = insertLocation({
      name: spec.region,
      type: "region",
      countryCode: spec.cc,
      parentPath,
      source: "curated",
    }).path;
  }

  const node = insertLocation({
    name: spec.name ?? entry.label,
    type: spec.type ?? "region",
    countryCode: spec.cc,
    parentPath,
    source: "curated",
  });
  return {
    kind: "resolved",
    path: node.path,
    name: node.name,
    type: node.type,
    confidence: "high",
    note: spec.note ?? "curated: not available in the gazetteer as a place",
  };
}

function resolvePlaceValue(entry) {
  const key = entry.key;
  if (NON_PLACES[key]) return { kind: "non-place", note: NON_PLACES[key] };

  // A country name used in a place field ("Aruba" as a locale) belongs on the
  // country row. Do this before the gazetteer, which would otherwise hunt for a
  // town called Aruba and find nothing useful.
  const asCountry = resolveCountryValue(entry);
  if (asCountry.kind === "resolved") {
    return { ...asCountry, type: asCountry.type, note: "used as a place, but is a country" };
  }

  const contextCodes = contextCountryCodes(entry);

  // Curated structural places come before the gazetteer: an island is not a
  // city, and no lookup will say so.
  for (const candidate of candidateKeys(entry)) {
    const direct = DIRECT_LOCATIONS[candidate];
    if (direct) return insertDirect(entry, direct);
  }


  // Try each candidate key in order and take the first with any match in the
  // listing's country. Without the loop, "Charlotte NC" and "Præstø" both fail
  // despite the place being in the gazetteer under a different spelling.
  let matched = { cities: [], admin1s: [], admin2s: [] };
  let matchedKey = key;
  for (const candidate of candidateKeys(entry)) {
    const inContext = (list) => (contextCodes.length ? list.filter((c) => contextCodes.includes(c.cc)) : list);
    const cities = inContext(citiesByKey.get(candidate) ?? []);
    const admin1s = inContext(admin1ByKey.get(candidate) ?? []);
    const admin2s = inContext(admin2ByKey.get(candidate) ?? []);
    if (cities.length || admin1s.length || admin2s.length) {
      matched = { cities, admin1s, admin2s };
      matchedKey = candidate;
      break;
    }
  }

  const cities = matched.cities;
  const admin1s = matched.admin1s;
  const admin2s = matched.admin2s;

  // Prefer a city when there is a substantial one; otherwise a region. A big
  // city named "Chiang Mai" beats Chiang Mai province, while "California" has
  // no large city of that name and resolves as a state.
  const bestCity = cities.slice().sort((a, b) => b.pop - a.pop)[0] ?? null;
  const bestAdmin1 = admin1s[0] ?? null;
  const bestAdmin2 = admin2s[0] ?? null;

  const preferCity = bestCity && (!bestAdmin1 || bestCity.pop >= 100_000);

  if (preferCity) {
    const country = countryRow(bestCity.cc);
    if (!country) return { kind: "unresolved" };
    const parentPath = ensureRegionChain(bestCity.cc, bestCity.admin1, bestCity.admin2, bestCity.name, bestCity.cc === "GB");
    const node = insertLocation({
      name: bestCity.name,
      type: country.code === "SG" || country.code === "HK" ? "city" : "city",
      countryCode: bestCity.cc,
      parentPath,
      lat: bestCity.lat,
      lng: bestCity.lng,
      source: "geonames-city",
    });
    return withConfidence({ kind: "resolved", path: node.path, name: node.name, type: "city" }, entry, contextCodes, bestCity.cc);
  }

  if (bestAdmin1) {
    const country = countryRow(bestAdmin1.cc);
    if (!country) return { kind: "unresolved" };
    const cc = bestAdmin1.cc;
    // A nation in GB is the admin1; insert it as a nation, not a plain region.
    const nationKey = cc === "GB" ? fold(bestAdmin1.name) : null;
    const parent = nationKey && NATIONS[nationKey] ? nationRow(nationKey) : country;
    const node = insertLocation({
      name: parent.name === bestAdmin1.name ? parent.name : bestAdmin1.name,
      type: nationKey && NATIONS[nationKey] ? "nation" : "region",
      countryCode: cc,
      parentPath: nationKey && NATIONS[nationKey] ? parent.parent : parent.path,
      iso31662: `${cc}-${bestAdmin1.code.split(".")[1]}`,
      source: "geonames-admin1",
    });
    return withConfidence({ kind: "resolved", path: node.path, name: node.name, type: node.type }, entry, contextCodes, cc);
  }

  if (bestAdmin2) {
    const cc = bestAdmin2.cc;
    const country = countryRow(cc);
    if (!country) return { kind: "unresolved" };
    const parentPath = ensureRegionChain(cc, bestAdmin2.admin1, null, bestAdmin2.name, false);
    const node = insertLocation({
      name: bestAdmin2.name,
      type: "region",
      countryCode: cc,
      parentPath,
      source: "geonames-admin2",
    });
    return withConfidence({ kind: "resolved", path: node.path, name: node.name, type: "region" }, entry, contextCodes, cc);
  }

  // Last resort: the listing names one country, so place the name there as a
  // low-confidence city rather than dropping the listing silently. Flagged as
  // inferred, never presented as a gazetteer match.
  if (contextCodes.length === 1) {
    const country = countryRow(contextCodes[0]);
    if (country) {
      const node = insertLocation({
        name: entry.label,
        type: "city",
        countryCode: contextCodes[0],
        parentPath: country.path,
        source: "inferred",
      });
      return {
        kind: "resolved",
        path: node.path,
        name: node.name,
        type: node.type,
        confidence: "low",
        inferred: true,
        note: `not in the gazetteer; placed under ${country.name} from the listing's country`,
      };
    }
  }

  const suggestion = suggest(key, contextCodes);
  return { kind: "unresolved", suggestion };
}

function withConfidence(result, entry, contextCodes, cc) {
  if (contextCodes.length > 1) {
    // Several countries are named across the listings. That is only a question
    // if the resolved country is not clearly dominant — London is named under
    // the UK and Canada, but 73 of 75 mentions are UK and nobody needs to
    // adjudicate that.
    const totals = new Map();
    const evidence = entry.allCountries?.length ? entry.allCountries : entry.countries;
    for (const country of evidence) {
      const resolved = resolveCountryValue({ key: fold(country.name) });
      if (resolved.kind === "resolved") {
        totals.set(resolved.countryCode, (totals.get(resolved.countryCode) ?? 0) + country.n);
      }
    }
    const total = [...totals.values()].reduce((sum, n) => sum + n, 0);
    const own = totals.get(cc) ?? 0;
    const share = total ? own / total : 1;
    const others = [...totals.entries()].filter(([code]) => code !== cc);

    if (share >= 0.8) {
      return {
        ...result,
        confidence: "high",
        note: others.length
          ? `mostly ${cc} (${own}/${total}); also named under ${others.map(([code, n]) => `${code} (${n})`).join(", ")}`
          : null,
      };
    }
    return {
      ...result,
      confidence: "medium",
      note: `contested: ${[...totals.entries()].map(([code, n]) => `${code} ${n}`).join(", ")}`,
    };
  }

  if (contextCodes.length === 1 && !contextCodes.includes(cc)) {
    return { ...result, confidence: "low", note: `resolved to ${cc} but the listing says ${contextCodes[0]}` };
  }
  return { ...result, confidence: "high", note: null };
}

/** Nearest gazetteer name within edit distance 2, for typo suggestions only. */
function suggest(key, contextCodes) {
  const limit = 2;
  let best = null;
  const candidates = [...citiesByKey.keys(), ...admin1ByKey.keys(), ...admin2ByKey.keys()];
  for (const candidate of candidates) {
    if (Math.abs(candidate.length - key.length) > limit) continue;
    if (candidate[0] !== key[0]) continue;
    const distance = levenshtein(key, candidate, limit);
    if (distance <= limit && (!best || distance < best.distance)) {
      best = { name: candidate, distance };
      if (distance === 0) break;
    }
  }
  return best?.name ?? null;
}

function levenshtein(a, b, cap) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      rowMin = Math.min(rowMin, current[j]);
    }
    if (rowMin > cap) return cap + 1;
    previous = current;
  }
  return previous[b.length];
}

for (const entry of inventory) {
  const result = entry.role === "country" ? resolveCountryValue(entry) : resolvePlaceValue(entry);
  mapping[entry.id] = result;

  // Keep every spelling the source used as an alias, so search and redirects
  // still work when the gazetteer prefers a different one ("Marrakech" vs
  // "Marrakesh", "Türkiye" vs "Turkey").
  if (result.kind === "resolved") {
    const node = tree.get(result.path);
    if (node) {
      for (const variant of entry.variants) {
        if (fold(variant.name) !== fold(node.name) && !node.aliases.includes(variant.name)) {
          node.aliases.push(variant.name);
        }
      }
    }
  }

  rows.push({
    role: entry.role,
    value: entry.label,
    variants: entry.variants.map((v) => v.name).join(" | "),
    listings: entry.count,
    fields: entry.fields.join(" "),
    context: entry.countries.map((c) => c.name).join(", "),
    name: result.name ?? "",
    type: result.type ?? (result.kind === "non-place" ? "non-place" : ""),
    countryCode: result.path ? tree.get(result.path)?.countryCode ?? "" : "",
    path: result.path ?? "",
    confidence: result.confidence ?? (result.kind === "unresolved" ? "none" : ""),
    action:
      result.kind === "resolved"
        ? result.inferred
          ? "inferred"
          : result.confidence === "low" || result.confidence === "medium"
            ? "review"
            : "auto"
        : result.kind === "non-place"
          ? "exclude"
          : "manual",
    note: [result.note, result.suggestion ? `did you mean "${result.suggestion}"?` : null].filter(Boolean).join("; "),
  });
}

// ---------------------------------------------------------------------------
// Outputs
// ---------------------------------------------------------------------------

const locations = [...tree.values()].sort((a, b) => a.path.localeCompare(b.path));
const byType = locations.reduce((acc, row) => ({ ...acc, [row.type]: (acc[row.type] ?? 0) + 1 }), {});

const seed = {
  generatedAt: new Date().toISOString(),
  rule: "ISO 3166-1 alpha-2 defines country. No code means not a country.",
  counts: { total: locations.length, ...byType },
  locations,
};
writeFileSync(path.join(seedDir, "locations.seed.json"), JSON.stringify(seed, null, 2) + "\n");

writeFileSync(
  path.join(seedDir, "locations.mapping.json"),
  JSON.stringify({ generatedAt: seed.generatedAt, mapping }, null, 2) + "\n",
);

const header = ["role", "value", "variants", "listings", "fields", "context", "name", "type", "countryCode", "path", "confidence", "action", "note"];
const csv = [
  header.join(","),
  ...rows
    .sort((a, b) => b.listings - a.listings)
    .map((row) => header.map((key) => csvCell(row[key])).join(",")),
].join("\n") + "\n";
writeFileSync(path.join(docsDir, "location-mapping.csv"), csv);

writeFileSync(path.join(docsDir, "location-problems.md"), buildProblems(rows, locations));

// ---------------------------------------------------------------------------
// Console summary
// ---------------------------------------------------------------------------

const actions = rows.reduce((acc, row) => ({ ...acc, [row.action]: (acc[row.action] ?? 0) + 1 }), {});
console.log(`locations: ${locations.length}`, byType);
console.log(`mapped values: ${rows.length}`, actions);
console.log(`\nneeds review:`);
for (const row of rows.filter((r) => r.action === "manual" || r.action === "review").slice(0, 60)) {
  console.log(`  ${row.action.padEnd(7)} ${row.role.padEnd(7)} ${row.value.padEnd(26)} → ${(row.path || row.note || "").slice(0, 70)}`);
}
console.log(`\nwrote data/locations.seed.json, data/locations.mapping.json, docs/migration/location-mapping.csv`);

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function buildProblems(rows, locations) {
  const lines = [];
  lines.push("# Location gazetteer — review notes", "");
  lines.push("Generated " + new Date().toISOString().slice(0, 10) + " from the Stage 1 Notion cache and GeoNames.");
  lines.push("");
  lines.push("**The rule:** ISO 3166-1 alpha-2 defines a country. If a place has a code it is a `country`;");
  lines.push("if it does not it is a `nation`, `region` or `city`. England, Scotland, Wales and Northern");
  lines.push("Ireland have no code, so they are nations under GB. Kosovo (`XK`) is the documented exception.");
  lines.push("");
  lines.push("**How to review:** read the first section only. Everything below it is a skim.");
  lines.push("The full row-per-value list is `location-mapping.csv`, sorted by how many listings use each value.");
  lines.push("");

  const manual = rows.filter((r) => r.action === "manual" || r.action === "review");
  lines.push(`## Needs a decision (${manual.length})`, "");
  if (!manual.length) lines.push("None.");
  for (const row of manual.sort((a, b) => b.listings - a.listings)) {
    const why = row.note || "no gazetteer match";
    lines.push(`- **${row.value}** (${row.role}, ${row.listings} listing${row.listings === 1 ? "" : "s"}${row.context ? `, context: ${row.context}` : ""}) — ${why}`);
    if (row.path) lines.push(`  - currently: \`${row.path}\``);
  }
  lines.push("");

  const inferred = rows.filter((r) => r.action === "inferred");
  lines.push(`## Inferred — skim these (${inferred.length})`, "");
  lines.push("Not found in the gazetteer, but the listing names one country, so the place was created");
  lines.push("under that country rather than dropped. Usually right; worth a glance for a wrong country.");
  lines.push("");
  for (const row of inferred.sort((a, b) => b.listings - a.listings)) {
    lines.push(`- ${row.value} → \`${row.path}\` (${row.listings})`);
  }
  lines.push("");

  const excluded = rows.filter((r) => r.action === "exclude");
  lines.push(`## Not places (${excluded.length})`, "");
  for (const row of excluded) lines.push(`- **${row.value}** — ${row.note}`);
  lines.push("");

  lines.push("## Tree shape", "");
  lines.push("| Type | Count |");
  lines.push("|---|---|");
  for (const type of ["country", "nation", "region", "city"]) {
    lines.push(`| ${type} | ${locations.filter((l) => l.type === type).length} |`);
  }
  lines.push(`| **total** | **${locations.length}** |`);
  lines.push("");
  lines.push("Deepest paths:");
  const deepest = locations
    .map((l) => ({ l, depth: l.path.split("/").length }))
    .sort((a, b) => b.depth - a.depth || a.l.path.localeCompare(b.l.path))
    .slice(0, 15);
  for (const { l, depth } of deepest) lines.push(`- ${depth} · \`${l.path}\``);
  lines.push("");

  return lines.join("\n");
}
