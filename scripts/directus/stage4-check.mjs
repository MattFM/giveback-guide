#!/usr/bin/env node
/**
 * Stage 4 check — query Directus as the build token and the MCP user, not as
 * the admin. Permission mistakes are invisible from the admin token, which is
 * exactly how the blog lost its tags and authors once.
 *
 * Also creates and removes a two-level test location, to prove the hierarchy
 * works and that a child inherits its parent.
 *
 * Usage: node --env-file=.env scripts/directus/stage4-check.mjs
 */

const base = (process.env.DIRECTUS_URL || "").replace(/\/+$/, "");
const admin = process.env.DIRECTUS_TOKEN || "";
const mcp = process.env.DIRECTUS_MCP_TOKEN || "";

async function call(token, path, options = {}) {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, json };
}

const failures = [];
const pass = (message) => console.log(`  ok   ${message}`);
const fail = (message) => {
  failures.push(message);
  console.log(`  FAIL ${message}`);
};

// The build token lives on the build user, not in .env. Read it through the
// admin API so the checks run as the identity the deploy actually uses. It is
// never printed.
const buildUser = await call(admin, "/users?limit=1&filter[email][_eq]=build@giveback.guide&fields=token,email");
const build = buildUser.json?.data?.[0]?.token;
if (!build) {
  console.error("Could not resolve the build user's token; aborting.");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Build token
// ---------------------------------------------------------------------------

console.log("build token");
for (const path of [
  "/items/locations?limit=1",
  "/items/stay_types?limit=1",
  "/items/projects_locations?limit=1",
  "/items/stays_locations?limit=1",
  "/items/stays_types?limit=1",
  "/items/blog_posts_locations?limit=1",
]) {
  const result = await call(build, path);
  if (result.status === 200) pass(`read ${path.split("?")[0]}`);
  else fail(`read ${path.split("?")[0]} -> ${result.status}`);
}

for (const collection of ["projects", "stays"]) {
  const result = await call(build, `/items/${collection}?limit=1&fields=*`);
  if (result.status !== 200) {
    fail(`${collection}: read with fields=* -> ${result.status}`);
    continue;
  }
  const row = result.json?.data?.[0];
  if (!row) {
    pass(`${collection}: reached, no rows yet`);
    continue;
  }
  const leaked = ["internal_notes", "ai_notes", "outreach", "last_contacted"].filter((field) => field in row);
  if (leaked.length) fail(`${collection}: editorial fields visible to the build token: ${leaked.join(", ")}`);
  else pass(`${collection}: editorial fields hidden (${Object.keys(row).length} fields returned)`);
}

// The blog must still resolve its relations. A missing junction read strips them
// silently rather than erroring.
{
  const result = await call(
    build,
    "/items/blog_posts?limit=3&filter[status][_eq]=published&fields=title,slug,tags.blog_tags_id.name,authors.authors_id.name",
  );
  if (result.status !== 200) {
    fail(`blog_posts deep query -> ${result.status}`);
  } else {
    const rows = result.json?.data ?? [];
    const withTags = rows.filter((row) => (row.tags ?? []).some((tag) => tag.blog_tags_id?.name)).length;
    const withAuthors = rows.filter((row) => (row.authors ?? []).some((author) => author.authors_id?.name)).length;
    if (rows.length === 0) fail("blog_posts: no published rows returned");
    else if (withTags === 0) fail("blog_posts: tags did not resolve — junction read is missing");
    else pass(`blog_posts: ${rows.length} rows, ${withTags} with tags, ${withAuthors} with authors`);
  }
}

// ---------------------------------------------------------------------------
// MCP user
// ---------------------------------------------------------------------------

console.log("MCP user");
for (const path of ["/items/locations?limit=1", "/items/stay_types?limit=1", "/items/projects_locations?limit=1"]) {
  const result = await call(mcp, path);
  if (result.status === 200) pass(`read ${path.split("?")[0]}`);
  else fail(`read ${path.split("?")[0]} -> ${result.status}`);
}

{
  const result = await call(mcp, "/items/projects?limit=1&fields=*");
  const row = result.json?.data?.[0];
  if (result.status !== 200) fail(`MCP projects read -> ${result.status}`);
  else if (row) {
    const leaked = ["internal_notes", "ai_notes", "outreach", "last_contacted"].filter((field) => field in row);
    if (leaked.length) fail(`MCP: editorial fields visible: ${leaked.join(", ")}`);
    else pass("MCP projects: editorial fields hidden");
  } else pass("MCP projects: reached, no rows yet");
}

// MCP must still be able to read the collections it edits.
for (const collection of ["blog_posts", "impact_areas", "project_types"]) {
  const result = await call(mcp, `/items/${collection}?limit=1`);
  if (result.status === 200) pass(`MCP read ${collection}`);
  else fail(`MCP read ${collection} -> ${result.status}`);
}

// ---------------------------------------------------------------------------
// Hierarchy round trip: create a two-level location, then remove it
// ---------------------------------------------------------------------------

console.log("hierarchy");
const country = await call(admin, "/items/locations", {
  method: "POST",
  body: { name: "Testland", slug: "testland", type: "country", country_code: "ZZ", status: "draft" },
});
const countryId = country.json?.data?.id;
if (!countryId) {
  fail(`create country -> ${country.status} ${JSON.stringify(country.json).slice(0, 120)}`);
} else {
  pass(`created country (id ${countryId})`);

  const child = await call(admin, "/items/locations", {
    method: "POST",
    body: {
      name: "Testville",
      slug: "testville",
      type: "city",
      country_code: "ZZ",
      parent: countryId,
      status: "draft",
    },
  });
  const childId = child.json?.data?.id;
  if (!childId) {
    fail(`create child -> ${child.status}`);
  } else {
    pass(`created child (id ${childId})`);

    const read = await call(admin, `/items/locations/${countryId}?fields=name,children.name,children.slug`);
    const children = read.json?.data?.children ?? [];
    if (children.some((row) => row.slug === "testville")) pass("child resolves through the parent relation");
    else fail("child did not resolve through the parent relation");

    await call(admin, `/items/locations/${childId}`, { method: "DELETE" });
  }
  await call(admin, `/items/locations/${countryId}`, { method: "DELETE" });
  const after = await call(admin, "/items/locations?limit=1&filter[slug][_eq]=testland");
  if ((after.json?.data ?? []).length === 0) pass("test locations removed");
  else fail("test locations were not removed");
}

// ---------------------------------------------------------------------------

if (failures.length) {
  console.log(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log("\nAll checks passed.");
