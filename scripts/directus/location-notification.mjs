#!/usr/bin/env node
/**
 * Tells Matt when a location is added, so he can place it in the tree.
 *
 * Editors can create locations but not set `parent`, `status` or the derived
 * path, so a new place sits as a draft with no parent. The notification names
 * it and links straight to the item; publishing and parenting remain a manual
 * step.
 *
 * Notifications are in-app (the bell). Email delivery needs SMTP on the pod,
 * which is configured outside this repository.
 *
 * Idempotent: the flow and its operation are matched by name and key.
 *
 * Usage: node --env-file=.env scripts/directus/location-notification.mjs
 */

import { api } from "./client.mjs";

const log = (message) => console.log(message);

const FLOW_NAME = "Notify Matt of new locations";
const OPERATION_KEY = "notify-matt";

// The account used to sign in to the Studio, not the API token's user.
const RECIPIENT_EMAIL = process.env.NOTIFY_EMAIL || "matt@giveback.guide";

const recipient = (
  await api(
    `/users?limit=1&fields=id,email&filter=${encodeURIComponent(
      JSON.stringify({ email: { _eq: RECIPIENT_EMAIL } }),
    )}`,
  )
).data?.[0];

if (!recipient) {
  console.error(`No user with the email ${RECIPIENT_EMAIL}.`);
  process.exit(1);
}

const flowBody = {
  name: FLOW_NAME,
  icon: "add_location",
  color: "#F7971C",
  description:
    "Notifies the administrator when a location is created, so its parent and status can be set.",
  status: "active",
  trigger: "event",
  accountability: "$trigger",
  options: {
    type: "action",
    scope: ["items.create"],
    collections: ["locations"],
  },
};

const existingFlow = (
  await api(
    `/flows?limit=1&fields=id&filter=${encodeURIComponent(
      JSON.stringify({ name: { _eq: FLOW_NAME } }),
    )}`,
  )
).data?.[0];

let flowId;
if (existingFlow) {
  flowId = existingFlow.id;
  await api(`/flows/${flowId}`, { method: "PATCH", body: flowBody });
  log(`Flow: ${FLOW_NAME} (updated)`);
} else {
  flowId = (await api("/flows", { method: "POST", body: flowBody })).data.id;
  log(`Flow: ${FLOW_NAME} (created)`);
}

const operationOptions = {
  recipient: recipient.id,
  subject: "New location added",
  message:
    "{{$trigger.payload.name}} was added as a {{$trigger.payload.type}}. Set its parent, then publish it.",
  // Runs as the editor who added the place, so the notification is attributed
  // to them. This depends on the Editor role holding create on
  // directus_notifications; without it the insert is refused and the flow
  // fails silently.
  permissions: "$trigger",
  collection: "locations",
  item: "{{$trigger.key}}",
};

const existingOperation = (
  await api(
    `/operations?limit=1&fields=id&filter=${encodeURIComponent(
      JSON.stringify({ flow: { _eq: flowId }, key: { _eq: OPERATION_KEY } }),
    )}`,
  )
).data?.[0];

let operationId;
if (existingOperation) {
  operationId = existingOperation.id;
  await api(`/operations/${operationId}`, {
    method: "PATCH",
    body: { type: "notification", options: operationOptions },
  });
  log("  operation: updated");
} else {
  operationId = (
    await api("/operations", {
      method: "POST",
      body: {
        name: "Notify Matt",
        key: OPERATION_KEY,
        type: "notification",
        options: operationOptions,
        flow: flowId,
        position_x: 20,
        position_y: 1,
      },
    })
  ).data.id;
  log("  operation: created");
}

await api(`/flows/${flowId}`, {
  method: "PATCH",
  body: { operation: operationId },
});

log(`  recipient: ${recipient.email} (${recipient.id})`);
log("Done.");
