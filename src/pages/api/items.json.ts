import { getCollection } from 'astro:content';
export const prerender = true;

type ItemType = 'project' | 'stay';

type ItemIndexEntry = {
  type: ItemType;
  id: string; // primary id used by SaveToList (reference, else a derived id)
  altIds: string[]; // every other id that may have been saved historically
  title: string;
  slug: string;
  url: string;
  image?: string | null;
  location?: string | null;
  /** Kept so saved lists still resolve listings that have since closed. */
  closed?: boolean;
};

/**
 * Saved lists store a plain string, so the index publishes every form an item
 * might have been saved under:
 *
 *   reference   PRO-777, imported from Notion — what existing lists hold
 *   derived     PRO-42, built from the Directus id — always stable, and the
 *               fallback for any row created without a reference
 *   slug        the old pre-reference form
 */
export async function GET() {
  const [projects, stays, closedProjects, closedStays] = await Promise.all([
    getCollection('projects'),
    getCollection('stays'),
    getCollection('closedProjects'),
    getCollection('closedStays'),
  ]);

  const items: ItemIndexEntry[] = [];

  for (const project of [...projects, ...closedProjects]) {
    const data = project.data;
    const slug = String(data.slug ?? '').trim();
    if (!slug) continue;

    const reference = data.reference ?? '';
    const derived = `PRO-${data.id}`;
    const id = reference || derived;
    const location = [data.locale, data.country].filter(Boolean).join(', ') || null;

    items.push({
      type: 'project',
      id,
      altIds: [reference, derived, slug].filter((value) => value && value !== id),
      title: data.name || data.title || slug,
      slug,
      url: `/projects/${slug}`,
      image: data.image || null,
      location,
      ...(data.status === 'Closed' ? { closed: true } : {}),
    });
  }

  for (const stay of [...stays, ...closedStays]) {
    const data = stay.data;
    const slug = String(data.slug ?? '').trim();
    if (!slug) continue;

    const reference = data.reference ?? '';
    const derived = `STA-${data.id}`;
    const id = reference || derived;
    const location = [data.locale, data.country].filter(Boolean).join(', ') || null;

    items.push({
      type: 'stay',
      id,
      altIds: [reference, derived, slug].filter((value) => value && value !== id),
      title: data.name || data.title || slug,
      slug,
      url: `/stays/${slug}`,
      image: data.image || data.image2 || data.image3 || null,
      location,
      ...(data.status === 'Closed' ? { closed: true } : {}),
    });
  }

  // Static content: cacheable, rebuilt when the site rebuilds.
  return new Response(JSON.stringify({ items }), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
