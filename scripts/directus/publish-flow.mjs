/**
 * Creates the "Publish site" manual flow and adds a Button Links field to
 * globals so it can be pressed from the Studio.
 *
 * Requires GITHUB_TOKEN with repo scope. The token is written into the Flow's
 * request operation and never printed.
 */

import { api } from "./client.mjs";

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.error("GITHUB_TOKEN is required.");
  process.exit(1);
}

const FLOW_NAME = "Publish site";
const COLLECTION = "globals";

const triggerOptions = {
  collections: [COLLECTION],
  // "hidden" keeps the flow out of the sidebar while allowing the presentation
  // links button to see it. "none" makes the button render as nothing.
  location: "hidden",
  async: false,
  requireSelection: false,
  requireConfirmation: true,
  confirmationDescription:
    "Rebuild the site with the latest content and deploy it?",
};

const requestOptions = {
  method: "POST",
  url: "https://api.github.com/repos/MattFM/giveback-guide/dispatches",
  headers: [
    { header: "Authorization", value: `Bearer ${token}` },
    { header: "Accept", value: "application/vnd.github+json" },
    { header: "Content-Type", value: "application/json" },
  ],
  body: JSON.stringify({ event_type: "directus-publish" }),
};

async function ensureFlow() {
  const result = await api(
    `/flows?limit=1&filter=${encodeURIComponent(
      JSON.stringify({ name: { _eq: FLOW_NAME } }),
    )}`,
  );
  const existing = result.data?.[0];

  if (existing) {
    await api(`/flows/${existing.id}`, {
      method: "PATCH",
      body: {
        status: "active",
        trigger: "manual",
        accountability: "$trigger",
        options: triggerOptions,
      },
    });
    return existing.id;
  }

  const created = await api("/flows", {
    method: "POST",
    body: {
      name: FLOW_NAME,
      icon: "rocket_launch",
      color: "#2ECC71",
      description: "Rebuild and deploy the live site",
      status: "active",
      trigger: "manual",
      accountability: "$trigger",
      options: triggerOptions,
    },
  });
  return created.data.id;
}

async function ensureOperation(flowId) {
  const result = await api(
    `/operations?limit=1&filter=${encodeURIComponent(
      JSON.stringify({ flow: { _eq: flowId }, key: { _eq: "dispatch" } }),
    )}`,
  );
  const existing = result.data?.[0];

  if (existing) {
    await api(`/operations/${existing.id}`, {
      method: "PATCH",
      body: { type: "request", options: requestOptions },
    });
    return existing.id;
  }

  const created = await api("/operations", {
    method: "POST",
    body: {
      name: "Dispatch GitHub build",
      key: "dispatch",
      type: "request",
      options: requestOptions,
      flow: flowId,
      position_x: 20,
      position_y: 1,
    },
  });
  return created.data.id;
}

async function ensureField(flowId) {
  const fields = (await api(`/fields/${COLLECTION}?limit=-1&fields=field`)).data;
  const exists = fields.some((field) => field.field === "publish");

  const meta = {
    interface: "presentation-links",
    options: {
      links: [
        {
          label: "Publish site",
          icon: "rocket_launch",
          type: "primary",
          actionType: "flow",
          flow: flowId,
        },
      ],
    },
    special: ["alias", "no-data"],
    width: "full",
    sort: -100,
    note: "Rebuild and deploy the live site with the latest content.",
  };

  if (exists) {
    await api(`/fields/${COLLECTION}/publish`, {
      method: "PATCH",
      body: { meta },
    });
    console.log("  publish field: updated");
    return;
  }

  await api(`/fields/${COLLECTION}`, {
    method: "POST",
    body: { field: "publish", type: "alias", meta, schema: null },
  });
  console.log("  publish field: created");
}

async function ensureGlobalsItem() {
  const item = (await api(`/items/${COLLECTION}?fields=id`)).data;
  if (item?.id) return item.id;

  const created = await api(`/items/${COLLECTION}`, {
    method: "PATCH",
    body: {
      site_name: "Give Back Guide",
      site_description:
        "Discover amazing ways to give back to the places you visit.",
      social_profiles: [],
      default_seo_title: "Give Back Guide",
      default_seo_description:
        "Discover amazing ways to give back to the places you visit.",
      contact_email: "hello@giveback.guide",
      needs_rebuild: false,
    },
  });
  return created.data.id;
}

const flowId = await ensureFlow();
console.log(`Flow ${flowId}`);
const operationId = await ensureOperation(flowId);
await api(`/flows/${flowId}`, {
  method: "PATCH",
  body: { operation: operationId },
});
console.log(`Operation ${operationId} connected`);

await ensureField(flowId);

// Test the flow end-to-end. This dispatches one GitHub build.
const globalItemId = await ensureGlobalsItem();

const triggered = await api(`/flows/trigger/${flowId}`, {
  method: "POST",
  body: { collection: COLLECTION, keys: [globalItemId] },
});
console.log(`Trigger result: ${JSON.stringify(triggered).slice(0, 200)}`);
console.log("Done.");
