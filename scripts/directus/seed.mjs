/**
 * Seeds the pilot content: impact areas, tags, authors, listings, five blog
 * posts, and their relations.
 *
 * Idempotent: items are matched on slug (or code) and updated in place, and
 * junction rows are only created when missing.
 */

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  createMarkdownProcessor,
  parseFrontmatter,
} from "@astrojs/markdown-remark";
import { api } from "./client.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const blogDir = path.join(root, "src/content/blog");
const log = (message) => console.log(message);

const IMPACT_AREAS = [
  ["Animal Welfare", "E01", "Improves the wellbeing, care, or adoption of animals"],
  ["Wildlife Rehabilitation", "E02", "Rescues, treats, and releases wild animals where possible"],
  ["Sustainable Food Systems", "E03", "Champions fully vegan offerings and plant-based choices that reduce environmental impact"],
  ["Waste and Litter Reduction", "E04", "Reduces waste and improves local cleanliness"],
  ["Marine Protection", "E05", "Protects beaches and coastal ecosystems"],
  ["River Health", "E06", "Restores and protects rivers and freshwater habitats"],
  ["Reforestation", "E07", "Plants trees and restores forest cover"],
  ["Habitat Restoration", "E08", "Repairs damaged ecosystems and biodiversity"],
  ["Women's Empowerment", "S01", "Increases opportunities, income, skills, and leadership for women"],
  ["LGBTQ+ Inclusion", "S02", "Fights inequality, raises awareness, and creates safe, welcoming spaces"],
  ["Disability Inclusion and Empowerment", "S03", "Accessible spaces, jobs, and advancement for disabled people"],
  ["Refugee and Migrant Inclusion", "S04", "Creates livelihoods, skills, and representation for refugees, migrants and asylum seekers"],
  ["Minority Heritage and Empowerment", "S05", "Sustains and uplifts ethnic minority communities through culture, enterprise, and services"],
  ["Youth Development", "C01", "Skills, safety, and opportunities for young people"],
  ["Education and Skills Training", "C02", "Learning that unlocks livelihoods"],
  ["Community Development", "C03", "Strengthens local services, livelihoods, and participation through training, employment, and community spaces"],
  ["Poverty Alleviation", "C04", "Direct support that lifts living standards and reduces hardship"],
  ["Homelessness Support", "C05", "Supporting people experiencing homelessness and working to end homelessness"],
  ["Cultural Heritage Preservation", "C06", "Protects languages, crafts, and traditions"],
];

const categoryFor = (code) =>
  code.startsWith("E")
    ? "Environmental & Conservation"
    : code.startsWith("S")
      ? "Social Justice & Inclusion"
      : "Community & Development";

const TAGS = [
  ["Travel Guides", "travel-guides", "Discover how to travel regeneratively, with destination guides and practical advice on giving back to the places you visit around the world."],
  ["Travel Advice", "travel-advice", "Practical advice on travelling more sustainably, from packing and transport to the small local choices that make a real difference on the ground."],
  ["News & Updates", "news-updates", "Latest news and updates on the Give Back Guide platform, including new destinations, new listings, partnerships and what we are working on next."],
  ["The Problem With Travel", "the-problem-with-travel", "To fix tourism, we must first understand the problems we are dealing with — overtourism, emissions, leakage and the myth of the guilt-free trip."],
];

const AUTHORS = [
  ["Matt", "matt"],
  ["Jade", "jade"],
];

