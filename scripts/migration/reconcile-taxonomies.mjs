#!/usr/bin/env node
/**
 * Stage 5 repair — reconcile the three taxonomies against the canonical data.
 *
 * Two things make a naive upsert wrong here:
 *
 *   impact_areas  the pilot rows carry design codes (E01, S01, C01) that
 *                 src/utils/impactAreas.ts uses for gradients and icons. Those
 *                 must keep their code, so Notion's slug gets its own field.
 *   project_types one row differs by a plural ("community-clean-up" vs
 *                 "community-clean-ups"), and the slug is unique, so writing the
 *                 canonical slug collides with the duplicate until it is gone.
 *
 * So: match on the folded name (oldest row wins), delete unreferenced leftovers
 * to free their slugs, then write the canonical values. Idempotent.
 *
 * Usage: node --env-file=.env scripts/migration/reconcile-taxonomies.mjs
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { api, fieldExists } from "../directus/client.mjs";
import { fold } from "./lib/fold.mjs";

const root = process.cwd();
const read = (name) => JSON.parse(readFileSync(path.join(root, ".cache", "canonical", `${name}.json`), "utf8"));

const canonical = {
  impact_areas: read("impact_areas"),
  project_types: read("project_types"),
  stay_types: read("stay_types"),
};

/** The design keys. Losing these breaks the site's gradient and icon lookup. */
const DEFAULT_DATA = {
  "animal-welfare": "E01",
  "wildlife-rehabilitation": "E02",
  "sustainable-food-systems": "E03",
  "waste-and-litter-reduction": "E04",
  "marine-protection": "E05",
  "river-health": "E06",
  reforestation: "E07",
  "habitat-restoration": "E08",
  "womens-empowerment": "S01",
  "lgbtq-inclusion": "S02",
  "disability-inclusion-and-empowerment": "S03",
  "refugee-and-migrant-inclusion": "S04",
  "minority-heritage-and-empowerment": "S05",
  "youth-development": "C01",
  "education-and-skills-training": "C02",
  "community-development": "C03",
  "poverty-alleviation": "C04",
  "homelessness-support": "C05",
  "cultural-heritage-preservation": "C06",
};

const SPEC = {
  impact_areas: {
    fields: ["id", "name", "slug", "code", "description"],
    hasDescription: true,
    junctions: [
      { collection: "projects_impact_areas", field: "impact_areas_id" },
      { collection: "stays_impact_areas", field: "impact_areas_id" },
    ],
  },
  project_types: {
    fields: ["id", "name", "slug"],
    hasDescription: false,
    junctions: [{ collection: "projects_types", field: "project_types_id" }],
  },
  stay_types: {
    fields: ["id", "name", "slug", "description"],
    hasDescription: true,
    junctions: [{ collection: "stays_types", field: "stay_types_id" }],
  },
};

if (!(await fieldExists("impact_areas", "slug"))) {
  await api("/fields/impact_areas", {
    method: "POST",
    body: {
      field: "slug",
      type: "string",
      meta: {
        interface: "input",
        width: "half",
        note: "Stable key from the source content. `code` is the design key used by the site.",
      },
      schema: {},
    },
  });
  console.log("added impact_areas.slug");
}

for (const [collection, spec] of Object.entries(SPEC)) {
  console.log(`\n${collection}`);

  const existing = (await api(`/items/${collection}?limit=-1&fields=${spec.fields.join(",")}`)).data ?? [];
  const oldestFirst = [...existing].sort((a, b) => a.id - b.id);

  const byName = new Map();
  const byKey = new Map();
  for (const row of oldestFirst) {
    const name = fold(row.name);
    if (!byName.has(name)) byName.set(name, row);
    if (row.slug && !byKey.has(row.slug)) byKey.set(row.slug, row);
  }

  const kept = new Set();
  const matches = new Map();
  for (const row of canonical[collection]) {
    const match = byName.get(fold(row.name)) ?? byKey.get(row.slug) ?? null;
    matches.set(row.slug, match);
    if (match) kept.add(match.id);
  }

  // Reference counts, so an extra row that is in use is never deleted.
  const refs = new Map();
  for (const junction of spec.junctions) {
    const rows = (await api(`/items/${junction.collection}?limit=-1&fields=id,${junction.field}`)).data ?? [];
    for (const row of rows) {
      const id = row[junction.field];
      refs.set(id, (refs.get(id) ?? 0) + 1);
    }
  }

  // Remove leftovers first: it frees the unique slug for the real row.
  for (const row of existing) {
    if (kept.has(row.id)) continue;
    const count = refs.get(row.id) ?? 0;
    if (count > 0) {
      console.log(`  kept ${row.id} ${row.name} — referenced ${count}×, merge by hand`);
      kept.add(row.id);
      continue;
    }
    await api(`/items/${collection}/${row.id}`, { method: "DELETE" });
    console.log(`  removed duplicate ${row.id} ${row.name}`);
  }

  for (const row of canonical[collection]) {
    const match = matches.get(row.slug);
    const body = {
      name: row.name,
      slug: row.slug,
      ...(spec.hasDescription ? { description: row.description } : {}),
      ...(collection === "impact_areas" ? { code: DEFAULT_DATA[row.slug] ?? row.slug } : {}),
    };
    if (match) {
      await api(`/items/${collection}/${match.id}`, { method: "PATCH", body });
    } else {
      const created = await api(`/items/${collection}`, { method: "POST", body });
      console.log(`  created ${row.slug} (id ${created.data.id})`);
    }
  }

  const final = (await api(`/items/${collection}?limit=-1&fields=id`)).data ?? [];
  const state = final.length === canonical[collection].length ? "ok" : `MISMATCH (canonical ${canonical[collection].length})`;
  console.log(`  rows: ${final.length} — ${state}`);
}
