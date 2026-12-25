import type { Place3D } from "@/modules/external/shop3d/engine";

/**
 * Coming and going between the 3D shop and the other pages, told by the browser's own
 * history (Navigation API). A browser without it still works: the way out leads to the
 * shop page, and the 3D shop starts at the door.
 */
const KEY = "shop3d:place";

/** The part of the Navigation API used here; our TypeScript does not know it yet. */
type Entry = { key: string; index: number; url: string | null };
const history = () => (window as Window & { navigation?: { currentEntry: Entry | null; entries: () => Entry[] } }).navigation;

/** This visit's own line in the browser history: the same again on Back, new when a link opens the 3D shop. */
export const visitKey = (): string | null => history()?.currentEntry?.key ?? null;

export function savePlace(visit: string | null, place: Place3D | null) {
    try {
        if (visit && place) sessionStorage.setItem(KEY, JSON.stringify({ visit, place }));
    } catch {
        // Storage full or blocked: next time they start at the door.
    }
}

export function savedPlace(visit: string | null): Place3D | null {
    try {
        const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { visit: string; place: Place3D } | null;
        return visit && saved?.visit === visit ? saved.place : null;
    } catch {
        return null;
    }
}

/** Is the page before this one ours, so that Back returns the customer where they came from? */
export function cameFromShop(): boolean {
    const nav = history();
    // The browser lists only pages of this same site here: Google or WhatsApp before us is no entry.
    const before = nav?.currentEntry && nav.entries()[nav.currentEntry.index - 1]?.url;
    return !!before && new URL(before).pathname !== window.location.pathname;
}
