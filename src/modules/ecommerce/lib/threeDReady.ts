// 3D readiness (owner, 2026-12-25): what a product still needs before its box and
// itself can be made in 3D — every different side, real sizes, one turning video.
// Stands beside "Qualified" and never blocks selling. Pure — the card, the phone,
// the agent API and the server (productMedia.ts) share it.

import type { ProductMediaSubject, ProductMediaType, ProductThreeDStatus } from "@/generated/prisma/enums";
import { BOX_TYPES, type BoxType } from "@/modules/ecommerce/lib/photoChecklist";

export const THREE_D_FORMS = { solid: "Solid item", cable: "Cable / wire" } as const;
export type ThreeDForm = keyof typeof THREE_D_FORMS;

/** Why a side needs no photo. */
export const SIDE_REASONS = { same: "Same as opposite", plain: "Plain", na: "Not applicable" } as const;
export type SideReason = keyof typeof SIDE_REASONS;

type ViewDef = {
    label: string;
    type: Extract<ProductMediaType, "PHOTO" | "VIDEO">;
    /** The side it may be "same as". */
    opposite?: string;
    /** What staff may answer instead of a photo; none = the photo itself is needed. */
    excuses: readonly SideReason[];
    hint?: string;
};
const side = (label: string, opposite: string): ViewDef => ({ label, type: "PHOTO", opposite, excuses: ["same", "plain", "na"] });
const SCALE_HINT = "Lay it flat beside a centimetre scale, camera straight above.";

/**
 * The views 3D asks for. The keys are the photo checklist's own (PHOTO_KINDS) where
 * it has one, so a photo prep already tagged "box_back" counts here by itself. "scale" is not its "size": a photo in the hand shows size to a
 * buyer, but only a ruler gives a measurement.
 */
export const THREE_D_VIEWS = {
    box_front: { label: "Pack front", type: "PHOTO", excuses: [] },
    box_back: side("Pack back", "box_front"),
    box_left: side("Pack left", "box_right"),
    box_right: side("Pack right", "box_left"),
    box_top: side("Pack top", "box_bottom"),
    box_bottom: side("Pack bottom", "box_top"),
    box_scale: { label: "Pack beside a scale", type: "PHOTO", excuses: [], hint: SCALE_HINT },
    front: { label: "Front", type: "PHOTO", excuses: [] },
    back: side("Back", "front"),
    left: side("Left", "right"),
    right: side("Right", "left"),
    top: side("Top", "bottom"),
    bottom: side("Bottom", "top"),
    plug_a: { label: "First plug close-up", type: "PHOTO", excuses: [] },
    plug_b: { label: "Second plug close-up", type: "PHOTO", opposite: "plug_a", excuses: ["same", "na"] },
    coil: { label: "Whole cable, coiled", type: "PHOTO", excuses: ["na"] },
    scale: { label: "Product beside a scale", type: "PHOTO", excuses: [], hint: SCALE_HINT },
    turn: { label: "Slow turning video", type: "VIDEO", excuses: ["na"], hint: "One slow full turn on a plain background, 20 to 40 seconds." },
} as const satisfies Record<string, ViewDef>;
export type ThreeDView = keyof typeof THREE_D_VIEWS;
export const THREE_D_VIEW_KEYS = Object.keys(THREE_D_VIEWS) as ThreeDView[];
export const isThreeDView = (v: unknown): v is ThreeDView => typeof v === "string" && Object.hasOwn(THREE_D_VIEWS, v);
export const threeDView = (v: ThreeDView): ViewDef => THREE_D_VIEWS[v];

/** "box_back" → BOX + back; "in_box" stays whole; the rest is the product itself. */
export function mediaPlace(view: string): { subject: ProductMediaSubject; side: string } {
    if (view.startsWith("box_")) return { subject: "BOX", side: view.slice(4) };
    return { subject: view === "in_box" ? "BOX" : "PRODUCT", side: view };
}
/** The view key of a saved media row; null = nobody has said what it shows. */
export function mediaView(m: { subject: ProductMediaSubject | null; side: string | null }): string | null {
    if (!m.subject || !m.side) return null;
    return m.subject === "BOX" && m.side !== "in_box" ? `box_${m.side}` : m.side;
}

