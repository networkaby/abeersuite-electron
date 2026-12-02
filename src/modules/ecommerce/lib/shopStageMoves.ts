// Stage moves — ONE table for the product page, the list's bulk bar and the
// server (owner, 2026-11-30: "stage moving options are not identical"). Each
// stage lists its buttons in pipeline order: moves back on the left, the stage's
// own slot (Save on the product page, a gap on the bulk bar), moves forward on
// the right, Flag last. The server refuses a move this table does not list.
// Pure / framework-free: runs on the client and the server.

import type { ShopStatus } from "@/generated/prisma/enums";

/** Where a product stands — "live" / "pending" split PUBLISHED by whether it is in the shop. */
export type StageKind = "unpublished" | "waiting" | "touchup" | "draft" | "attention" | "ready" | "live" | "pending";

/** A stage move. "flag" opens the Attention box (it asks for a reason); "hide" asks for one too. */
export type ShopMove = "new" | "start" | "touchup" | "draft" | "ready" | "publish" | "hide" | "unhide" | "flag";

/** A button slot: a move, or "slot" = this stage's own place. */
export type MoveSlot = ShopMove | "slot";

export const STAGE_MOVES: Record<StageKind, MoveSlot[]> = {
    unpublished: ["slot", "start", "ready"],
    waiting: ["new", "slot", "draft", "flag"],
    touchup: ["new", "start", "slot", "draft", "ready", "flag"],
    draft: ["start", "touchup", "slot", "ready", "flag"],
    attention: ["slot", "start", "touchup", "draft", "ready"],
    ready: ["start", "touchup", "draft", "slot", "publish", "flag"],
    live: ["slot", "touchup", "hide", "flag"],
    pending: ["start", "touchup", "draft", "slot", "publish", "hide", "flag"],
};

/** Mixed tabs (All, Temporary pass): every move; the server skips the products it does not fit. */
export const ALL_MOVES: MoveSlot[] = ["new", "start", "touchup", "draft", "ready", "publish", "hide", "unhide", "flag"];

/** The stage's name as staff see it (WAITING is Start, UNPUBLISHED is New). */
export const STAGE_LABEL: Record<StageKind, string> = {
    unpublished: "New", waiting: "Start", touchup: "Touchup", draft: "Draft", attention: "Attention", ready: "Ready", live: "Published", pending: "Pending",
};

/** A stored stage by its staff name — history lines and toasts. */
export const SHOP_STATUS_LABEL: Record<ShopStatus, string> = {
    UNPUBLISHED: "New", WAITING: "Start", TOUCHUP: "Touchup", DRAFT: "Draft", ATTENTION: "Attention", READY: "Ready", PUBLISHED: "Published",
};

/** Where a move lands when it is known before the server answers — the list moves those rows at once. */
export const MOVE_TARGET: Partial<Record<ShopMove, ShopStatus>> = { new: "UNPUBLISHED", start: "WAITING", touchup: "TOUCHUP", draft: "DRAFT", ready: "READY" };

/** The kind for a stored stage; `live` = in the shop right now (PUBLISHED only). */
export function stageKind(status: ShopStatus, live: boolean): StageKind {
    switch (status) {
        case "UNPUBLISHED": return "unpublished";
        case "WAITING": return "waiting";
        case "TOUCHUP": return "touchup";
        case "DRAFT": return "draft";
        case "ATTENTION": return "attention";
        case "READY": return "ready";
        default: return live ? "live" : "pending";
    }
}

/** The buttons for one product: Hide reads Unhide on a hidden one. */
export function movesFor(kind: StageKind, hidden: boolean): MoveSlot[] {
    return STAGE_MOVES[kind].map((m) => (m === "hide" && hidden ? "unhide" : m));
}

/** Whether this move is allowed from here — the server's check. */
export function canMove(kind: StageKind, hidden: boolean, move: ShopMove): boolean {
    return movesFor(kind, hidden).includes(move);
}

export function moveLabel(move: ShopMove, kind?: StageKind): string {
    switch (move) {
        case "new": return "New";
        case "start": return "Start";
        case "touchup": return "Touchup";
        case "draft": return "Draft";
        case "ready": return kind === "unpublished" ? "Mark ready" : "Ready";
        case "publish": return "Publish";
        case "hide": return "Hide";
        case "unhide": return "Unhide";
        case "flag": return "Flag";
    }
}

export const MOVE_TITLE: Record<ShopMove, string> = {
    new: "Take it off the Start / Touchup list — back to New",
    start: "Send it to Start — the next AI run picks it up",
    touchup: "Send to Touchup — Part 5 will fix the photos and move it to Draft",
    draft: "Move to Draft — being worked on, off the shop",
    ready: "Ready — the work is done, waiting to be published",
    publish: "Go live in the shop — waits as Pending until Shop readiness is met",
    hide: "Hide from the shop for a while — it stays Published and shows as Pending",
    unhide: "Show it in the shop again — live once Shop readiness is met",
    flag: "Something needs a hand check — park it in Attention with the reason",
};

/** A move button wears the colour of the stage it sends the product to.
 *  Written out in full so Tailwind sees every class. */
export const MOVE_TONE: Record<ShopMove, string> = {
    new: "bg-stone-200 text-stone-800 hover:bg-stone-300 hover:text-stone-900 dark:bg-stone-700 dark:text-stone-100 dark:hover:bg-stone-600",
    start: "bg-sky-100 text-sky-900 hover:bg-sky-200 hover:text-sky-950 dark:bg-sky-950 dark:text-sky-100 dark:hover:bg-sky-900",
    touchup: "bg-purple-100 text-purple-900 hover:bg-purple-200 hover:text-purple-950 dark:bg-purple-950 dark:text-purple-100 dark:hover:bg-purple-900",
    draft: "bg-sky-200 text-sky-900 hover:bg-sky-300 hover:text-sky-950 dark:bg-sky-900 dark:text-sky-100 dark:hover:bg-sky-800",
    ready: "bg-sky-300 text-sky-950 hover:bg-sky-400 hover:text-sky-950 dark:bg-sky-800 dark:text-sky-50 dark:hover:bg-sky-700",
    publish: "bg-green-200 text-green-900 hover:bg-green-300 hover:text-green-950 dark:bg-green-900 dark:text-green-100 dark:hover:bg-green-800",
    hide: "bg-amber-100 text-amber-900 hover:bg-amber-200 hover:text-amber-950 dark:bg-amber-950 dark:text-amber-100 dark:hover:bg-amber-900",
    unhide: "bg-green-200 text-green-900 hover:bg-green-300 hover:text-green-950 dark:bg-green-900 dark:text-green-100 dark:hover:bg-green-800",
    flag: "bg-red-600 text-white hover:bg-red-700 hover:text-white dark:bg-red-700 dark:text-white dark:hover:bg-red-600",
};

/** Clears the hidden mark — every move that leaves Published carries it (a re-publish is live again). */
export const NOT_HIDDEN = { shopHiddenAt: null, shopHiddenBy: null, shopHiddenReason: null } as const;

export type MoveResult = {
    /** Products the move applied to. */
    moved: number;
    /** Publish / Unhide: how many went live, how many wait as Pending. */
    published?: number;
    pending?: number;
    /** Not allowed from their stage — named back with the stage. */
    skipped: { name: string; stage: string }[];
};