const PROJECTS = [
  ["le-waf", "France", "Lille", ["Animal Welfare"]],
  ["singa-lille", "France", "Lille", ["Refugee and Migrant Inclusion", "Education and Skills Training"]],
  ["henna-cafe-marrakech", "Morocco", "Marrakech", ["Education and Skills Training", "Women's Empowerment"]],
  ["skate-taghazout", "Morocco", "Taghazout", ["Youth Development"]],
  ["jarjeer-mules", "Morocco", "Marrakech", ["Animal Welfare"]],
  ["nem-adom-fel-foundation", "Hungary", "Budapest", ["Disability Inclusion and Empowerment"]],
  ["soul-food-sisters", "United Kingdom", "Glasgow", ["Women's Empowerment", "Refugee and Migrant Inclusion"]],
  ["invisible-cities", "United Kingdom", "Glasgow", ["Homelessness Support"]],
  ["life-after-hummus", "United Kingdom", "Bedford", ["Community Development"]],
  ["house-of-books-and-friends", "United Kingdom", "Bedford", ["Community Development"]],
  ["planet-patrol", "United Kingdom", "Bedford", ["Waste and Litter Reduction"]],
  ["erlik-kaffe-oslo", "Norway", "Oslo", ["Sustainable Food Systems"]],
  ["fjord-cleanup", "Norway", "Oslo", ["Waste and Litter Reduction", "Marine Protection"]],
  ["tripitaka-kaznice-brno", "Czechia", "Brno", ["Cultural Heritage Preservation"]],
  ["home-for-coorperation", "Cyprus", "Nicosia", ["Community Development"]],
  ["clean-walkers", "Switzerland", "Lugano", ["Waste and Litter Reduction"]],
  ["urbem-lisbon", "Portugal", "Lisbon", ["Reforestation"]],
];

const STAYS = [
  ["bikkis-jungle-homestay", "India", "Wayanad", ["Community Development"]],
  ["brown-bread-bakery-guest-house-varanasi", "India", "Varanasi", ["Cultural Heritage Preservation"]],
];

const POSTS = [
  { slug: "is-lille-worth-visiting", relatedProjects: ["le-waf", "singa-lille"] },
  { slug: "morocco-travel-guide", relatedProjects: ["henna-cafe-marrakech"] },
  { slug: "budapest-13-things-know-go", relatedProjects: ["nem-adom-fel-foundation"] },
  { slug: "vegan-glasgow-scotland", relatedProjects: ["soul-food-sisters"] },
  { slug: "eco-friendly-travel-products", relatedProjects: [] },
  {
    slug: "carbon-offsetting-apps-for-travel",
    relatedProjects: ["urbem-lisbon"],
  },
];

function decodeEntities(value = "") {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function scrapeListing(slug, kind) {
  const url = `https://giveback.guide/${kind}/${slug}/`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) return {};
    const html = await response.text();
    const title = /<meta property="og:title" content="([^"]*)"/.exec(html)?.[1];
    const image = /<meta property="og:image" content="([^"]*)"/.exec(html)?.[1];
    return {
      title: title ? decodeEntities(title).replace(/\s*\|\s*Give Back Guide$/, "") : undefined,
      image,
    };
  } catch {
    return {};
  }
}

function findOne(collection, field, value) {
  const filter = encodeURIComponent(JSON.stringify({ [field]: { _eq: value } }));
  return api(`/items/${collection}?limit=1&filter=${filter}`).then(
    (result) => result?.data?.[0] ?? null,
  );
}

async function upsert(collection, field, value, body) {
  const existing = await findOne(collection, field, value);
  if (existing) {
    await api(`/items/${collection}/${existing.id}`, { method: "PATCH", body });
    return existing.id;
  }
  const created = await api(`/items/${collection}`, { method: "POST", body });
  return created.data.id;
}

async function link(junction, parentField, parentId, childField, childId) {
  const filter = encodeURIComponent(
    JSON.stringify({
      [parentField]: { _eq: parentId },
      [childField]: { _eq: childId },
    }),
  );
  const existing = await api(`/items/${junction}?limit=1&filter=${filter}`);
  if (existing?.data?.length) return;
  await api(`/items/${junction}`, {
    method: "POST",
    body: { [parentField]: parentId, [childField]: childId },
  });
}

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? `${text}T00:00:00.000Z`
    : new Date(text).toISOString();
}

