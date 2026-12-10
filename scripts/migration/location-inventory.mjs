#!/usr/bin/env node
/**
 * Stage 2, step 1 — inventory every distinct place value, split by role.
 *
 * Two inventories, because they are different problems:
 *
 *   countryValues  values used in a country field. Resolved by alias table to
 *                  ISO 3166-1. "Georgia" here means the country.
 *   placeValues    values used in a region/city/locale field. Resolved by
 *                  gazetteer. "Georgia" here means the US state.
 *
 * Country context for a place value is taken only from rows that name a single
 * country. A trip covering eight countries says nothing useful about which
 * country its cities are in, and including it was what made the first pass noisy.
 *
 * Read-only. Writes .cache/locations/inventory.json.
 *
 * Usage: node scripts/migration/location-inventory.mjs
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fold } from "./lib/fold.mjs";

const root = process.cwd();
const rawDir = path.join(root, ".cache", "notion", "raw");
const outDir = path.join(root, ".cache", "locations");
mkdirSync(outDir, { recursive: true });

const read = (name) => JSON.parse(readFileSync(path.join(rawDir, `${name}.json`), "utf8"));

const SOURCES = [
  { key: "projects", country: "pCountry", region: "pRegion", city: "pCity", locale: "pLocale", title: "pTitle" },
  { key: "stays", country: "sCountry", region: null, city: null, locale: "sLocale", title: "sTitle" },
  { key: "trips", country: "tCountries", region: null, city: "pCity", locale: "pLocale", title: "tTitle" },
];

const plain = (rich) => (rich ?? []).map((part) => part.plain_text ?? "").join("").trim();

function readTitle(properties) {
  for (const prop of Object.values(properties ?? {})) {
    if (prop?.type === "title") return plain(prop.title);
  }
  return "";
}

function values(prop) {
  if (!prop) return [];
  if (prop.type === "multi_select") return prop.multi_select.map((o) => o.name.trim()).filter(Boolean);
  if (prop.type === "select") return prop.select ? [prop.select.name.trim()] : [];
  return [];
}


const entries = new Map();

function record(role, value, field, source, countryList, title) {
  const key = fold(value);
  if (!key) return;
  const id = `${role}:${key}`;
  let entry = entries.get(id);
  if (!entry) {
    entry = {
      id,
      role,
      key,
      variants: new Map(),
      fields: new Set(),
      sources: new Set(),
      countries: new Map(),
      allCountries: new Map(),
      examples: [],
      count: 0,
      singleCountryRows: 0,
    };
    entries.set(id, entry);
  }
  entry.variants.set(value, (entry.variants.get(value) ?? 0) + 1);
  entry.fields.add(field);
  entry.sources.add(source);
  entry.count += 1;

  // Every country named on the row is evidence for the dominance test; only
  // single-country rows are strong enough to be context for resolution.
  for (const country of countryList ?? []) {
    entry.allCountries.set(country, (entry.allCountries.get(country) ?? 0) + 1);
  }
  if ((countryList ?? []).length === 1) {
    entry.countries.set(countryList[0], (entry.countries.get(countryList[0]) ?? 0) + 1);
    entry.singleCountryRows += 1;
  }
  if (entry.examples.length < 3 && title) entry.examples.push(title);
}

let rowCount = 0;

for (const source of SOURCES) {
  const rows = read(source.key);
  rowCount += rows.length;
  for (const row of rows) {
    const props = row.properties;
    const title = readTitle(props);
    const countries = values(props[source.country]);

    for (const value of countries) {
      record("country", value, source.country, source.key, null, title);
    }
    for (const [field, list] of [
      [source.region, values(props[source.region])],
      [source.city, values(props[source.city])],
      [source.locale, values(props[source.locale])],
    ]) {
      if (!field) continue;
      for (const value of list) record("place", value, field, source.key, countries, title);
    }
  }
}

const inventory = [...entries.values()]
  .map((entry) => ({
    id: entry.id,
    role: entry.role,
    key: entry.key,
    label: [...entry.variants.entries()].sort((a, b) => b[1] - a[1])[0][0],
    variants: [...entry.variants.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })),
    fields: [...entry.fields].sort(),
    sources: [...entry.sources].sort(),
    countries: [...entry.countries.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })),
    allCountries: [...entry.allCountries.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })),
    count: entry.count,
    singleCountryRows: entry.singleCountryRows,
    examples: entry.examples,
  }))
  .sort((a, b) => b.count - a.count);

writeFileSync(path.join(outDir, "inventory.json"), JSON.stringify(inventory, null, 2) + "\n");

// ---- summary --------------------------------------------------------------

const countryValues = inventory.filter((e) => e.role === "country");
const placeValues = inventory.filter((e) => e.role === "place");

console.log(`rows scanned: ${rowCount}`);
console.log(`country values: ${countryValues.length}`);
console.log(`place values:   ${placeValues.length}`);
console.log(`both roles:     ${inventory.filter((e) => e.role === "place" && countryValues.some((c) => c.key === e.key)).length}`);

console.log(`\ncountry values, by frequency:`);
for (const entry of countryValues) {
  console.log(`  ${String(entry.count).padStart(4)} ${entry.label}`);
}

const ambiguous = placeValues.filter((e) => e.countries.length > 1);
console.log(`\nplace values seen under more than one country (single-country rows only): ${ambiguous.length}`);
for (const entry of ambiguous.slice(0, 30)) {
  console.log(`  ${entry.label.padEnd(22)} ${entry.countries.map((c) => `${c.name}(${c.n})`).join(", ")}`);
}

const noContext = placeValues.filter((e) => e.countries.length === 0);
console.log(`\nplace values with no country context: ${noContext.length}`);
for (const entry of noContext.slice(0, 25)) console.log(`  ${entry.label} · ${entry.fields.join("/")}`);

console.log(`\nwrote ${path.join(outDir, "inventory.json")}`);
