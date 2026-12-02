# GB Button — Directus rich-text extension

Adds a **Button** action to the WYSIWYG toolbar. It prompts for a URL and a
label, then inserts an anchor using Bearnie's utility classes (the same classes
the site's `Button.astro` uses).

The editor shows the node as plain text; the published site renders it as a
Bearnie button. The class list lives in `src/index.ts` — keep it in sync with
`src/components/bearnie/button/Button.astro` if the button design changes.

## Install

1. Upload the `directus-extension-gb-button` folder from
   `gb-button-1.0.0.zip` into the Directus `extensions/` directory on the pod.
2. Restart the pod.
3. **Settings → Data Model → Blog Posts → body**
   - **Extensions:** select **GB Button**
   - **Toolbar:** add the **Button** action
   - Save
4. Reopen a post; the toolbar now has a Button action.

## Rebuild

```bash
npm install
npm run build
```

The built entrypoint is `dist/index.js`. The package targets Directus `^12.0.0`
and Tiptap 3.31.3 (the version Directus 12.7 ships).
