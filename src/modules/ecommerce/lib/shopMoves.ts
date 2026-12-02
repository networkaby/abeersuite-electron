import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma, prismaWhereSaved } from "@/shared/lib/prisma/prismaClient";
import { draftOf, prepHistory, type DraftRow, type ShopDraft } from "@/modules/ecommerce/lib/productAdmin";
import { applyPublished } from "@/modules/ecommerce/lib/applyPublished";
import { cancelWaiting, queueForAi, startAi } from "@/modules/ecommerce/lib/shopWaiting";
import { canMove, stageKind, NOT_HIDDEN, STAGE_LABEL, type MoveResult, type ShopMove } from "@/modules/ecommerce/lib/shopStageMoves";

// Stage moves on the server (owner, 2026-11-30) — the product page and the bulk
// bar both land here (POST /api/ecommerce/products/bulk), so a move means the
// same wherever it is pressed. Allowed moves come from shopStageMoves.ts; the
// rest are skipped and named back. Flag has its own route (it takes a reason
// into the manual note): /api/ecommerce/products/attention.

/**
 * The write for Draft / Ready, shared with the agents' `draft: "save" | "ready"`
 * on a field save (updateShopProduct). Draft remembers the stage it came from
 * and keeps the Attention reason so whoever picks it up sees what to check;
 * Ready closes the AI's blocking problems (history kept) and clears the reason.
 * `by` names who closed them.
 */
export function stageMoveData(row: DraftRow, move: "draft" | "ready", by: string): Prisma.InvProductUpdateInput {
    const info = draftOf(row);
    const inWork = row.shopStatus === "DRAFT" || row.shopStatus === "ATTENTION" || row.shopStatus === "WAITING" || row.shopStatus === "TOUCHUP";
    if (move === "draft") {
        const stageBefore = inWork ? info?.stageBefore : row.shopStatus;
        const next: ShopDraft = { ...info, ...(stageBefore && { stageBefore }) };
        return {
            shopStatus: "DRAFT", isListedInShop: false, ...NOT_HIDDEN,
            shopDraftJson: next as unknown as Prisma.InputJsonValue, shopDraftAt: new Date(),
        };
    }
    const kept = prepHistory(info, by);
    return {
        shopStatus: "READY", isListedInShop: false, ...NOT_HIDDEN,
        shopDraftJson: kept ? (kept as unknown as Prisma.InputJsonValue) : Prisma.DbNull, shopDraftAt: null,
        shopAttention: null, shopAttentionAt: null, shopAttentionBy: null,
    };
}

/** Apply one move to many products; those it does not fit are skipped. */
export async function moveProducts(ids: number[], move: Exclude<ShopMove, "flag">, by: string, reason?: string): Promise<MoveResult> {
    // Judged from where the save lands — the replica may be behind.
    const rows = await prismaWhereSaved().invProduct.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true, shopStatus: true, isListedInShop: true, shopHiddenAt: true, shopDraftJson: true, shopAttention: true, shopAttentionAt: true },
    });
    const kindOf = (r: (typeof rows)[number]) => stageKind(r.shopStatus, r.isListedInShop);
    const ok = rows.filter((r) => canMove(kindOf(r), !!r.shopHiddenAt, move));
    const skipped = rows.filter((r) => !ok.includes(r)).map((r) => ({ name: r.name, stage: STAGE_LABEL[kindOf(r)] }));
    const okIds = ok.map((r) => r.id);
    if (!okIds.length) return { moved: 0, skipped };

    switch (move) {
        case "start":
            await startAi(okIds);
            break;
        case "touchup":
            await queueForAi(okIds, "TOUCHUP");
            break;
        case "new":
            await cancelWaiting(okIds);
            break;
        case "draft":
        case "ready":
            await prisma.$transaction(ok.map((r) => prisma.invProduct.update({ where: { id: r.id }, data: stageMoveData(r, move, by) })));
            break;
        case "publish":
            return { moved: okIds.length, ...(await applyPublished(okIds)), skipped };
        case "hide":
            await prisma.invProduct.updateMany({
                where: { id: { in: okIds } },
                data: { shopHiddenAt: new Date(), shopHiddenBy: by, shopHiddenReason: reason?.trim() || null, isListedInShop: false },
            });
            break;
        case "unhide":
            await prisma.invProduct.updateMany({ where: { id: { in: okIds } }, data: NOT_HIDDEN });
            return { moved: okIds.length, ...(await applyPublished(okIds)), skipped };
    }
    return { moved: okIds.length, skipped };
}
