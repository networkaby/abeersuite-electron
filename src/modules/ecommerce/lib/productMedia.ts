import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma, type ProductMedia } from "@/generated/prisma/client";
import { prisma, prismaWhereSaved } from "@/shared/lib/prisma/prismaClient";
import { withoutAdjust } from "@/shared/lib/cloudinaryImage";
import { deleteR2, isR2Configured, messagesBucket, presignR2 } from "@/shared/lib/storage/r2";
import { BOX_TYPE_KEYS, isPhotoKind, type BoxType } from "@/modules/ecommerce/lib/photoChecklist";
import {
    SIDE_REASONS, THREE_D_FILE_TYPES, THREE_D_FORMS, THREE_D_MAX_BYTES, THREE_D_MAX_FILES, THREE_D_VIEW_KEYS,
    formOf, isThreeDView, readCorners, mediaPlace, mediaView, packTypeOf, readSides, threeDFileProblem, threeDReady, threeDView,
    type SideReason, type ThreeDForm, type ThreeDInfo, type ThreeDInput, type ThreeDView,
} from "@/modules/ecommerce/lib/threeDReady";

/**
 * A product's media rows (ProductMedia) and its 3D side (ProductThreeD).
 *
 * The gallery is still read from InvProduct.galleryJson / imageUrl. Whoever writes
 * those calls syncShopMedia in the same transaction, so the two never part. An app
 * older than this table still writes only the old columns: src/scripts/check-product-media.ts
 * finds and repairs that.
 */

type Tx = Prisma.TransactionClient;
/** Each row is a round trip to the live DB; a big gallery re-ordered outlasts the default 5 s. */
export const MEDIA_TX = { timeout: 20_000 } as const;
type ThreeDRecord = Prisma.ProductThreeDGetPayload<object>;

/** A mistake of the caller, safe to show as it is (422). */
export class ThreeDError extends Error {}

/** One product's media changes run one after another — two saves at once would double the rows. */
const lockProduct = (tx: Tx, id: number) => tx.$queryRaw`SELECT "id" FROM "InvProduct" WHERE "id" = ${id} FOR UPDATE`;

// ── The shop gallery ──────────────────────────────────────────────────────────

/** Make the inShop rows match the saved gallery, main photo first. A photo keeps what it shows through a re-order or an Adjust. */
export async function syncShopMedia(tx: Tx, productId: number, gallery: string[]): Promise<void> {
    await lockProduct(tx, productId);
    const rows = await tx.productMedia.findMany({ where: { productId, inShop: true }, orderBy: { sortOrder: "asc" } });
    const urls = [...new Set(gallery)];
    const free = new Map(rows.map((r) => [r.id, r]));
    const match = new Map<string, ProductMedia>();
    // Exact links first, so an adjusted copy never takes the row of a photo that is still there.
    for (const same of [(a: string, b: string) => a === b, (a: string, b: string) => withoutAdjust(a) === withoutAdjust(b)]) {
        for (const url of urls) {
            if (match.has(url)) continue;
            const row = [...free.values()].find((r) => same(r.url, url));
            if (row) { match.set(url, row); free.delete(row.id); }
        }
    }
    if (free.size) await tx.productMedia.deleteMany({ where: { id: { in: [...free.keys()] } } });
    const added: Prisma.ProductMediaCreateManyInput[] = [];
    for (const [sortOrder, url] of urls.entries()) {
        const row = match.get(url);
        if (!row) added.push({ productId, url, sortOrder });
        else if (row.url !== url || row.sortOrder !== sortOrder) await tx.productMedia.update({ where: { id: row.id }, data: { url, sortOrder, ...(row.url !== url && { corners: Prisma.DbNull }) } }); // an adjusted photo has its sides elsewhere
    }
    if (added.length) await tx.productMedia.createMany({ data: added });
    if (free.size) await refreshThreeD(tx, productId);
}

// ── 3D readiness ──────────────────────────────────────────────────────────────

const mediaOrder = [{ inShop: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }] satisfies Prisma.ProductMediaOrderByWithRelationInput[];

