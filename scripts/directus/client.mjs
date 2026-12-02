/**
 * Minimal Directus REST client for the pilot scripts.
 *
 * Reads DIRECTUS_URL and DIRECTUS_TOKEN from the environment. The token is
 * never logged. Run scripts with:
 *
 *   set -a; . ./.env; set +a; node scripts/directus/<script>.mjs
 */

const base = (process.env.DIRECTUS_URL || "").replace(/\/+$/, "");
const token = process.env.DIRECTUS_TOKEN || "";

if (!base || !token) {
  console.error("Missing DIRECTUS_URL or DIRECTUS_TOKEN in the environment.");
  process.exit(1);
}

export async function api(path, { method = "GET", body } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const detail =
      typeof data === "string"
        ? data
        : JSON.stringify(data?.errors ?? data).slice(0, 800);
    const error = new Error(`${method} ${path} -> ${response.status}: ${detail}`);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export async function exists(path) {
  try {
    await api(path);
    return true;
  } catch (error) {
    if (error.status === 404 || error.status === 403) return false;
    throw error;
  }
}

export function collectionExists(name) {
  return exists(`/collections/${encodeURIComponent(name)}`);
}

export function fieldExists(collection, field) {
  return exists(
    `/fields/${encodeURIComponent(collection)}/${encodeURIComponent(field)}`,
  );
}

export async function countItems(collection) {
  const result = await api(`/items/${collection}?limit=1&meta=filter_count`);
  return result?.meta?.filter_count ?? 0;
}