const SIX = ["front", "back", "left", "right", "top", "bottom"] as const;
const PACK_VIEWS: Record<BoxType, readonly ThreeDView[]> = {
    loose: [],
    // A card or pouch has no real sides: front, back and the size say it all.
    card: ["box_front", "box_back", "box_scale"],
    pouch: ["box_front", "box_back", "box_scale"],
    carton: [...SIX.map((s) => `box_${s}` as const), "box_scale"],
};
const FORM_VIEWS: Record<ThreeDForm, readonly ThreeDView[]> = {
    solid: [...SIX, "scale", "turn"],
    cable: ["plug_a", "plug_b", "coil"],
};

export type ThreeDSizes = {
    packLengthMm: number | null; packWidthMm: number | null; packHeightMm: number | null;
    productLengthMm: number | null; productWidthMm: number | null; productHeightMm: number | null;
};
export type ThreeDInput = ThreeDSizes & {
    packType: BoxType | null;
    form: ThreeDForm;
    sides: Partial<Record<ThreeDView, SideReason>>;
    checked: boolean;
    modelVersion: number | null;
    /** Views some media row shows, with its type. */
    have: { view: string; type: ProductMediaType }[];
};
export type ThreeDRow = { view: ThreeDView; state: "have" | SideReason | "missing" };
export type ThreeDResult = { status: ProductThreeDStatus; rows: ThreeDRow[]; missing: string[] };

/** A pack side's corners in its photo: 0-1 shares, top-left first, clockwise as the print reads. */
export type Corners = [[number, number], [number, number], [number, number], [number, number]];
/** Saved corners → a proper four-sided shape that turns clockwise (not crossed, not mirrored), or null. */
export function readCorners(raw: unknown): Corners | null {
    if (!Array.isArray(raw) || raw.length !== 4) return null;
    const ok = raw.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && n >= 0 && n <= 1));
    if (!ok) return null;
    const c = raw as Corners;
    const convex = c.every(([ax, ay], i) => {
        const [bx, by] = c[(i + 1) % 4], [dx, dy] = c[(i + 2) % 4];
        return (bx - ax) * (dy - by) - (by - ay) * (dx - bx) > 0.0005;
    });
    return convex ? c : null;
}
export const PACK_SIDES = ["front", "back", "left", "right", "top", "bottom"] as const;
export type PackSide = (typeof PACK_SIDES)[number];
export type PackFace = { url: string; corners: Corners };
/** The pack sides 3D can draw now: each photo with corners, and "same as opposite" answered by the opposite one. Null without a front. */
export function packFaces(photos: { view: string | null; url: string; corners: unknown }[], rawSides: unknown): Partial<Record<PackSide, PackFace>> | null {
    const faces: Partial<Record<PackSide, PackFace>> = {};
    for (const p of photos) {
        const side = PACK_SIDES.find((s) => p.view === `box_${s}`), corners = readCorners(p.corners);
        if (side && corners && !faces[side]) faces[side] = { url: p.url, corners };
    }
    const own = { ...faces }, sides = readSides(rawSides);
    for (const s of PACK_SIDES) {
        const view = `box_${s}` as const, opposite = threeDView(view).opposite?.slice(4) as PackSide | undefined;
        if (!own[s] && opposite && own[opposite] && sides[view] === "same") faces[s] = own[opposite];
    }
    return faces.front ? faces : null;
}

/** One photo that can stand as a flat picture: the pack's front, else the product itself. Corners are a help here, not a must. */
export function flatFront(photos: { view: string | null; url: string; corners: unknown }[]): { url: string; corners: Corners | null; packed: boolean } | null {
    const p = photos.find((q) => q.view === "box_front") ?? photos.find((q) => isMainView(q.view));
    return p ? { url: p.url, corners: readCorners(p.corners), packed: p.view === "box_front" } : null;
}
/** The product out of its pack, seen whole. */
export const isMainView = (view: string | null) => view === "front" || view === "coil";

export const packTypeOf = (v: unknown): BoxType | null => (typeof v === "string" && Object.hasOwn(BOX_TYPES, v) ? (v as BoxType) : null);
export const formOf = (v: unknown): ThreeDForm => (v === "cable" ? "cable" : "solid");