function inputOf(t: ThreeDRecord | null, media: ProductMedia[]): ThreeDInput {
    return {
        packType: packTypeOf(t?.packType), form: formOf(t?.form), sides: readSides(t?.sidesJson),
        packLengthMm: t?.packLengthMm ?? null, packWidthMm: t?.packWidthMm ?? null, packHeightMm: t?.packHeightMm ?? null,
        productLengthMm: t?.productLengthMm ?? null, productWidthMm: t?.productWidthMm ?? null, productHeightMm: t?.productHeightMm ?? null,
        checked: !!t?.checkedAt, modelVersion: t?.modelVersion ?? null,
        have: media.flatMap((m) => { const view = mediaView(m); return view ? [{ view, type: m.type }] : []; }),
    };
}

/** Work the saved status out again. No-op while the product was never started for 3D. */
async function refreshThreeD(tx: Tx, productId: number): Promise<void> {
    const t = await tx.productThreeD.findUnique({ where: { productId } });
    if (!t) return;
    const media = await tx.productMedia.findMany({ where: { productId } });
    const { status } = threeDReady(inputOf(t, media));
    // Something went missing after the check: it has to be checked again once complete.
    const uncheck = status === "MEDIA_NEEDED" && !!t.checkedAt;
    if (status !== t.status || uncheck) {
        await tx.productThreeD.update({ where: { productId }, data: { status, ...(uncheck && { checkedAt: null, checkedBy: null }) } });
    }
}

/** Everything the 3D card, the phone and the agents show. null = no such product. */
export async function loadThreeD(productId: number): Promise<ThreeDInfo | null> {
    const p = await prismaWhereSaved().invProduct.findUnique({ where: { id: productId }, select: { threeD: true, media: { orderBy: mediaOrder } } });
    if (!p) return null;
    const { have: _have, sides: _sides, checked: _checked, modelVersion: _model, ...shown } = inputOf(p.threeD, p.media);
    const r2 = isR2Configured();
    return {
        ...threeDReady(inputOf(p.threeD, p.media)), ...shown,
        started: !!p.threeD,
        sizeConfirmedBy: p.threeD?.sizeConfirmedAt ? p.threeD.sizeConfirmedBy ?? "staff" : null,
        checkedBy: p.threeD?.checkedAt ? p.threeD.checkedBy ?? "staff" : null,
        media: p.media.map((m) => ({
            id: m.id, view: mediaView(m), type: m.type, inShop: m.inShop, corners: readCorners(m.corners),
            src: m.inShop ? m.url : r2 ? presignR2({ bucket: messagesBucket(), key: m.url, method: "GET", expiresSec: 3600 }) : "",
        })),
    };
}

const viewKey = z.enum(THREE_D_VIEW_KEYS as [ThreeDView, ...ThreeDView[]]);
/** Millimetres; null clears it. 100 m covers a cable drum. */
const mm = z.number().int().min(1).max(100_000).nullable();
const sizesSchema = z.object({
    packLengthMm: mm, packWidthMm: mm, packHeightMm: mm, productLengthMm: mm, productWidthMm: mm, productHeightMm: mm,
}).partial();

/** One change at a time, from the office card or the phone. */
export const threeDOpSchema = z.union([
    /** Put the product on the 3D list. */
    z.object({ start: z.literal(true) }).strict(),
    z.object({ packType: z.enum(BOX_TYPE_KEYS as [BoxType, ...BoxType[]]) }).strict(),
    z.object({ form: z.enum(Object.keys(THREE_D_FORMS) as [ThreeDForm, ...ThreeDForm[]]) }).strict(),
    /** A side that needs no photo; null = it does again. */
    z.object({ side: viewKey, reason: z.enum(Object.keys(SIDE_REASONS) as [SideReason, ...SideReason[]]).nullable() }).strict(),
    /** Saved by a person = confirmed by them. */
    z.object({ sizes: sizesSchema }).strict(),
    /** A finished private upload (upload-url gave the key). */
    z.object({ add: z.string().max(200), view: viewKey, width: z.number().int().positive().optional(), height: z.number().int().positive().optional() }).strict(),
    /** Say what a photo shows (a shop photo counts too); null = not said. */
    z.object({ tag: z.string().max(60), view: viewKey.nullable() }).strict(),
    /** Delete a 3D-only file. Shop photos are removed in the gallery. */
    z.object({ remove: z.string().max(60) }).strict(),
    /** Every side looked at and right. */
    z.object({ checked: z.literal(true) }).strict(),
]);
export type ThreeDOp = z.infer<typeof threeDOpSchema>;

