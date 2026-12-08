import { getFocusableElements, trapFocus, generateId } from "@/utils/focus-trap";
import {
  showOverlay,
  hideOverlay,
  lockScroll,
  unlockScroll,
  pushModal,
  removeModal,
  isTopModal,
} from "@/utils/overlay";

const focusTrapCleanups = new WeakMap<Element, () => void>();
const previouslyFocused = new WeakMap<Element, HTMLElement | null>();

function isOpen(dialog: Element): boolean {
  const content = dialog.querySelector(
    "[data-dialog-content]",
  ) as HTMLElement | null;
  return content ? !content.hidden : false;
}

/**
 * Open a dialog programmatically.
 *
 * Bearnie's dialog normally opens from a `[data-dialog-trigger]` click, but
 * auto-opening surfaces (the newsletter pop-up) have no visible trigger. This
 * keeps the same overlay, focus trap, scroll lock and close behaviour while
 * restoring focus to whatever the reader was using beforehand.
 */
export function openDialog(dialog: Element): void {
  if (isOpen(dialog)) return;

  const trigger = dialog.querySelector(
    "[data-dialog-trigger]",
  ) as HTMLElement | null;
  const overlay = dialog.querySelector(
    "[data-dialog-overlay]",
  ) as HTMLElement | null;
  const content = dialog.querySelector(
    "[data-dialog-content]",
  ) as HTMLElement | null;

  if (!content) return;

  const active = document.activeElement;
  previouslyFocused.set(
    dialog,
    active instanceof HTMLElement && !dialog.contains(active) ? active : null,
  );

  if (overlay) showOverlay(overlay);
  showOverlay(content);
  lockScroll();
  pushModal(dialog);

  trigger?.setAttribute("aria-expanded", "true");
  trigger?.setAttribute("data-state", "open");

  focusTrapCleanups.get(dialog)?.();

  // Auto-opening dialogs start on the close button rather than the first
  // form field, so a phone does not throw the keyboard up unprompted.
  // The close button is the last focusable element and keeps Tab trapped.
  const focusableElements = getFocusableElements(content);
  const autoInitialFocus = dialog.hasAttribute("data-dialog-auto")
    ? focusableElements[focusableElements.length - 1]
    : undefined;

  focusTrapCleanups.set(
    dialog,
    trapFocus(content, autoInitialFocus),
  );

  dialog.dispatchEvent(new CustomEvent("dialog:open", { bubbles: true }));
}

export function closeDialog(dialog: Element, reason = "close"): void {
  const trigger = dialog.querySelector(
    "[data-dialog-trigger]",
  ) as HTMLElement | null;
  const overlay = dialog.querySelector(
    "[data-dialog-overlay]",
  ) as HTMLElement | null;
  const content = dialog.querySelector(
    "[data-dialog-content]",
  ) as HTMLElement | null;

  // Skip when already closed or mid-exit-animation, so a second close cannot
  // release the scroll lock twice.
  if (
    !content ||
    content.hidden ||
    content.getAttribute("data-state") === "closed"
  ) {
    return;
  }

  removeModal(dialog);
  if (overlay) hideOverlay(overlay);
  hideOverlay(content);
  unlockScroll();

  trigger?.setAttribute("aria-expanded", "false");
  trigger?.setAttribute("data-state", "closed");

  focusTrapCleanups.get(dialog)?.();
  focusTrapCleanups.delete(dialog);

  const previous = previouslyFocused.get(dialog);
  previouslyFocused.delete(dialog);

  if (previous && previous !== document.body && previous.isConnected) {
    previous.focus();
  } else {
    trigger?.focus();
  }

  dialog.dispatchEvent(
    new CustomEvent("dialog:close", { bubbles: true, detail: { reason } }),
  );
}

// Bound once per session; resolves live dialogs at event time so listeners
// do not accumulate across navigations.
let documentListenersBound = false;

function bindDocumentListeners(): void {
  if (documentListenersBound) return;
  documentListenersBound = true;

  // Close only the topmost open dialog, so nested dialogs unwind one Escape
  // press at a time.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    document.querySelectorAll("[data-dialog]").forEach((dialog) => {
      if (isOpen(dialog) && isTopModal(dialog)) closeDialog(dialog, "escape");
    });
  });
}

export function initDialogs(): void {
  bindDocumentListeners();

  document.querySelectorAll<HTMLElement>("[data-dialog]").forEach((dialog) => {
    if (dialog.hasAttribute("data-initialized")) return;
    dialog.setAttribute("data-initialized", "true");

    const trigger = dialog.querySelector(
      "[data-dialog-trigger]",
    ) as HTMLElement | null;
    const overlay = dialog.querySelector(
      "[data-dialog-overlay]",
    ) as HTMLElement | null;
    const content = dialog.querySelector(
      "[data-dialog-content]",
    ) as HTMLElement | null;
    const closeButtons = dialog.querySelectorAll<HTMLElement>(
      "[data-dialog-close]",
    );
    const title = dialog.querySelector(
      "[data-dialog-title]",
    ) as HTMLElement | null;
    const description = dialog.querySelector(
      "[data-dialog-description]",
    ) as HTMLElement | null;
    const isAuto = dialog.hasAttribute("data-dialog-auto");

    if (!content) return;
    if (!trigger && !isAuto) return;

    if (title && !title.id) {
      title.id = generateId("dialog-title");
    }
    if (description && !description.id) {
      description.id = generateId("dialog-desc");
    }

    if (title?.id) content.setAttribute("aria-labelledby", title.id);
    if (description?.id) {
      content.setAttribute("aria-describedby", description.id);
    }

    if (trigger) {
      trigger.setAttribute("aria-haspopup", "dialog");
      trigger.setAttribute("aria-expanded", "false");
      trigger.setAttribute("data-state", "closed");

      trigger.addEventListener("click", () => openDialog(dialog));
    }

    closeButtons.forEach((button) => {
      button.addEventListener("click", () => closeDialog(dialog, "close"));
    });

    overlay?.addEventListener("click", (event) => {
      if (event.target === overlay) closeDialog(dialog, "overlay");
    });
  });
}
