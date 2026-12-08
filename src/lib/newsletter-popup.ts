/**
 * Cookie-free preferences for the newsletter pop-up.
 *
 * We store two timestamps in localStorage (dismissed until / subscribed until)
 * and a per-tab "seen" flag in sessionStorage. No cookie, identifier or email
 * address is written. If storage is blocked or unavailable, the pop-up stays
 * hidden rather than nagging the reader on every page.
 */

const DISMISSED_KEY = "gb_newsletter_popup_dismissed_until";
const SUBSCRIBED_KEY = "gb_newsletter_popup_subscribed_until";
const SEEN_KEY = "gb_newsletter_popup_seen";

/** How long a dismissal suppresses the pop-up. */
export const NEWSLETTER_POPUP_DISMISS_DAYS = 30;

/** How long a subscription (or "already subscribed") suppresses it. */
export const NEWSLETTER_POPUP_SUBSCRIBED_DAYS = 365;

type StorageKind = "local" | "session";

function getStorage(kind: StorageKind): Storage | null {
    if (typeof window === "undefined") return null;

    try {
        const storage =
            kind === "local" ? window.localStorage : window.sessionStorage;
        const probe = "__gb_newsletter_probe__";
        storage.setItem(probe, "1");
        storage.removeItem(probe);
        return storage;
    } catch {
        return null;
    }
}

function nowPlusDays(days: number): number {
    return Date.now() + days * 24 * 60 * 60 * 1000;
}

function readTimestamp(storage: Storage, key: string): number {
    const raw = storage.getItem(key);
    if (!raw) return 0;

    const value = Number.parseInt(raw, 10);
    return Number.isFinite(value) ? value : 0;
}

function isActive(storage: Storage | null, key: string): boolean {
    if (!storage) return false;
    return readTimestamp(storage, key) > Date.now();
}

export function isNewsletterPopupDismissed(): boolean {
    return isActive(getStorage("local"), DISMISSED_KEY);
}

export function isNewsletterSubscribed(): boolean {
    return isActive(getStorage("local"), SUBSCRIBED_KEY);
}

export function hasSeenNewsletterPopupThisSession(): boolean {
    const storage = getStorage("session");
    return storage?.getItem(SEEN_KEY) === "1";
}

/**
 * Whether the pop-up may be shown. Callers still need to check whether the
 * reader is logged in and whether another dialog is open.
 */
export function shouldShowNewsletterPopup(): boolean {
    const local = getStorage("local");
    const session = getStorage("session");

    // If either store is unavailable, stay quiet rather than showing the
    // pop-up on every navigation.
    if (!local || !session) return false;

    if (isActive(local, DISMISSED_KEY)) return false;
    if (isActive(local, SUBSCRIBED_KEY)) return false;
    if (session.getItem(SEEN_KEY) === "1") return false;

    return true;
}

/** Remember that this tab has already shown the pop-up. */
export function markNewsletterPopupSeen(): void {
    const storage = getStorage("session");
    try {
        storage?.setItem(SEEN_KEY, "1");
    } catch {
        // Storage can become unavailable mid-session; the pop-up still works.
    }
}

/** Suppress the pop-up for 30 days after a dismissal. */
export function markNewsletterPopupDismissed(): void {
    const storage = getStorage("local");
    try {
        storage?.setItem(
            DISMISSED_KEY,
            String(nowPlusDays(NEWSLETTER_POPUP_DISMISS_DAYS)),
        );
    } catch {
        // Ignore storage failures.
    }
}

/**
 * Suppress the pop-up after a successful sign-up, whether it came from the
 * pop-up or the footer form.
 */
export function markNewsletterSubscribed(): void {
    const storage = getStorage("local");
    try {
        storage?.setItem(
            SUBSCRIBED_KEY,
            String(nowPlusDays(NEWSLETTER_POPUP_SUBSCRIBED_DAYS)),
        );
        storage?.removeItem(DISMISSED_KEY);
    } catch {
        // Ignore storage failures.
    }
}