const keyPrefix = (productId: number) => `product-3d/${productId}/`;

/** A 10-minute signed PUT into the private bucket for one view's photo or video. */
export function threeDUploadUrl(productId: number, view: ThreeDView, mime: string, bytes: number): { key: string; putUrl: string } {
    const bad = threeDFileProblem(view, mime, bytes);
    if (bad) throw new ThreeDError(bad);
    const key = `${keyPrefix(productId)}${view}-${randomUUID()}.${THREE_D_FILE_TYPES[mime].ext}`;
    return { key, putUrl: presignR2({ bucket: messagesBucket(), key, method: "PUT", contentType: mime, expiresSec: 600 }) };
}

/** The upload is really there and not over the limit (a signed PUT cannot cap the size itself). */
async function checkUploaded(productId: number, key: string, view: ThreeDView): Promise<"PHOTO" | "VIDEO"> {
    const type = Object.values(THREE_D_FILE_TYPES).find((t) => key.endsWith(`.${t.ext}`))?.type;
    if (!key.startsWith(keyPrefix(productId)) || key.includes("..") || !type) throw new ThreeDError("That file was not uploaded for this product.");
    if (type !== threeDView(view).type) throw new ThreeDError(type === "PHOTO" ? "This one needs a video." : "This one needs a photo.");
    const res = await fetch(presignR2({ bucket: messagesBucket(), key, method: "GET", expiresSec: 60 }), {
        headers: { Range: "bytes=0-0" }, cache: "no-store", signal: AbortSignal.timeout(10_000),
    });
    await res.body?.cancel();
    if (!res.ok) throw new ThreeDError("The file did not reach the storage. Send it again.");
    const bytes = Number(res.headers.get("content-range")?.split("/")[1] ?? 0);
    if (bytes > THREE_D_MAX_BYTES[type]) {
        await deleteR2(messagesBucket(), key).catch(() => {});
        throw new ThreeDError(`Too big — ${THREE_D_MAX_BYTES[type] / 1024 / 1024} MB is the most.`);
    }
    return type;
}

