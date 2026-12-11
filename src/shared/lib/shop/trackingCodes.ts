/**
 * Storefront tracking codes (Settings → Tracking Codes), stored on
 * OrgDefaults.trackingCodesJson. Client-safe: the settings form and the shop
 * share this shape; the cached server loader lives in trackingCodes.server.ts.
 */

export type TrackingCodes = {
    ga4Enabled: boolean;
    ga4Id: string;
    gtmEnabled: boolean;
    gtmId: string;
    metaPixelEnabled: boolean;
    metaPixelId: string;
    tiktokPixelEnabled: boolean;
    tiktokPixelId: string;
    clarityEnabled: boolean;
    /** Microsoft Clarity project id — lower-case letters and digits. */
    clarityId: string;
    /** Site-ownership tokens: the `content` of each service's verification <meta> tag. Blank = no tag. */
    verifyGoogle: string;
    verifyBing: string;
    verifyMeta: string;
    verifyPinterest: string;
    customEnabled: boolean;
    /** Raw HTML appended to <head> — scripts in it run. */
    customHead: string;
    /** Raw HTML appended to the end of <body>. */
    customBody: string;
};

export const DEFAULT_TRACKING_CODES: TrackingCodes = {
    ga4Enabled: false,
    ga4Id: "",
    gtmEnabled: false,
    gtmId: "",
    metaPixelEnabled: false,
    metaPixelId: "",
    tiktokPixelEnabled: false,
    tiktokPixelId: "",
    clarityEnabled: false,
    clarityId: "",
    verifyGoogle: "",
    verifyBing: "",
    verifyMeta: "",
    verifyPinterest: "",
    customEnabled: false,
    customHead: "",
    customBody: "",
};

/** What each id box accepts — ids go into inline script, so nothing else may pass. */
export const TRACKING_ID_PATTERNS = {
    ga4Id: /^G-[A-Z0-9]{4,20}$/,
    gtmId: /^GTM-[A-Z0-9]{4,12}$/,
    metaPixelId: /^\d{6,20}$/,
    tiktokPixelId: /^[A-Z0-9]{8,30}$/,
} as const;

/**
 * Case-sensitive boxes (never upper-cased): Clarity's id and the verification
 * tokens. Tokens go into an HTML attribute, Clarity's id into inline script, so
 * nothing outside these shapes may pass.
 */
export const TRACKING_TOKEN_PATTERNS = {
    clarityId: /^[a-z0-9]{8,12}$/,
    verifyGoogle: /^[A-Za-z0-9_-]{20,100}$/,
    verifyBing: /^[A-Za-z0-9]{20,64}$/,
    verifyMeta: /^[A-Za-z0-9]{20,64}$/,
    verifyPinterest: /^[A-Za-z0-9]{20,64}$/,
} as const;

/** Owners paste either the token or the whole `<meta … content="TOKEN" />` line — keep the token. */
export function extractTokenValue(raw: string): string {
    const v = raw.trim();
    const m = /content\s*=\s*["']([^"']+)["']/i.exec(v);
    return (m ? m[1] : v).trim();
}

/** Tolerant read of the stored JSON — unknown keys dropped, bad ids blanked. */
export function normalizeTrackingCodes(raw: unknown): TrackingCodes {
    const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const bool = (k: keyof TrackingCodes) => r[k] === true;
    const str = (k: keyof TrackingCodes) => (typeof r[k] === "string" ? (r[k] as string) : "");
    const id = (k: keyof typeof TRACKING_ID_PATTERNS) => {
        const v = str(k).trim().toUpperCase();
        return TRACKING_ID_PATTERNS[k].test(v) ? v : "";
    };
    const token = (k: keyof typeof TRACKING_TOKEN_PATTERNS) => {
        const v = extractTokenValue(str(k));
        return TRACKING_TOKEN_PATTERNS[k].test(v) ? v : "";
    };
    return {
        ga4Enabled: bool("ga4Enabled"),
        ga4Id: id("ga4Id"),
        gtmEnabled: bool("gtmEnabled"),
        gtmId: id("gtmId"),
        metaPixelEnabled: bool("metaPixelEnabled"),
        metaPixelId: id("metaPixelId"),
        tiktokPixelEnabled: bool("tiktokPixelEnabled"),
        tiktokPixelId: id("tiktokPixelId"),
        clarityEnabled: bool("clarityEnabled"),
        clarityId: token("clarityId"),
        verifyGoogle: token("verifyGoogle"),
        verifyBing: token("verifyBing"),
        verifyMeta: token("verifyMeta"),
        verifyPinterest: token("verifyPinterest"),
        customEnabled: bool("customEnabled"),
        customHead: str("customHead"),
        customBody: str("customBody"),
    };
}

type TrackWindow = Window & {
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
    ttq?: { track: (event: string, data: unknown) => void };
    dataLayer?: unknown[];
};

/**
 * Tell every loaded tracker a shop order was placed. Safe to call when no
 * tracker is set up — each call is skipped unless its script is on the page.
 */
export function trackPurchase(orderId: number, value: number, currency = "INR"): void {
    if (typeof window === "undefined") return;
    const w = window as TrackWindow;
    try {
        w.gtag?.("event", "purchase", { transaction_id: String(orderId), value, currency });
        w.fbq?.("track", "Purchase", { value, currency });
        w.ttq?.track("CompletePayment", { value, currency });
        w.dataLayer?.push({ event: "purchase", ecommerce: { transaction_id: String(orderId), value, currency } });
    } catch {
        // A tracker's own error must never break checkout.
    }
}

/** localStorage: the signed-in customer's number, GA4's User ID (StorefrontTracking reads it). */
export const GA_USER_KEY = "ga-uid";
/** localStorage: set once the customer app has sent `app_first_open` on this phone. */
export const FIRST_OPEN_KEY = "ga-app-first-open";

/** How a customer signed in — GA4's `method` on `login` / `sign_up`. */
export type SignInMethod = "otp_mobile" | "otp_email" | "google" | "password";

/** Forget the User ID — every sign-out (signOutTo), so the next person on this
 *  phone is not counted as the last one. */
export function forgetTrackedUser(): void {
    try {
        localStorage.removeItem(GA_USER_KEY);
    } catch {
        // Storage blocked — nothing was remembered either.
    }
}

/**
 * After a customer sign-in, before leaving the page: remember the customer's
 * number as GA4's User ID and send `login` (or `sign_up` for a new account),
 * then call `next`. Waits for GA4 to confirm, at most ~1 s, so the event is not
 * lost to the page change; with no tracker set up it goes straight on.
 */
export async function trackSignIn(method: SignInMethod, isNew: boolean, next: () => void): Promise<void> {
    const w = window as TrackWindow;
    if (!w.gtag && !w.dataLayer) return next();
    let done = false;
    const go = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        next();
    };
    const timer = setTimeout(go, 1200);
    try {
        // The session cookie is set by now; read the customer's number once.
        const res = await fetch("/api/auth/session", { cache: "no-store" });
        const user = res.ok ? ((await res.json()) as { user?: { id?: string | number; kind?: string } }).user : undefined;
        const uid = user?.kind === "customer" && user.id != null ? String(user.id) : null;
        if (uid) {
            try { localStorage.setItem(GA_USER_KEY, uid); } catch { /* storage blocked */ }
            w.gtag?.("set", { user_id: uid });
        }
        const event = isNew ? "sign_up" : "login";
        w.gtag?.("event", event, { method, event_callback: go, event_timeout: 1000 });
        w.dataLayer?.push({ event, method, ...(uid ? { user_id: uid } : {}) });
        if (!w.gtag) go();
    } catch {
        go();
    }
}
