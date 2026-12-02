import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { ShopStatus } from "@/generated/prisma/enums";
import { prisma, prismaWhereSaved } from "@/shared/lib/prisma/prismaClient";
import { draftOf, readShopDraft, type ShopDraft } from "@/modules/ecommerce/lib/productAdmin";
import { NOT_HIDDEN } from "@/modules/ecommerce/lib/shopStageMoves";

// Waiting stage (owner, 2026-11-17): staff shortlist products for the AI run
// (the product-prep skill), or send an Attention product back once fixed — Start
// AI clears the Attention flag. Off the shop. The AI run moves it on to Draft or
// Attention; Remove always sends it to Unpublished (owner, 2026-11-30).

/** Stages a product can be sent to the AI from — any but the target queue itself. */
const IN_WORK: ShopStatus[] = ["DRAFT", "ATTENTION", "WAITING", "TOUCHUP"];

/** Queue products into Waiting (Start) or Touchup (Part 5): remember stageBefore, clear the Attention flag. */
export async function queueForAi(ids: number[], target: "WAITING" | "TOUCHUP" = "WAITING"): Promise<{ queued: number; published: string[] }> {
    const rows = await prismaWhereSaved().invProduct.findMany({
        where: { id: { in: ids }, shopStatus: { not: target } },
        select: { id: true, name: true, shopStatus: true, shopDraftJson: true, shopAttention: true, shopAttentionAt: true },
    });
    await prisma.$transaction(
        rows.map((r) => {
            // The open problems stay on the list; only the reason's text goes.
            const info = draftOf(r);
            const stageBefore = IN_WORK.includes(r.shopStatus) ? info?.stageBefore : r.shopStatus;
            const next: ShopDraft = { ...info, ...(stageBefore && { stageBefore }) };
            return prisma.invProduct.update({
                where: { id: r.id },
                data: {
                    shopStatus: target,
                    isListedInShop: false,
                    ...NOT_HIDDEN,
                    shopDraftJson: next as unknown as Prisma.InputJsonValue,
                    shopDraftAt: new Date(),
                    shopAttention: null,
                    shopAttentionAt: null,
                    shopAttentionBy: null,
                },
            });
        }),
    );
    // Published ones left the shop — named back so staff know.
    return { queued: rows.length, published: rows.filter((r) => r.shopStatus === "PUBLISHED").map((r) => r.name) };
}

/** Start AI: move to Waiting, remember the stage it came from, clear the Attention flag. */
export const startAi = (ids: number[]) => queueForAi(ids, "WAITING");

/** Remove from Waiting / Touchup: always to Unpublished, whatever stage it came from (owner, 2026-11-30). */
export async function cancelWaiting(ids: number[]): Promise<{ removed: number; moved: { id: number; shopStatus: ShopStatus }[] }> {
    const rows = await prismaWhereSaved().invProduct.findMany({
        where: { id: { in: ids }, shopStatus: { in: ["WAITING", "TOUCHUP"] } },
        select: { id: true, shopDraftJson: true },
    });
    await prisma.$transaction(
        rows.map((r) => {
            const { stageBefore: _drop, ...rest } = readShopDraft(r.shopDraftJson) ?? {};
            void _drop;
            const keep = Object.keys(rest).length ? (rest as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
            return prisma.invProduct.update({
                where: { id: r.id },
                data: { shopStatus: "UNPUBLISHED", isListedInShop: false, shopDraftJson: keep, shopDraftAt: null },
            });
        }),
    );
    // Each product's new stage, so the list moves the row at once.
    return { removed: rows.length, moved: rows.map((r) => ({ id: r.id, shopStatus: "UNPUBLISHED" as const })) };
}