/** Apply one change and answer with the product's 3D side as it is now. */
export async function changeThreeD(productId: number, op: ThreeDOp, by: string): Promise<ThreeDInfo> {
    const addType = "add" in op ? await checkUploaded(productId, op.add, op.view) : null;
    let orphan: string | null = null;
    await prisma.$transaction(async (tx) => {
        const found = (await lockProduct(tx, productId)) as unknown[];
        if (!found.length) throw new ThreeDError("Product not found");
        const t = await tx.productThreeD.upsert({ where: { productId }, create: { productId }, update: {} });
        const data: Prisma.ProductThreeDUpdateInput = {};
        if ("packType" in op) data.packType = op.packType;
        else if ("form" in op) data.form = op.form;
        else if ("side" in op) {
            if (op.reason && !threeDView(op.side).excuses.includes(op.reason)) throw new ThreeDError(`${threeDView(op.side).label} needs its own ${threeDView(op.side).type === "VIDEO" ? "video" : "photo"}.`);
            const sides = readSides(t.sidesJson);
            if (op.reason) sides[op.side] = op.reason; else delete sides[op.side];
            data.sidesJson = sides;
        } else if ("sizes" in op) Object.assign(data, op.sizes, { sizeConfirmedAt: new Date(), sizeConfirmedBy: by });
        else if ("add" in op) {
            if (await tx.productMedia.count({ where: { productId, inShop: false } }) >= THREE_D_MAX_FILES) throw new ThreeDError(`${THREE_D_MAX_FILES} files is the most. Remove one first.`);
            // The same upload sent twice (a retry after no answer) stays one row.
            if (!(await tx.productMedia.count({ where: { productId, url: op.add } }))) {
                await tx.productMedia.create({ data: { productId, type: addType!, inShop: false, url: op.add, ...mediaPlace(op.view), width: op.width, height: op.height } });
            }
        } else if ("tag" in op) {
            const place = op.view ? mediaPlace(op.view) : { subject: null, side: null };
            if (!(await tx.productMedia.updateMany({ where: { id: op.tag, productId }, data: { ...place, corners: Prisma.DbNull } })).count) throw new ThreeDError("That photo is no longer on this product. Refresh.");
        } else if ("remove" in op) {
            const row = await tx.productMedia.findFirst({ where: { id: op.remove, productId } });
            if (row?.inShop) throw new ThreeDError("That is a shop photo — remove it in the gallery.");
            if (row) { await tx.productMedia.delete({ where: { id: row.id } }); orphan = row.url; }
        } else if ("checked" in op) {
            const media = await tx.productMedia.findMany({ where: { productId } });
            const { missing } = threeDReady(inputOf(t, media));
            if (missing.length) throw new ThreeDError(`Still missing: ${missing.join(", ")}`);
            Object.assign(data, { checkedAt: new Date(), checkedBy: by });
        }
        // Any other change has to be looked at again.
        if (!("checked" in op) && !("start" in op)) Object.assign(data, { checkedAt: null, checkedBy: null });
        await tx.productThreeD.update({ where: { productId }, data });
        await refreshThreeD(tx, productId);
    }, MEDIA_TX);
    // After the row is gone for sure; a file left behind costs a little space, a row without its file breaks the screen.
    if (orphan) await deleteR2(messagesBucket(), orphan).catch((e: unknown) => console.warn("[product-3d] file not deleted:", e));
    const info = await loadThreeD(productId);
    if (!info) throw new ThreeDError("Product not found");
    return info;
}

// ── What prep and recheck saw ─────────────────────────────────────────────────

const size3 = z.object({ length: mm, width: mm.default(null), height: mm.default(null) });
/** Optional block in every part's photo check (agentProductPrep.ts). */
export const agentThreeDSchema = z.object({
    form: z.enum(Object.keys(THREE_D_FORMS) as [ThreeDForm, ...ThreeDForm[]]).default("solid"),
    /** Sides that need no photo: { box_left: "same" | "plain" | "na" }. */
    sides: z.partialRecord(viewKey, z.enum(Object.keys(SIDE_REASONS) as [SideReason, ...SideReason[]])).default({}),
    /** Millimetres, only when read from a scale photo or printed on the pack. */
    packMm: size3.optional(),
    productMm: size3.optional(),
    /** What a media row shows for 3D (threeD.media[].id → view, or null): a wrong 3D-only file, or a shop photo beside a ruler ("scale"). */
    retag: z.record(z.string(), viewKey.nullable()).default({}),
    /** Pack side photos: media id → its 4 corners as 0-1 shares, top-left first, clockwise as the print reads. */
    corners: z.record(z.string(), z.unknown().transform((v, ctx) => {
        const c = readCorners(v);
        if (!c) ctx.addIssue({ code: "custom", message: "corners: 4 points [x, y] from 0 to 1, top-left first, clockwise as the print reads" });
        return c ?? z.NEVER;
    })).default({}),
    /** Part 4 only: every side, size photo and pack was opened and is right. */
    verified: z.boolean().default(false),
});
export type AgentThreeD = z.infer<typeof agentThreeDSchema>;

/** POST /api/agent/prep/<id>/3d — the 3D form alone, for a product already prepared or on the shop. */
export const agentThreeDOnlySchema = agentThreeDSchema.omit({ verified: true }).extend({
    box: z.enum(BOX_TYPE_KEYS as [BoxType, ...BoxType[]]),
    /** true = also change photos that already have a side. */
    redo: z.boolean().default(false),
}).strict();

/**
 * Fill the 3D form from the photos we have (owner, 2026-12-25). Writes the media rows'
 * sides and ProductThreeD only: text, price, gallery, notes and stage stay as they are.
 */
