/**
 * The walk-in 3D shop (repo `abhayapuri-3d`). Client-safe.
 */

/** Where the published 3D versions lie, each in a folder of its own. */
export const SHOP_3D_HOME = "https://3d.networkservice.in";

/**
 * The number of this page's contract with the 3D (`engine.ts`). `shop.json` beside the versions names the
 * version to open for each number (3D repo: `npm run shop:use`), so a new 3D version needs no deploy here.
 * Raise it, with "shopPage" in the 3D repo, only when a new 3D version cannot run in the old page.
 */
export const SHOP_3D_PAGE = 1;
/** How long the named version is kept before asking again. */
export const SHOP_3D_VERSION_SECONDS = 120;

/**
 * The published 3D version to open when `shop.json` cannot be read: one that surely fits this page.
 * App Settings → "3D files folder" can point elsewhere in an emergency (`shop3dFiles`).
 */
export const SHOP_3D_FILES = "https://3d.networkservice.in/0.9.8";

/**
 * The live server that lets customers in the 3D shop see each other (`abhayapuri-3d/live`), as wss://….
 * Null = not on the internet yet: everybody shops alone. A 3D build from this PC uses this PC's own.
 */
export const SHOP_3D_LIVE: string | null = null;
export const SHOP_3D_LIVE_TEST_PORT = 3206;

/** The letters in that folder, fetched together with the page. */
export const SHOP_3D_FONTS = ["michroma-latin-400-normal", "hind-latin-400-normal", "hind-latin-600-normal", "hind-latin-700-normal"];

/** Website page. The customer app's own is `${APP}/3d`. */
export const SHOP_3D_PATH = "/3d";

/** The words customers see on every way in. */
export const SHOP_3D_NAME = "Walk-in Shop";
export const SHOP_3D_INVITE = "Walk into our shop (3D)";

/** While the 3D shop loads. Its own opening (`src/ui.ts` there) says the same, so nothing jumps. */
export const SHOP_3D_WELCOME = {
    title: "Welcome to Abhayapuri",
    text: "Walk around our town, ride a toto, meet the people, then step into our shop and buy real products.",
};

/** The button on a product page; the 3D shop then opens with that product in hand. */
export const SHOP_3D_SEE_IT = "See it in the Walk-in Shop";
export const shop3DAt = (page: string, productId: number) => `${page}?product=${productId}`;

/** Back from the login to the bill they were looking at. */
export const shop3DAtCounter = (page: string) => `${page}?counter=1`;

/**
 * What stands on the shelves, by collection name, in walking order. A product in two
 * collections stands in the first one here, so the narrow collections come before the wide ones.
 */
export const SHOP_3D_SECTIONS: { title: string; collection: string }[] = [
    { title: "Gaming", collection: "Gaming" },
    { title: "Build a PC", collection: "New PC Build" },
    { title: "PC upgrade & repair", collection: "PC Upgrade & Repair" },
    { title: "Mobile & travel", collection: "Mobile & Travel" },
    { title: "TV & entertainment", collection: "TV & Home Entertainment" },
    { title: "Shop & billing", collection: "Billing Counter Setup" },
    { title: "CCTV & security", collection: "CCTV & Security Setup" },
    { title: "Network & Wi-Fi", collection: "Office Network Setup" },
    { title: "Electrical", collection: "Electrical & Fittings" },
    { title: "Office & business", collection: "Office & Business" },
    { title: "Home & family", collection: "Home & Family" },
];
/** Shelf for a product in none of these collections, so nothing published is left out. */
export const SHOP_3D_REST = "More products";

/** The most pieces of one product sent to the 3D shop: a shelf holds no more, and the full stock count stays ours. */
export const SHOP_3D_MAX_PIECES = 24;

/** Photo widths asked from Cloudinary: of everything at the door, in the list, on a shelf nearby, and in the customer's hand. */
export const SHOP_3D_TINY_PHOTO_PX = 240;
export const SHOP_3D_LIST_PHOTO_PX = 400;
export const SHOP_3D_SHELF_PHOTO_PX = 700;
export const SHOP_3D_HAND_PHOTO_PX = 1200;
/** One of the other photos opened large, where small print is read. */
export const SHOP_3D_READ_PHOTO_PX = 2000;
