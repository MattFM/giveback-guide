/**
 * Turns the status fields into coloured badges in the list view and adds an
 * Archived state, matching the Directus default workflow.
 */

import { api } from "./client.mjs";

const CHOICES = [
  { text: "Draft", value: "draft", background: "#D3DAE4", foreground: "#18222F" },
  { text: "Published", value: "published", background: "#C5F9D7", foreground: "#0F4C2E" },
  { text: "Archived", value: "archived", background: "#FFE2E2", foreground: "#7A1F1F" },
];

for (const collection of ["blog_posts", "projects", "stays"]) {
  const current = (await api(`/fields/${collection}/status`)).data;

  await api(`/fields/${collection}/status`, {
    method: "PATCH",
    body: {
      meta: {
        ...current.meta,
        interface: "select-dropdown",
        options: {
          ...(current.meta?.options ?? {}),
          choices: CHOICES.map(({ text, value }) => ({ text, value })),
        },
        display: "labels",
        display_options: {
          ...(current.meta?.display_options ?? {}),
          format: true,
          showAsDot: false,
          choices: CHOICES,
        },
      },
    },
  });

  console.log(`${collection}.status: labels display with ${CHOICES.length} choices`);
}

console.log("Done.");
