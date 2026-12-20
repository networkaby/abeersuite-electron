/**
 * Every outside program that calls into the app — Settings → Incoming API.
 * Plain data, shared by the server check (incomingApi.ts) and the page.
 */

export type IncomingId = "SOCIAL_POST" | "COWORK" | "PRODUCT_COPY" | "PRICE_WATCH" | "SHOP_ADS" | "CRON" | "CALLS" | "SHIPROCKET" | "SHIPWAY" | "META_WA_VERIFY" | "META_WA_APP";

/** The page's sections, in this order; each card names its own. */
export const INCOMING_GROUPS = [
    { id: "SOCIAL", label: "Social media & Google", about: "Claude makes posts for every channel and answers Google reviews — each with its own key." },
    { id: "PRODUCTS", label: "Shop products", about: "Claude prepares product pages, watches prices and makes shop ads." },
    { id: "WHATSAPP", label: "WhatsApp", about: "Meta's webhook for incoming WhatsApp messages." },
    { id: "DELIVERY", label: "Delivery", about: "Courier companies tell us when a parcel moves." },
    { id: "SYSTEM", label: "Timers & phone system", about: "Timed jobs and the call log." },
] as const;
export type IncomingGroup = (typeof INCOMING_GROUPS)[number]["id"];

export type IncomingDef = {
    label: string;
    group: IncomingGroup;
    /** Who calls, and what for — shown on the page. */
    about: string;
    /** Where the other program must put it. */
    howSent: string;
    /** The .env / Vercel name for this secret — used when the page has none (the page wins). */
    envVar: string | null;
    /** We make the key ("Make new key"), or it comes from the other side (Meta's app secret) and is pasted. */
    canGenerate: boolean;
    /** The doors this caller knocks on. */
    paths: string[];
};