export async function saveThreeDOnly(productId: number, { box, redo, ...b }: z.infer<typeof agentThreeDOnlySchema>) {
    const media = await prismaWhereSaved().productMedia.findMany({ where: { productId }, select: { id: true, url: true } });
    // Photos may be named by their link: a media id is different in every database, the link is
    // not, so a form filled on the local copy can be sent to live as it is.
    const idOf = new Map(media.flatMap((m) => [[m.id, m.id], [m.url, m.id]]));
    const notFound = new Set<string>();
    const byId = <V,>(o: Record<string, V>) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => {
        const id = idOf.get(k);
        if (!id) notFound.add(k);
        return id ? [[id, v] as const] : [];
    })) as Record<string, V>;
    await saveAgentMedia(productId, 0, box, [], new Map(), { ...b, retag: byId(b.retag), corners: byId(b.corners), verified: false }, !redo);
    const info = await loadThreeD(productId);
    if (!info) throw new ThreeDError("Product not found");
    return { result: "3d" as const, status: info.status, missing: info.missing, ...(notFound.size && { photosNotFound: [...notFound] }), media: info.media.map(({ id, view, corners }) => ({ id, view, corners: !!corners })) };
}

/**
 * After a part saved the product: which photo shows what goes onto its media row, and the
 * 3D block onto ProductThreeD. Staff's pack type, form,
 * "same / plain" answers and confirmed sizes always win.
 */
export async function saveAgentMedia(
    productId: number, part: number, box: BoxType, tags: { url: string; kind: string }[], alias: Map<string, string>, b: AgentThreeD | undefined, keepViews = false,
): Promise<{ status: ThreeDInfo["status"]; missing: string[] } | null> {
    const kindOf = new Map(tags.map((t) => [alias.get(t.url) ?? t.url, t.kind]));
    await prisma.$transaction(async (tx) => {
        await lockProduct(tx, productId);
        const media = await tx.productMedia.findMany({ where: { productId } });
        for (const m of media) {
            const now = mediaView(m);
            // A shop photo marked for 3D ("scale") keeps it: the photo list only knows it as "size".
            const tagged = m.inShop && !(isThreeDView(now) && !isPhotoKind(now)) ? kindOf.get(m.url) : undefined;
            const kind = b && Object.hasOwn(b.retag, m.id) ? b.retag[m.id] : tagged;
            const known = kind !== undefined && (kind === null || isPhotoKind(kind) || isThreeDView(kind));
            const moved = known && now !== kind && !(keepViews && now);
            const view = moved ? kind : now;
            // A loose product has no pack: its own front may be cut out by corners.
            const corners = b && (view === "front" || view?.startsWith("box_")) && Object.hasOwn(b.corners, m.id) ? b.corners[m.id] : undefined;
            if (!moved && !corners) continue;
            await tx.productMedia.update({
                where: { id: m.id },
                data: { ...(moved && (kind ? mediaPlace(kind) : { subject: null, side: null })), corners: corners ?? Prisma.DbNull },
            });
        }
        if (b) {
            const t = await tx.productThreeD.findUnique({ where: { productId } });
            const mine = readSides(b.sides);
            const sized = !!t?.sizeConfirmedAt;
            const data = {
                packType: packTypeOf(t?.packType) ?? box,
                form: t ? t.form : b.form,
                sidesJson: { ...mine, ...readSides(t?.sidesJson) },
                ...(!sized && b.packMm && { packLengthMm: b.packMm.length, packWidthMm: b.packMm.width, packHeightMm: b.packMm.height }),
                ...(!sized && b.productMm && { productLengthMm: b.productMm.length, productWidthMm: b.productMm.width, productHeightMm: b.productMm.height }),
            };
            const saved = await tx.productThreeD.upsert({ where: { productId }, create: { productId, ...data }, update: data });
            if (part === 4 && b.verified) {
                const after = await tx.productMedia.findMany({ where: { productId } });
                if (!threeDReady(inputOf(saved, after)).missing.length) await tx.productThreeD.update({ where: { productId }, data: { checkedAt: new Date(), checkedBy: "AI part 4" } });
            }
        }
        await refreshThreeD(tx, productId);
    }, MEDIA_TX);
    const info = await loadThreeD(productId);
    return info?.started ? { status: info.status, missing: info.missing } : null;
}
