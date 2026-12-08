// Campaigns → Automations — the rules, shared by the page and the server.
// Sending and the safety checks live in automationServer.ts.

export const AUTOMATION_KEYS = ["REVIEW_REQUEST", "WELCOME", "WIN_BACK"] as const;
export type AutomationKey = (typeof AUTOMATION_KEYS)[number];
export type AutomationChannel = "PUSH" | "WHATSAPP";

/** PushMessage.refType / Message.billKind of an automatic message; ref = the rule key. */
export const AUTOMATION_REF = "AUTOMATION";

export type AutomationRule = {
    key: AutomationKey;
    enabled: boolean;
    channel: AutomationChannel;
    title: string;
    body: string;
    url: string | null;
    couponId: number | null;
    waTemplateKind: string | null;
    updatedAt: string | null;
};

/** What the page shows about each rule — its name, when it fires and the words it starts with. */
export const AUTOMATION_INFO: Record<AutomationKey, { name: string; when: string; urlLabel: string; coupon: boolean; defaults: Pick<AutomationRule, "title" | "body" | "url"> }> = {
    REVIEW_REQUEST: {
        name: "Google review request",
        when: "The day after a sale. Once in 90 days per customer.",
        urlLabel: "Google review link (opens when the customer taps)",
        coupon: false,
        defaults: { title: "How was your visit?", body: "Thank you for shopping with us. A short Google review helps us a lot.", url: null },
    },
    WELCOME: {
        name: "Welcome",
        when: "After a customer's first ever bill. Once per customer.",
        urlLabel: "Page it opens",
        coupon: true,
        defaults: { title: "Welcome!", body: "Thank you for your first purchase with us. See our latest offers in the app.", url: "/shop" },
    },
    WIN_BACK: {
        name: "Win back",
        when: "No bill for 90 days (last bill 90–120 days ago). Once per gap.",
        urlLabel: "Page it opens",
        coupon: true,
        defaults: { title: "We miss you", body: "It has been a while. Come back and see what is new.", url: "/shop" },
    },
};

export const isAutomationKey = (k: string): k is AutomationKey => (AUTOMATION_KEYS as readonly string[]).includes(k);

/** Who a rule would message right now — the dry run on the page and the job's own list. */
export type AutomationPreview = {
    key: AutomationKey;
    /** Customers the event picked (before the checks below). */
    matched: number;
    /** Left out: already got it, opted out, weekly cap, no app / no phone. */
    alreadySent: number;
    optedOut: number;
    capped: number;
    unreachable: number;
    /** Would go now (at most the per-run limit). */
    willSend: number;
    sample: string[];
    /** Why nothing goes now, if so ("Switched off", "Quiet hours", "No approved template"). */
    blocked: string | null;
};
