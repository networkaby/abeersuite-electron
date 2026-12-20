/**
 * Central registry of marketing imagery used across the storefront homepage.
 *
 * The banners are only the starting set: once Customize Home is saved, the live
 * ones come from the database. Say only what the shop really sells and does.
 *
 * Image hosts in use:
 *   - /public/banners  → hero and promo banners (our own shop and product photos)
 *   - images.pexels.com  → category tiles (direct CDN; free to use per Pexels license)
 *   - cdn.simpleicons.org  → brand logos (electronics manufacturers)
 */

export type HeroSlide = {
    id: string;
    eyebrow: string;
    title: string;
    subtitle: string;
    imageUrl: string;
    imageAlt: string;
    ctaLabel: string;
    ctaHref: string;
    accent: "primary" | "violet" | "emerald" | "amber";
};

export type PromoBanner = {
    id: string;
    eyebrow: string;
    title: string;
    subtitle?: string;
    imageUrl: string;
    imageAlt: string;
    ctaLabel: string;
    ctaHref: string;
    height?: "sm" | "md" | "lg";
};

/**
 * The store home page's one true <h1>.
 *
 * The hero slides used to carry the h1 — three of them, one per slide, rotating
 * on a timer. That gave the page three competing top-level headings, none of
 * which said what the business actually is: a screen reader announced a
 * different page title depending on when it arrived, and a crawler got a
 * discount offer where the site's identity belongs.
 *
 * So the slides are h2 now (they are promotions, not the page subject) and this
 * is the heading. It is visually hidden because the wordmark and the hero
 * already carry the brand visually — the text exists for readers and crawlers
 * that need the structure spelled out. Edit the string here to change it.
 */
export const STORE_PAGE_HEADING =
    "Buy computers, CCTV systems and office supplies online — Network Service";

/** Auto-rotating top hero. Three slides keep load light and message fresh. */
/**
 * A banner / slide link as the shop should follow it. Old same-page anchors
 * ("#catalog", "#cat-<name>") only worked while the Home layout also carried
 * the Full catalogue section, and saved Customize Home slides still hold them —
 * so they open /shop instead. "#cat-<name>" becomes a SEARCH, not a category
 * filter: slide names are free text ("Laptops") and an exact category filter on
 * a name that is not a real category shows an empty shop. Anything else is kept.
 */
export function shopHref(href: string): string {
    if (href === "#catalog") return "/shop";
    if (href.startsWith("#cat-")) return `/shop?q=${href.slice(5)}`;
    return href;
}

export const HERO_SLIDES: HeroSlide[] = [
    {
        id: "laptops",
        eyebrow: "Laptop care",
        title: "Make your old laptop fast again",
        subtitle: "RAM, SSDs and adapters, with GST invoice.",
        imageUrl: "/banners/laptop-care.webp",
        imageAlt: "Network Service technician repairing an open laptop",
        ctaLabel: "Shop upgrades",
        ctaHref: "/shop?collection=PC%20Upgrade%20%26%20Repair",
        accent: "primary",
    },
    {
        id: "cctv",
        eyebrow: "Home & shop security",
        title: "CP PLUS CCTV for home and shop",
        subtitle: "Cameras, power supplies and fittings. Installation in and around Abhayapuri.",
        imageUrl: "/banners/cctv.webp",
        imageAlt: "CP PLUS bullet and dome CCTV cameras",
        ctaLabel: "Shop CCTV",
        ctaHref: "/shop?collection=CCTV%20%26%20Security%20Setup",
        accent: "violet",
    },
    {
        id: "components",
        eyebrow: "PC build & upgrade",
        title: "Build or upgrade your PC",
        subtitle: "Motherboards, RAM, SSDs and power supplies, sent from our Abhayapuri store.",
        imageUrl: "/banners/pc-build.webp",
        imageAlt: "Motherboard, RAM module and SSD",
        ctaLabel: "Shop PC parts",
        ctaHref: "/shop?collection=New%20PC%20Build",
        accent: "emerald",
    },
];

/**
 * Per-category showcase imagery. Looked up by category name from Prisma —
 * unknown categories fall back to the product's own imageUrl.
 */
export const CATEGORY_IMAGES: Record<string, { imageUrl: string; imageAlt: string }> = {
    Laptops: {
        imageUrl:
            "https://images.pexels.com/photos/7514838/pexels-photo-7514838.jpeg?auto=compress&cs=tinysrgb&w=800",
        imageAlt: "Sleek silver laptop on a clean white surface",
    },
    Desktops: {
        imageUrl:
            "https://images.pexels.com/photos/256264/pexels-photo-256264.jpeg?auto=compress&cs=tinysrgb&w=800",
        imageAlt: "RGB-lit gaming desktop tower",
    },
    Printers: {
        imageUrl:
            "https://images.pexels.com/photos/1714208/pexels-photo-1714208.jpeg?auto=compress&cs=tinysrgb&w=800",
        imageAlt: "Modern office printer printing a document",
    },
    "CCTV & Security": {
        imageUrl:
            "https://images.pexels.com/photos/2582937/pexels-photo-2582937.jpeg?auto=compress&cs=tinysrgb&w=800",
        imageAlt: "Outdoor CCTV camera on a building corner",
    },
    Components: {
        imageUrl:
            "https://images.pexels.com/photos/777001/pexels-photo-777001.jpeg?auto=compress&cs=tinysrgb&w=800",
        imageAlt: "PC components on a workbench",
    },
    Monitors: {
        imageUrl:
            "https://images.pexels.com/photos/265087/pexels-photo-265087.jpeg?auto=compress&cs=tinysrgb&w=800",
        imageAlt: "Curved monitor on a tidy work desk",
    },
    Networking: {
        imageUrl:
            "https://images.pexels.com/photos/159304/network-cable-ethernet-computer-159304.jpeg?auto=compress&cs=tinysrgb&w=800",
        imageAlt: "Ethernet cables plugged into a network switch",
    },
};

