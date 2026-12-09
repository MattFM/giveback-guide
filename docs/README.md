# Documentation

Reference and planning documents for Give Back Guide.

Nothing in this folder is part of the build. Astro uses the default `src/` and
`public/` directories (no `srcDir` override in `astro.config.mjs`), so this
folder is neither routed nor copied into `dist/`, and Pagefind only indexes the
built HTML.

## Contents

- [`plans/`](./plans/) — planning and strategy documents
- [`migration-snapshots/`](./migration-snapshots/) — dated schema, baseline and
  export snapshots taken before each risky migration step
- [`research/`](./research/) — sourced research dossiers behind published content
- [`seo/`](./seo/) — editorial worklists derived from Search Console data

## Adding to this folder

Keep documents in Markdown. One subject per file. Do not put anything here that
needs to be reachable as a URL on the live site — that belongs in `src/pages/`.
