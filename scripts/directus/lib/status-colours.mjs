/**
 * Status colours, in the two places Directus needs them.
 *
 * The dropdown and the table view read **different** option lists:
 *
 *   select-dropdown interface → meta.options.choices  → the coloured dot in the
 *                               dropdown on an item page. `color` is a CSS colour.
 *   labels display            → meta.display_options.choices → the pill in the
 *                               table and card views. It needs `background` and
 *                               `foreground`, not `color`.
 *
 * Setting only the first is why every pill renders grey: the display cannot match
 * the stored value to a choice, so it falls back to the theme's neutral colours.
 */

export const STATUS_PALETTE = {
  Published: { background: "#C5F9D7", foreground: "#0F4C2E", dot: "#2ECDA7" },
  Pending: { background: "#D3E5FF", foreground: "#0B3B6E", dot: "#4C8DFF" },
  Incomplete: { background: "#D3DAE4", foreground: "#18222F", dot: "#8592A6" },
  "To Check": { background: "#FFE9C2", foreground: "#5C3B00", dot: "#E8A33D" },
  "Not Sure": { background: "#FFE9C2", foreground: "#5C3B00", dot: "#E8A33D" },
  Repository: { background: "#E7DBFF", foreground: "#3F1D6B", dot: "#9B6BFF" },
  Closed: { background: "#FFE2E2", foreground: "#7A1F1F", dot: "#E06C6C" },
  Rejected: { background: "#FFE2E2", foreground: "#7A1F1F", dot: "#E06C6C" },
  "AI Rejected": { background: "#FFE2E2", foreground: "#7A1F1F", dot: "#E06C6C" },
  "AI Query": { background: "#D3DAE4", foreground: "#18222F", dot: "#8592A6" },
  "AI Final": { background: "#D3DAE4", foreground: "#18222F", dot: "#8592A6" },
  "AI Suitable": { background: "#D3DAE4", foreground: "#18222F", dot: "#8592A6" },
  "AI Triage": { background: "#D3DAE4", foreground: "#18222F", dot: "#8592A6" },
};

const FALLBACK = { background: "#D3DAE4", foreground: "#18222F", dot: "#8592A6" };

/** The list the dropdown reads. */
export const interfaceChoices = (statuses) =>
  statuses.map((value) => ({
    text: value,
    value,
    color: (STATUS_PALETTE[value] ?? FALLBACK).dot,
  }));

/** The list the labels display reads — this is what makes the pills coloured. */
export const displayChoices = (statuses) =>
  statuses.map((value) => {
    const palette = STATUS_PALETTE[value] ?? FALLBACK;
    return { text: value, value, background: palette.background, foreground: palette.foreground };
  });

/** Ready-made meta for a status field. */
export const statusFieldMeta = (statuses, { allowNone = false } = {}) => ({
  interface: "select-dropdown",
  display: "labels",
  width: "half",
  options: { choices: interfaceChoices(statuses), allowNone, allowOther: false },
  display_options: { format: true, showAsDot: false, choices: displayChoices(statuses) },
});
