import { defineRichText } from "@directus/extensions-sdk";
import { Node } from "@tiptap/core";

/**
 * Bearnie's default button, as utility classes. These already exist in the
 * site's compiled CSS because Button.astro uses the same classes.
 */
const BUTTON_CLASSES =
  "inline-flex items-center justify-center whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 cursor-pointer not-prose bg-primary text-primary-foreground hover:bg-primary/90 h-9 px-4 gap-2 text-sm [&_svg]:size-4 rounded-md";

const GbButton = Node.create({
  name: "gbButton",
  group: "block",
  atom: true,
  draggable: true,
  priority: 1000,

  addAttributes() {
    return {
      href: { default: null },
      label: { default: "Find out more" },
    };
  },

  parseHTML() {
    return [
      {
        tag: "a[data-gb-button]",
        getAttrs: (element: HTMLElement) => ({
          href: element.getAttribute("href"),
          label: element.textContent?.trim() || "Find out more",
        }),
      },
    ];
  },

  renderHTML({ node }) {
    return [
      "a",
      {
        class: BUTTON_CLASSES,
        href: node.attrs.href,
        "data-gb-button": "",
      },
      node.attrs.label,
    ];
  },
});

export default defineRichText({
  id: "gb-button",
  name: "GB Button",
  extensions: [GbButton],
  buttons: [
    {
      key: "button",
      icon: "smart_button",
      label: "Button",
      command: (editor) => {
        const href = window.prompt("Button URL");
        if (!href) return;

        const label = window.prompt("Button text", "Find out more");
        if (!label) return;

        editor
          .chain()
          .focus()
          .insertContent({ type: "gbButton", attrs: { href, label } })
          .run();
      },
    },
  ],
});
