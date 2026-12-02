/**
 * Creates the "Content health" Insights dashboard and prefills SEO metadata
 * for four pilot posts, leaving two gaps for the dashboard to surface.
 *
 * Idempotent: the dashboard and panels are matched by name and updated.
 */

import { api } from "./client.mjs";

const SEO_SLUGS = [
  "is-lille-worth-visiting",
  "morocco-travel-guide",
  "vegan-glasgow-scotland",
  "eco-friendly-travel-products",
];

async function prefillSeo() {
  const filter = encodeURIComponent(
    JSON.stringify({ slug: { _in: SEO_SLUGS } }),
  );
  const posts = (
    await api(`/items/blog_posts?limit=-1&fields=id,slug,title,description&filter=${filter}`)
  ).data;

  for (const post of posts) {
    const seo = {
      title: post.title,
      meta_description: post.description ?? "",
      focus_keyphrase: "",
      og_image: "",
      sitemap: { priority: "0.5", change_frequency: "weekly" },
      no_index: false,
      no_follow: false,
      additional_fields: {},
    };
    await api(`/items/blog_posts/${post.id}`, {
      method: "PATCH",
      body: { seo },
    });
    console.log(`  seo ${post.slug}`);
  }
}

const PANELS = [
  {
    name: "Published posts",
    icon: "check_circle",
    color: "#2ECC71",
    note: "Live on the site",
    type: "metric",
    position_x: 0,
    position_y: 0,
    width: 6,
    height: 4,
    options: {
      collection: "blog_posts",
      field: "id",
      function: "count",
      filter: { status: { _eq: "published" } },
      numberStyle: "decimal",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
      textAlign: "center",
      fontWeight: 800,
      fontStyle: "normal",
      fontSize: "auto",
      font: "sans-serif",
    },
  },
  {
    name: "Drafts in progress",
    icon: "edit_note",
    color: "#F1C40F",
    note: "Not published yet",
    type: "metric",
    position_x: 6,
    position_y: 0,
    width: 6,
    height: 4,
    options: {
      collection: "blog_posts",
      field: "id",
      function: "count",
      filter: { status: { _eq: "draft" } },
      numberStyle: "decimal",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
      textAlign: "center",
      fontWeight: 800,
      fontStyle: "normal",
      fontSize: "auto",
      font: "sans-serif",
    },
  },
  {
    name: "Posts missing SEO",
    icon: "search_off",
    color: "#E74C3C",
    note: "No SEO fields saved yet",
    type: "metric",
    position_x: 12,
    position_y: 0,
    width: 6,
    height: 4,
    options: {
      collection: "blog_posts",
      field: "id",
      function: "count",
      filter: { seo: { _null: true } },
      numberStyle: "decimal",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
      textAlign: "center",
      fontWeight: 800,
      fontStyle: "normal",
      fontSize: "auto",
      font: "sans-serif",
    },
  },
  {
    name: "Projects",
    icon: "work",
    color: "#6644FF",
    note: "Directory listings",
    type: "metric",
    position_x: 18,
    position_y: 0,
    width: 6,
    height: 4,
    options: {
      collection: "projects",
      field: "id",
      function: "count",
      filter: {},
      numberStyle: "decimal",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
      textAlign: "center",
      fontWeight: 800,
      fontStyle: "normal",
      fontSize: "auto",
      font: "sans-serif",
    },
  },
  {
    name: "Projects by country",
    icon: "public",
    note: "Where the directory has coverage",
    type: "pie-chart",
    position_x: 0,
    position_y: 4,
    width: 12,
    height: 12,
    options: {
      collection: "projects",
      column: "country",
      function: "count",
      donut: true,
      showLabels: true,
      legend: "right",
      decimals: 0,
      filter: { status: { _eq: "published" } },
    },
  },
  {
    name: "Recently updated",
    icon: "history",
    note: "Latest editorial changes",
    type: "list",
    position_x: 12,
    position_y: 4,
    width: 12,
    height: 12,
    options: {
      collection: "blog_posts",
      limit: 5,
      sortField: "updated_at",
      sortDirection: "desc",
      displayTemplate: "{{title}}",
      linkToItem: true,
      filter: {},
    },
  },
  {
    name: "Posts by year",
    icon: "show_chart",
    note: "The archive over time",
    type: "time-series",
    position_x: 0,
    position_y: 16,
    width: 24,
    height: 10,
    options: {
      collection: "blog_posts",
      function: "count",
      precision: "year",
      dateField: "published_at",
      range: "auto",
      valueField: "id",
      decimals: 0,
      curveType: "straight",
      fillType: "gradient",
      showXAxis: true,
      showYAxis: true,
      filter: {},
    },
  },
];

async function ensureDashboard() {
  const existing = (
    await api(
      `/dashboards?limit=1&filter=${encodeURIComponent(
        JSON.stringify({ name: { _eq: "Content health" } }),
      )}`,
    )
  ).data?.[0];

  if (existing) {
    console.log(`dashboard exists: ${existing.id}`);
    return existing.id;
  }

  const created = await api("/dashboards", {
    method: "POST",
    body: {
      name: "Content health",
      icon: "monitoring",
      color: "#6644FF",
      note: "Editorial status at a glance",
    },
  });

  console.log(`dashboard created: ${created.data.id}`);
  return created.data.id;
}

async function ensurePanels(dashboardId) {
  const existing = (
    await api(
      `/panels?limit=-1&filter=${encodeURIComponent(
        JSON.stringify({ dashboard: { _eq: dashboardId } }),
      )}`,
    )
  ).data ?? [];

  for (const panel of PANELS) {
    const match = existing.find((item) => item.name === panel.name);
    if (match) {
      await api(`/panels/${match.id}`, {
        method: "PATCH",
        body: { ...panel, dashboard: dashboardId },
      });
      console.log(`  panel ${panel.name}: updated`);
      continue;
    }

    await api("/panels", {
      method: "POST",
      body: { ...panel, dashboard: dashboardId, show_header: true },
    });
    console.log(`  panel ${panel.name}: created`);
  }
}

console.log("SEO prefill");
await prefillSeo();

console.log("Dashboard");
const dashboardId = await ensureDashboard();
await ensurePanels(dashboardId);

console.log("Done.");
