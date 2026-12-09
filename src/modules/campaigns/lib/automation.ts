// Campaigns → Automations — the rules, shared by the page and the server.
// Sending and the safety checks live in automationServer.ts.

export const AUTOMATION_KEYS = ["REVIEW_REQUEST", "WELCOME", "WIN_BACK", "ABANDONED_CART", "WARRANTY_DUE", "FESTIVAL", "BIRTHDAY"] as const;
export type AutomationKey = (typeof AUTOMATION_KEYS)[number];
export type AutomationChannel = "PUSH" | "WHATSAPP" | "EMAIL";
export const AUTOMATION_CHANNELS: { value: AutomationChannel; label: string }[] = [
    { value: "PUSH", label: "App notification" },
    { value: "WHATSAPP", label: "WhatsApp (approved template)" },
    { value: "EMAIL", label: "Email (template)" },
];

/** Most steps one rule may have. */
export const AUTOMATION_MAX_STEPS = 5;

/** PushMessage.refType / Message.billKind of an automatic message; ref = the rule key. */
export const AUTOMATION_REF = "AUTOMATION";

/** One message of a rule. `id` null = new, not saved yet. */
export type AutomationStep = {
    id: number | null;
    afterHours: number;
    channel: AutomationChannel;
    title: string;
    body: string;
    url: string | null;
    couponId: number | null;
    waTemplateKind: string | null;
    emailTemplateKind: string | null;
};

/** FESTIVAL only: a festival and its date ("YYYY-MM-DD", India). */
export type Festival = { name: string; date: string };

export type AutomationRule = {
    key: AutomationKey;
    enabled: boolean;
    /** A saved Audience the rule is narrowed to; null = everyone. */
    audienceId: number | null;
    festivals: Festival[];
    steps: AutomationStep[];
    updatedAt: string | null;
};

type Info = {
    name: string;
    /** Steps may go BEFORE the event (a warranty's end), stored as negative hours. */
    before?: boolean;
    /** When the event happens — the clock every step's "after" counts from. */
    when: string;
    from: string;
    urlLabel: string;
    defaults: Omit<AutomationStep, "id">[];
};

const step = (afterHours: number, title: string, body: string, url: string | null, channel: AutomationChannel = "PUSH"): Omit<AutomationStep, "id"> => ({
    afterHours,
    channel,
    title,
    body,
    url,
    couponId: null,
    waTemplateKind: null,
    emailTemplateKind: channel === "EMAIL" ? "CART_ABANDONED" : null,
});

/** What the page shows about each rule, and the steps a never-saved rule starts with. */
export const AUTOMATION_INFO: Record<AutomationKey, Info> = {
    REVIEW_REQUEST: {
        name: "Google review request",
        when: "After a sale. Once in 90 days per customer.",
        from: "the bill date (start of that day)",
        urlLabel: "Google review link (opens when the customer taps)",
        defaults: [step(24, "How was your visit?", "Thank you for shopping with us. A short Google review helps us a lot.", null)],
    },
    WELCOME: {
        name: "Welcome",
        when: "After a customer's first ever bill. Once per customer.",
        from: "the first bill date",
        urlLabel: "Page it opens",
        defaults: [step(0, "Welcome!", "Thank you for your first purchase with us. See our latest offers in the app.", "/shop")],
    },
    WIN_BACK: {
        name: "Win back",
        when: "No bill for 90 days (last bill 90–120 days ago). Once per gap.",
        from: "the day the customer reaches 90 days without a bill",
        urlLabel: "Page it opens",
        defaults: [step(0, "We miss you", "It has been a while. Come back and see what is new.", "/shop")],
    },
    ABANDONED_CART: {
        name: "Abandoned cart",
        when: "A signed-in customer leaves items in the shop / app cart. Stops when the cart is ordered or emptied; a changed cart starts again. Carts older than 7 days are left alone.",
        from: "the last change to the cart",
        urlLabel: "Page it opens",
        defaults: [
            step(2, "Your cart is waiting", "You left something in your cart. Tap to finish your order.", "/shop/cart"),
            step(24, "", "", null, "EMAIL"),
        ],
    },
    WARRANTY_DUE: {
        name: "Service / warranty due",
        when: "A product a customer bought from us nears the end of its warranty (bill date + warranty days). Once per item. Write {item} for the product's name.",
        from: "the warranty's last day",
        before: true,
        urlLabel: "Page it opens",
        defaults: [step(-7 * 24, "Warranty ending soon", "The warranty on your {item} ends in a week. Visit us for a free check-up before it ends.", "/shop")],
    },
    BIRTHDAY: {
        name: "Birthday coupon",
        when: "On a customer's birthday (saved on the contact page or by the customer on My Profile). Once a year. 29 Feb counts as 28 Feb in other years. Write {customer} for the name.",
        from: "the birthday (start of the day)",
        before: true,
        urlLabel: "Page it opens",
        defaults: [step(10, "Happy birthday, {customer}!", "Wishing you a wonderful year. Here is a small treat from us.", "/portal/coupons")],
    },
    FESTIVAL: {
        name: "Festival greeting",
        when: "On each festival in the list below, to every customer (or the picked audience). Once per customer per festival. Write {festival} for its name.",
        from: "the festival day (start of the day)",
        urlLabel: "Page it opens",
        defaults: [step(10, "Happy {festival}!", "Warm wishes on {festival} from all of us.", "/shop")],
    },
};

/** The rules not built yet — shown as tabs marked Coming soon. */
export const AUTOMATION_PLANNED: { name: string; when: string }[] = [];

export const isAutomationKey = (k: string): k is AutomationKey => (AUTOMATION_KEYS as readonly string[]).includes(k);

/** "2 hours", "1 day", "3 days 4 hours" — a step's wait in words. */
export function afterLabel(hours: number): string {
    if (hours === 0) return "Right away";
    const abs = Math.abs(hours);
    const d = Math.floor(abs / 24);
    const h = abs % 24;
    const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? "" : "s"}` : "");
    return [part(d, "day"), part(h, "hour")].filter(Boolean).join(" ") + (hours < 0 ? " before" : " after");
}

/** Who one step would message right now — the dry run on the page and the job's own list. */
export type AutomationPreview = {
    key: AutomationKey;
    stepId: number | null;
    /** Events whose time for this step has come (before the checks below). */
    matched: number;
    /** Left out: already got it, opted out, weekly cap, can't be reached on the channel. */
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
