/**
 * Content-editor settings and date automation:
 * - WYSIWYG options that accept the imported Markdown HTML (tight lists, legacy
 *   iframe attributes) so the Body field is not locked read-only.
 * - `updated_at` auto-updates on save.
 * - A flow sets `published_at` the first time a post becomes published.
 * - A note on the interim Destinations field.
 */

import { api } from "./client.mjs";

async function patchField(collection, field, meta) {
  const current = (await api(`/fields/${collection}/${field}`)).data;
  await api(`/fields/${collection}/${field}`, {
    method: "PATCH",
    body: { meta: { ...current.meta, ...meta } },
  });
}

console.log("Body field options");
await patchField("blog_posts", "body", {
  options: {
    ...((await api("/fields/blog_posts/body")).data.meta?.options ?? {}),
    noContainerParagraphs: true,
    keepLegacyAttributes: true,
  },
});

console.log("Updated at special");
await patchField("blog_posts", "updated_at", {
  special: ["date-updated"],
});

console.log("Destinations note");
await patchField("blog_posts", "destinations", {
  note: "Interim place data (country/region/city) used to match related listings and posts. This will be replaced by Locations.",
});

const FLOW_NAME = "Set first published date";

async function ensureFlow() {
  const existing = (
    await api(
      `/flows?limit=1&filter=${encodeURIComponent(
        JSON.stringify({ name: { _eq: FLOW_NAME } }),
      )}`,
    )
  ).data?.[0];

  const body = {
    name: FLOW_NAME,
    icon: "event_available",
    color: "#2ECC71",
    description:
      "Stamps published_at when a post first becomes published, including posts created as published.",
    status: "active",
    trigger: "event",
    accountability: "$trigger",
    options: {
      type: "action",
      scope: ["items.create", "items.update"],
      collections: ["blog_posts"],
    },
  };

  if (existing) {
    await api(`/flows/${existing.id}`, { method: "PATCH", body });
    return existing.id;
  }

  const created = await api("/flows", { method: "POST", body });
  return created.data.id;
}

const flowId = await ensureFlow();
console.log(`Flow ${flowId}`);

const operationOptions = {
  collection: "blog_posts",
  permissions: "$full",
  emitEvents: false,
  query: {
    filter: {
      status: { _eq: "published" },
      published_at: { _null: true },
    },
    limit: -1,
  },
  payload: { published_at: "{{set-now.now}}" },
};

const existingOperation = (
  await api(
    `/operations?limit=1&filter=${encodeURIComponent(
      JSON.stringify({ flow: { _eq: flowId }, key: { _eq: "set-published" } }),
    )}`,
  )
).data?.[0];

let operationId;

if (existingOperation) {
  await api(`/operations/${existingOperation.id}`, {
    method: "PATCH",
    body: { type: "item-update", options: operationOptions },
  });
  operationId = existingOperation.id;
} else {
  const created = await api("/operations", {
    method: "POST",
    body: {
      name: "Set published_at",
      key: "set-published",
      type: "item-update",
      options: operationOptions,
      flow: flowId,
      position_x: 20,
      position_y: 1,
    },
  });
  operationId = created.data.id;
}

const scriptOptions = {
  code: "module.exports = async function(data) {\n\treturn { now: new Date().toJSON() };\n};",
};

const existingScript = (
  await api(
    `/operations?limit=1&filter=${encodeURIComponent(
      JSON.stringify({ flow: { _eq: flowId }, key: { _eq: "set-now" } }),
    )}`,
  )
).data?.[0];

let scriptId;

if (existingScript) {
  await api(`/operations/${existingScript.id}`, {
    method: "PATCH",
    body: { type: "exec", options: scriptOptions },
  });
  scriptId = existingScript.id;
} else {
  const created = await api("/operations", {
    method: "POST",
    body: {
      name: "Get current time",
      key: "set-now",
      type: "exec",
      options: scriptOptions,
      flow: flowId,
      position_x: 20,
      position_y: 1,
    },
  });
  scriptId = created.data.id;
}

await api(`/operations/${scriptId}`, {
  method: "PATCH",
  body: { resolve: operationId },
});
await api(`/operations/${operationId}`, {
  method: "PATCH",
  body: { resolve: null },
});
await api(`/flows/${flowId}`, {
  method: "PATCH",
  body: { operation: scriptId },
});

console.log(`Script ${scriptId} -> operation ${operationId}`);
console.log("Done.");