function mdxToMarkdown(body) {
  return body
    .replace(/^import\s.+$/gm, "")
    .replace(/^export\s.+$/gm, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/<ListingEmbed[^>]*\/>/g, "")
    .replace(/<Button\s+([^>]*)>([\s\S]*?)<\/Button>/g, (_match, attrs, label) => {
      const href = /href="([^"]+)"/.exec(attrs)?.[1] ?? "#";
      return `[${label.trim()}](${href})`;
    })
    .replace(/<YouTube\s+id="([^"]+)"\s*\/>/g, (_match, id) => `[Watch the video](${id})`)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function main() {
  log("Impact areas");
  const areaIds = new Map();
  for (const [name, code, description] of IMPACT_AREAS) {
    const id = await upsert("impact_areas", "code", code, {
      name,
      code,
      description,
      category: categoryFor(code),
      status: "published",
    });
    areaIds.set(name, id);
  }
  log(`  ${areaIds.size} impact areas`);

  log("Tags");
  const tagIds = new Map();
  for (const [name, slug, description] of TAGS) {
    tagIds.set(name, await upsert("blog_tags", "slug", slug, { name, slug, description }));
  }
  log(`  ${tagIds.size} tags`);

  log("Authors");
  const authorIds = new Map();
  for (const [name, slug] of AUTHORS) {
    authorIds.set(name, await upsert("authors", "slug", slug, { name, slug }));
  }
  log(`  ${authorIds.size} authors`);

  log("Listings");
  for (const [slug, country, locale, areas] of PROJECTS) {
    const scraped = await scrapeListing(slug, "projects");
    const id = await upsert("projects", "slug", slug, {
      title: scraped.title ?? slug,
      slug,
      status: "published",
      country,
      locale,
      image: scraped.image ?? "",
      free: true,
    });
    for (const area of areas) {
      await link("projects_impact_areas", "projects_id", id, "impact_areas_id", areaIds.get(area));
    }
  }
  for (const [slug, country, locale, areas] of STAYS) {
    const scraped = await scrapeListing(slug, "stays");
    const id = await upsert("stays", "slug", slug, {
      title: scraped.title ?? slug,
      slug,
      status: "published",
      country,
      locale,
      image: scraped.image ?? "",
    });
    for (const area of areas) {
      await link("stays_impact_areas", "stays_id", id, "impact_areas_id", areaIds.get(area));
    }
  }
  log(`  ${PROJECTS.length} projects, ${STAYS.length} stays`);

  log("Blog posts");
  const processor = await createMarkdownProcessor({ syntaxHighlight: false });
  for (const definition of POSTS) {
    const file = path.join(blogDir, `${definition.slug}.mdx`);
    const source = await readFile(file, "utf8");
    const { frontmatter, content } = parseFrontmatter(source);
    const html = (await processor.render(mdxToMarkdown(content))).code;

    const body = {
      title: frontmatter.title,
      slug: frontmatter.slug ?? definition.slug,
      description: frontmatter.description,
      body: html,
      published_at: toIso(frontmatter.published),
      updated_at: toIso(frontmatter.lastUpdated),
      cover_image: frontmatter.coverImage ?? "",
      destinations: frontmatter.destinations ?? [],
      status: "published",
    };

    const postId = await upsert("blog_posts", "slug", body.slug, body);

    const tags = frontmatter.tags ?? [];
    for (const tag of tags) {
      const tagId = tagIds.get(tag);
      if (tagId) await link("blog_posts_tags", "blog_posts_id", postId, "blog_tags_id", tagId);
    }

    const authors = frontmatter.authors ?? ["Matt", "Jade"];
    for (const author of authors) {
      const authorId = authorIds.get(author);
      if (authorId) await link("blog_posts_authors", "blog_posts_id", postId, "authors_id", authorId);
    }

    for (const slug of definition.relatedProjects) {
      const project = await findOne("projects", "slug", slug);
      if (project) {
        await link("blog_posts_related_projects", "blog_posts_id", postId, "projects_id", project.id);
      }
    }

    log(`  ${body.slug}: ${html.length} chars`);
  }

  log("Done.");
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
