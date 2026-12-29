import { SHOP_3D_FILES, SHOP_3D_HOME } from "@/shared/lib/constants/shop3d";

/**
 * The contract with the 3D build (`abhayapuri-3d/src/types.ts` — keep the two the
 * same). The 3D side draws and walks; products, prices and the cart stay here.
 */

export type PackSide = "front" | "back" | "left" | "right" | "top" | "bottom";
/** The product's own box, from the photos the shop already has. */
export type Pack3D = {
    /** A carton. Else a pouch, card or the bare product: one flat picture, never piled up. */
    box: boolean;
    /** `tiny` is there from the start, `small` comes when the customer is near the shelf, `url` is for the hand. Corners: 0-1 shares of the photo, top-left first, clockwise as the print reads. Null = nobody marked them: cut out of its plain background. */
    faces: Partial<Record<PackSide, { url: string; small: string; tiny?: string; corners: [number, number][] | null }>>;
    /** Longest edge in mm. */
    longMm: number | null;
};

export type Product3D = {
    id: number;
    name: string;
    /** Rupees. */
    price: number;
    mrp: number | null;
    photo: string | null;
    sizeMm: [number, number, number] | null;
    pack: Pack3D;
    /** The product out of its box; null = we only have photos of the box. */
    item: { small: string; large: string; tiny?: string } | null;
    /** Other photos of it, which the 3D does not show. */
    photos?: { small: string; medium: string; large: string }[];
    /** What comes in the box, as our specs say it; null = not written, so not shown. */
    inBox: string | null;
    /** Pieces to stand in the shop: what we really have, never more. */
    pieces: number;
    orderable: boolean;
    tags: string[];
};

/** What "More details" tells: our description (plain text) and specs. */
export type About3D = { text: string; specs: [string, string][] };

export type Section3D = { title: string; productIds: number[] };

/** Where the customer stands, which way they look, and what is in their hand. */
export type Place3D = { x: number; z: number; yaw: number; pitch: number; held: number | null; opened: boolean };

/** The counter's screen seen from afar: rows (name, amount, `true` = a saving) and the total, as text. */
export type Bill3D = { rows: [string, string, boolean?][]; total: string };
/** Where the counter's screen is on the page now, in CSS pixels inside the 3D shop. */
export type ScreenRect3D = { left: number; top: number; width: number; height: number };
export type DeskAction3D = "chat" | "repairs" | "bills";

/** `place`: null while the customer is still outside the door. */
export type Shop3DHandle = { setCart: (cart: Record<number, number>) => void; setSignedIn: (signedIn: boolean) => void; setBill: (bill: Bill3D | null) => void; openScreen: () => void; closeScreen: () => void; place: () => Place3D | null; destroy: () => void };

export type Shop3DModule = {
    mount: (
        host: HTMLElement,
        opts: {
            assets: string;
            sections: Section3D[];
            products: Product3D[];
            cart: Record<number, number>;
            onAdd: (productId: number) => void;
            onDetails: (productId: number) => void;
            /** "Login" / "My account", with the product in their hand. */
            onAccount: (productId: number) => void;
            signedIn: boolean;
            /** Asked when they open "More details". */
            about: (productId: number) => Promise<About3D>;
            /** The cart page: only where the 3D cannot run, else Cart leads to the counter. */
            onCart: () => void;
            /** They look at the counter's screen: our bill goes over this place. Null = they stepped back. */
            onScreen: (at: ScreenRect3D | null) => void;
            /** They came to the counter: time to work out the real bill. */
            onCounter: () => void;
            /** Open at the counter's screen. */
            atCounter: boolean;
            /** The buttons at the counters. */
            onDesk: (what: DeskAction3D) => void;
            onExit: () => void;
            /** The game "Protector of Abhayapuri" may be played outside; inside our shop it rests. Not in the app: a game with guns can change its age rating. */
            game?: "town";
            /** The live server: customers see each other. Not given: they shop alone. */
            live?: string;
            /** The sounds in the owner's folder: the files of these categories, asked for where and when they are needed; none = only the table. Not given or failed: the built-in ones play. */
            sounds?: (of: string[]) => Promise<{ folder: string; files: string[]; credits: string; table?: unknown }>;
            /** What `place()` gave when they left. */
            resume?: Place3D | null;
            /** Open with this product in hand, at its shelf. `resume` wins. */
            start?: number | null;
        },
    ) => Shop3DHandle;
};

/**
 * The saved folder address, tidied, or null. Its script runs inside the shop, so
 * only https counts (plain http just for a 3D build on this same PC).
 */
export function cleanShop3DUrl(raw: string | undefined | null): string | null {
    try {
        const url = new URL((raw ?? "").trim());
        const local = url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
        if ((url.protocol !== "https:" && !local) || url.username || url.search || url.hash) return null;
        return url.href.replace(/\/+$/, "");
    } catch {
        return null;
    }
}

/** The folder `shop.json` names for this page, or null. Only a version number counts, never an address. */
export function namedShop3DUrl(text: string, page: number): string | null {
    try {
        const version: unknown = (JSON.parse(text) as { versions?: Record<string, unknown> } | null)?.versions?.[page];
        return typeof version === "string" && /^\d+\.\d+\.\d+$/.test(version) ? `${SHOP_3D_HOME}/${version}` : null;
    } catch {
        return null;
    }
}

/** The first usable address wins: saved in App Settings, this PC's own build, the one `shop.json` names, the one in code. */
export const pickShop3DUrl = (saved: string | undefined, onThisPc: string | undefined, named?: string | null): string =>
    cleanShop3DUrl(saved) ?? cleanShop3DUrl(onThisPc) ?? named ?? SHOP_3D_FILES;