export const INCOMING_APIS: Record<IncomingId, IncomingDef> = {
    // Its own key since 2026-11-30 (owner: "post to any social media, any type of
    // post from Claude") — until then posts rode on the review-reply key.
    SOCIAL_POST: {
        label: "Claude — Social posts",
        group: "SOCIAL",
        about: "Claude (the /social-post skill) makes posts for every channel on Campaigns — Facebook feed / story / reel, Instagram feed / carousel / story / reel, Google Business, WhatsApp Channel and Status: text per channel, photos or MP4, time. Posts follow the settings below; it changes only its own posts, and only before any channel has them.",
        howSent: "Header  x-api-key: <key>",
        envVar: "SOCIAL_POST_API_KEY",
        canGenerate: true,
        paths: [
            "GET /api/agent/posts",
            "POST /api/agent/posts",
            "PATCH /api/agent/posts/{id}",
            "DELETE /api/agent/posts/{id}",
            "POST /api/agent/posts/{id}/photos",
            "POST /api/agent/posts/{id}/photos/fit",
        ],
    },
    COWORK: {
        label: "Claude — Google review replies",
        group: "SOCIAL",
        about: "Claude (the /review-reply skill) reads Google reviews and writes the shop's reply, following the settings below; 1–2 star reviews are always saved as Draft for staff to check.",
        howSent: "Header  x-api-key: <key>",
        envVar: "COWORK_API_KEY",
        canGenerate: true,
        paths: ["GET /api/agent/reviews", "POST /api/agent/reviews/{id}/reply"],
    },
    // Its own key (owner, 2026-11-07: "dont mix all"): a product-copy key can
    // neither reply to reviews nor post, and is switched off on its own.
    PRODUCT_COPY: {
        label: "Claude — Product copy",
        group: "PRODUCTS",
        about: "Claude (Cowork / chat, the /product-copy skill) reads products waiting for shop copy and sends Verified copy. The server re-reads Claude's pages and checks every fact; the copy goes into the product's draft for staff — it never changes the live product or publishes.",
        howSent: "Header  x-api-key: <key>",
        envVar: "PRODUCT_COPY_API_KEY",
        canGenerate: true,
        paths: [
            "GET /api/agent/products",
            "GET /api/agent/products/{id}",
            "POST /api/agent/products/{id}/copy",
            "POST /api/agent/products/{id}/notes",
            "POST /api/agent/products/{id}/compatibility",
            "POST /api/agent/products/{id}/barcode",
            "POST /api/agent/read-page",
            // Product prep (the /product-prep and /product-recheck skills) — same key.
            "GET /api/agent/prep/{id}",
            "POST /api/agent/prep/{id}/run",
            "POST /api/agent/prep/{id}/part1",
            "POST /api/agent/prep/{id}/part2",
            "POST /api/agent/prep/{id}/part3",
            "POST /api/agent/prep/{id}/part4",
            "POST /api/agent/prep/{id}/part5",
        ],
    },
    // Its own key too (owner: "dont mix all") — read only, it can change nothing.
    PRICE_WATCH: {
        label: "Claude — Price watch",
        group: "PRODUCTS",
        about: "Claude (the /price-watch skill, by hand or on a schedule) reads our shop price, MRP and stock — and the last purchase cost only when asked — then compares them with Amazon.in, Flipkart and the maker and writes the report itself. Read only: it never changes a price.",
        howSent: "Header  x-api-key: <key>",
        envVar: "PRICE_WATCH_API_KEY",
        canGenerate: true,
        paths: ["GET /api/agent/prices"],
    },
    // Its own key too (owner 2026-12-06, "dont mix all"). Ads are one list on
    // OrgDefaults.storefrontAdsJson; Claude marks its own (`byClaude`) and may
    // change only those.
    SHOP_ADS: {
        label: "Claude — Shop ads",
        group: "PRODUCTS",
        about: "Claude (the /shop-ad skill) makes ads for the online shop on Campaigns → Shop Ads — product ads drawn from the catalogue, or its own artwork at the standard sizes. Ads follow the mode below; it changes or deletes only its own ads, never staff's.",
        howSent: "Header  x-api-key: <key>",
        envVar: "SHOP_ADS_API_KEY",
        canGenerate: true,
        paths: ["GET /api/agent/ads", "POST /api/agent/ads", "PATCH /api/agent/ads/{id}", "DELETE /api/agent/ads/{id}", "POST /api/agent/ads/{id}/image"],
    },
    CRON: {
        label: "cron-job.org (timed jobs)",
        group: "SYSTEM",
        about: "Wakes the app for due reminders, email reminders, posts, Google reviews and the backup check. Vercel's own nightly backup still sends the CRON_SECRET env var, which keeps working.",
        howSent: "Header  Authorization: Bearer <key>",
        envVar: "CRON_SECRET",
        canGenerate: true,
        paths: ["GET /api/cron/communications", "GET /api/cron/due-reminders", "GET /api/cron/email-reminders", "GET /api/cron/backup-due", "GET /api/cron/backup"],
    },
    CALLS: {
        label: "Phone system (call log)",
        group: "SYSTEM",
        about: "The PBX pushes every call record to CRM → Call Log.",
        howSent: "Header  x-api-key: <key>",
        envVar: "CALLS_API_KEY",
        canGenerate: true,
        paths: ["POST /api/calls"],
    },
    SHIPROCKET: {
        label: "Shiprocket (delivery updates)",
        group: "DELIVERY",
        about: "Shiprocket tells us when a parcel moves. In Shiprocket: Settings → Webhooks, token type x-api-key.",
        howSent: "Header  x-api-key: <key>",
        envVar: "SHIPROCKET_WEBHOOK_TOKEN",
        canGenerate: true,
        paths: ["POST /api/shop/delivery-updates"],
    },
    SHIPWAY: {
        label: "Shipway (delivery updates)",
        group: "DELIVERY",
        about: "Shipway tells us when a parcel moves. Its webhook form takes only a URL, so add ?token=<key> to the URL in Shipway → Track → Tracking Webhooks.",
        howSent: "URL  …/api/shop/shipway-updates?token=<key>",
        envVar: "SHIPWAY_WEBHOOK_TOKEN",
        canGenerate: true,
        paths: ["POST /api/shop/shipway-updates"],
    },
    META_WA_VERIFY: {
        label: "WhatsApp webhook — verify token",
        group: "WHATSAPP",
        about: "Any word you choose; type the same into Meta's webhook form. Meta checks it once when the webhook is set up.",
        howSent: "Meta sends it as hub.verify_token",
        envVar: "META_WA_VERIFY_TOKEN",
        canGenerate: true,
        paths: ["GET /api/whatsapp/webhook"],
    },
    META_WA_APP: {
        label: "WhatsApp webhook — app secret",
        group: "WHATSAPP",
        about: "Meta app → Settings → Basic → App secret. Meta signs every message with it; WhatsApp Connect uses it too. Comes from Meta — paste it, never make one.",
        howSent: "Meta signs each call (X-Hub-Signature-256)",
        envVar: "META_WA_APP_SECRET",
        canGenerate: false,
        paths: ["POST /api/whatsapp/webhook"],
    },
};

/** Review reply mode: DRAFT waits for staff; POST goes live (except 1–2 stars). Saved on COWORK. */
export type GoogleReplyMode = "DRAFT" | "POST";
export const googleReplyMode = (s: Record<string, unknown>): GoogleReplyMode => (s.replyMode === "POST" ? "POST" : "DRAFT");

/** Claude's posts: DRAFT waits for staff to check and schedule; SCHEDULE lets its times stand, and the post goes out by itself. Saved on SOCIAL_POST. */
export type SocialPostMode = "DRAFT" | "SCHEDULE";
export const socialPostMode = (s: Record<string, unknown>): SocialPostMode => (s.postMode === "SCHEDULE" ? "SCHEDULE" : "DRAFT");

/** Claude's shop ads: DRAFT saves them switched off for staff to check and turn on; LIVE lets Claude switch its own ads on. Saved on SHOP_ADS. */
export type ShopAdsMode = "DRAFT" | "LIVE";
export const shopAdsMode = (s: Record<string, unknown>): ShopAdsMode => (s.adsMode === "LIVE" ? "LIVE" : "DRAFT");
