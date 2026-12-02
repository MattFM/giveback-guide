/**
 * Rewrites stored blog HTML for the static site:
 * - Cloudinary <img> tags get srcset/sizes, lazy loading and keep their
 *   intrinsic dimensions (no crop, no fixed aspect ratio).
 * - YouTube <iframe>s become the lite-youtube click-to-play facade.
 */

import {
  createResponsiveImage,
  type ResponsiveImageSizes,
} from "../utils/cloudinary";

const BODY_SIZES: ResponsiveImageSizes[] = [
  { width: 400 },
  { width: 640 },
  { width: 768 },
  { width: 1024 },
];

const BODY_SIZES_ATTRIBUTE = ["(max-width: 768px) 100vw", "768px"];

const escapeAttribute = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

export function transformBodyImages(html: string): string {
  return html.replace(/<img\b([^>]*?)\/?>/g, (match, attrs: string) => {
    const src = /src="([^"]+)"/.exec(attrs)?.[1];
    if (!src) return match;

    const alt = /alt="([^"]*)"/.exec(attrs)?.[1] ?? "";
    const width = /width="(\d+)"/.exec(attrs)?.[1];
    const height = /height="(\d+)"/.exec(attrs)?.[1];

    const image = createResponsiveImage(src, {
      sizes: BODY_SIZES,
      sizesAttribute: BODY_SIZES_ATTRIBUTE,
      maintainAspectRatio: false,
    });

    return [
      `<img src="${escapeAttribute(image.src)}"`,
      `srcset="${escapeAttribute(image.srcset)}"`,
      `sizes="${escapeAttribute(image.sizes)}"`,
      width ? `width="${width}"` : "",
      height ? `height="${height}"` : "",
      `alt="${alt}"`,
      `loading="lazy"`,
      `decoding="async" />`,
    ]
      .filter(Boolean)
      .join(" ");
  });
}

export function transformYouTubeEmbeds(html: string): string {
  return html.replace(
    /<iframe\b([^>]*)>\s*<\/iframe>/g,
    (match, attrs: string) => {
      const src = /src="([^"]+)"/.exec(attrs)?.[1];
      if (!src) return match;
      if (!/(?:youtube\.com|youtube-nocookie\.com|youtu\.be)/.test(src))
        return match;

      const id = /(?:embed\/|youtu\.be\/|v=)([A-Za-z0-9_-]{6,})/.exec(src)?.[1];
      if (!id) return match;

      return [
        `<lite-youtube class="not-prose" videoid="${id}" title="YouTube video"`,
        `style="background-image:url('https://i.ytimg.com/vi/${id}/hqdefault.jpg')">`,
        `<a href="https://youtube.com/watch?v=${id}" class="lyt-playbtn">`,
        `<span class="lyt-visually-hidden">Play</span></a></lite-youtube>`,
      ].join(" ");
    },
  );
}

export function transformBodyHtml(html: string): string {
  return transformYouTubeEmbeds(transformBodyImages(html));
}