/** Saved sidesJson → only known sides with an answer that side allows. */
export function readSides(raw: unknown): Partial<Record<ThreeDView, SideReason>> {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(
        Object.entries(raw).filter(([k, v]) => isThreeDView(k) && (threeDView(k).excuses as readonly unknown[]).includes(v)),
    );
}

/** The one rule for how ready a product is for 3D. */
export function threeDReady(x: ThreeDInput): ThreeDResult {
    const has = (v: string) => x.have.some((h) => h.view === v && h.type === (isThreeDView(v) ? threeDView(v).type : "PHOTO"));
    const views = [...(x.packType ? PACK_VIEWS[x.packType] : []), ...FORM_VIEWS[x.form]];
    const rows = views.map((view): ThreeDRow => {
        if (has(view)) return { view, state: "have" };
        const why = x.sides[view];
        const opposite = threeDView(view).opposite;
        // "Same as opposite" is worth something only while the opposite side has a photo.
        if (why && (why !== "same" || (opposite && has(opposite)))) return { view, state: why };
        return { view, state: "missing" };
    });

    const missing = rows.filter((r) => r.state === "missing").map((r) => threeDView(r.view).label);
    if (!x.packType) missing.unshift("Pack type");
    const packSized = !x.packType || x.packType === "loose" || (!!x.packLengthMm && !!x.packWidthMm && !!x.packHeightMm);
    const productSized = x.form === "cable" ? !!x.productLengthMm : !!x.productLengthMm && !!x.productWidthMm && !!x.productHeightMm;
    if (!packSized) missing.push("Pack size");
    if (!productSized) missing.push(x.form === "cable" ? "Cable length" : "Product size");

    const status: ProductThreeDStatus = missing.length ? "MEDIA_NEEDED" : !x.checked ? "TO_CHECK" : x.modelVersion ? "READY" : "MEDIA_COMPLETE";
    return { status, rows, missing };
}

export const THREE_D_STATUS_LABEL: Record<ProductThreeDStatus, string> = {
    MEDIA_NEEDED: "Media needed",
    TO_CHECK: "To check",
    MEDIA_COMPLETE: "Media complete",
    READY: "3D ready",
};

/** One media row as the screens get it. `src` can be opened: the public link, or a short-lived private one. */
export type ThreeDMedia = { id: string; view: string | null; type: ProductMediaType; inShop: boolean; src: string; corners: Corners | null };
/** GET / PATCH answer of the 3D routes (office, phone) and `threeD` for the agents. `started` false = no row yet. */
export type ThreeDInfo = ThreeDResult & ThreeDSizes & {
    started: boolean;
    packType: BoxType | null;
    form: ThreeDForm;
    sizeConfirmedBy: string | null;
    checkedBy: string | null;
    media: ThreeDMedia[];
};

// ── Private uploads (phone and office) ────────────────────────────────────────

export const THREE_D_FILE_TYPES: Record<string, { ext: string; type: "PHOTO" | "VIDEO" }> = {
    "image/jpeg": { ext: "jpg", type: "PHOTO" },
    "image/png": { ext: "png", type: "PHOTO" },
    "image/webp": { ext: "webp", type: "PHOTO" },
    "video/mp4": { ext: "mp4", type: "VIDEO" },
    "video/webm": { ext: "webm", type: "VIDEO" },
    "video/quicktime": { ext: "mov", type: "VIDEO" },
};
export const THREE_D_MAX_BYTES = { PHOTO: 20 * 1024 * 1024, VIDEO: 200 * 1024 * 1024 } as const;
/** Private media rows one product may hold. */
export const THREE_D_MAX_FILES = 40;

/** Why this file cannot be taken for that view, or null. */
export function threeDFileProblem(view: ThreeDView, mime: string, bytes: number): string | null {
    const f = THREE_D_FILE_TYPES[mime];
    if (!f) return "Use a JPG, PNG or WebP photo, or an MP4, MOV or WebM video.";
    const want = threeDView(view).type;
    if (f.type !== want) return want === "VIDEO" ? "This one needs a video." : "This one needs a photo.";
    if (bytes > THREE_D_MAX_BYTES[want]) return `Too big — ${THREE_D_MAX_BYTES[want] / 1024 / 1024} MB is the most.`;
    return null;
}
