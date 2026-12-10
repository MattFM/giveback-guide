/**
 * Name folding and slugging, shared by every migration script.
 *
 * These were duplicated in three scripts and had already drifted: the inventory
 * did not map ligatures, so "Præstø" produced the key "pr st" while the builder
 * looked up "praesto". One implementation removes the whole class of bug.
 */

/** Fold a name to a comparison key: case, accents, ligatures, punctuation. */
export function fold(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/æ/g, "ae")
    .replace(/œ/g, "oe")
    .replace(/ø/g, "o")
    .replace(/ß/g, "ss")
    .replace(/đ|ð/g, "d")
    .replace(/ł/g, "l")
    .replace(/þ/g, "th")
    .toLowerCase()
    .replace(/[.'’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** URL slug from a name. */
export function slugify(value) {
  return fold(value).replace(/\s+/g, "-").replace(/^-+|-+$/g, "");
}