/** Top 2-up promo strip, shown above the trending row. */
export const PROMO_BANNERS_TOP: PromoBanner[] = [
    {
        id: "office-bundle",
        eyebrow: "For business",
        title: "Office supplies in one place",
        subtitle: "Ink, toner, copier paper, keyboards and mice, with GST invoice.",
        imageUrl: "/banners/office.webp",
        imageAlt: "Shelves of computer accessories at the Network Service store",
        ctaLabel: "Shop office",
        ctaHref: "/shop?collection=Office%20%26%20Business",
        height: "md",
    },
    {
        id: "build-day",
        eyebrow: "In stock",
        title: "PC parts for every repair",
        subtitle: "RAM, SSDs, SMPS and motherboards.",
        imageUrl: "/banners/pc-parts.webp",
        imageAlt: "Hard drive being fitted at the Network Service repair bench",
        ctaLabel: "Shop parts",
        ctaHref: "/shop?collection=PC%20Upgrade%20%26%20Repair",
        height: "md",
    },
];

/** Bottom 3-up promo strip, shown above the deals row. */
export const PROMO_BANNERS_BOTTOM: PromoBanner[] = [
    {
        id: "monitor-sale",
        eyebrow: "Display week",
        title: "Bigger screens, sharper work",
        imageUrl: "/banners/monitors.webp",
        imageAlt: "MSI 22-inch Full HD monitor",
        ctaLabel: "Shop monitors",
        ctaHref: "/shop?q=monitor",
        height: "sm",
    },
    {
        id: "print-smarter",
        eyebrow: "Print smarter",
        title: "Ink & toner, ready to ship",
        imageUrl: "/banners/ink-toner.webp",
        imageAlt: "Epson ink bottles in black, cyan, magenta and yellow",
        ctaLabel: "Shop ink",
        ctaHref: "/shop?category=Ink",
        height: "sm",
    },
    {
        id: "storage-upgrade",
        eyebrow: "Storage upgrade",
        title: "Faster boot, more space",
        imageUrl: "/banners/storage.webp",
        imageAlt: "SCUDA and MSI 2.5-inch SATA SSDs",
        ctaLabel: "Shop storage",
        ctaHref: "/shop?q=ssd",
        height: "sm",
    },
];

/**
 * Plain-language description of who we are and what this app does.
 *
 * Rendered small and quiet in the shop footer, not as a mid-page section — a
 * customer on a storefront does not need it explained at them. It still has to
 * exist on the home page, because Google's brand verification requires the home
 * page to describe the app's functionality and link the privacy policy; a
 * footer satisfies that, prominence is not part of the rule.
 *
 * Keep `signInNote` truthful — we request only the default `profile` + `email`
 * scopes, and the privacy policy says the same thing in more detail.
 */
export type AboutApp = {
    title: string;
    /** Who we are and what the app is for. */
    paragraphs: string[];
    /** What a signed-in customer can actually do here. */
    capabilities: { title: string; body: string }[];
    /** Exactly what Google sign-in gives us. Must match the scopes we request. */
    signInNote: string;
};

export const ABOUT_APP: AboutApp = {
    title: "About Network Service",
    paragraphs: [
        "Network Service is a computer hardware retail and repair business in Abhayapuri, District Bongaigaon, Assam. We sell laptops, desktops, printers, CCTV kits, monitors and PC components, and we service and repair the hardware we sell.",
        "This website is our online storefront and customer portal. It lets our customers buy hardware with a GST invoice, follow the progress of a repair they have given us, and look back at their own orders, invoices and warranties in one place.",
    ],
    capabilities: [
        {
            title: "Shop with GST invoice",
            body: "Browse our catalogue, pay securely in Indian Rupees, and get a proper GST invoice for every purchase.",
        },
        {
            title: "Track your repairs",
            body: "See the live status of any device you have given us for service, without calling the shop.",
        },
        {
            title: "Your records in one place",
            body: "Every order, invoice and warranty tied to your account, available whenever you sign in.",
        },
    ],
    signInNote:
        "You can sign in with a one-time code sent to your mobile or email, with a password, or with your Google account. If you choose Google, we receive only your name, email address and profile picture — enough to create your customer account and sign you in. We never see your Google password, and we do not read your contacts, Drive, Gmail or any other Google data.",
};
