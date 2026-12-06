import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { quickRepliesChanged, requireQuickReplyEditor } from "@/modules/message/lib/quickReplies.server";

const orderSchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(500) });

// PUT /api/settings/quick-replies/order — the list's new order after a drag.
// Only rows whose place changed are written, in one transaction.
export async function PUT(req: Request) {
    const { response } = await requireQuickReplyEditor();
    if (response) return response;
    try {
        const { data, error } = await validateRequest(req, orderSchema);
        if (error) return error;
        const current = await prisma.quickReply.findMany({ where: { id: { in: data.ids } }, select: { id: true, sortOrder: true } });
        const was = new Map(current.map((r) => [r.id, r.sortOrder]));
        const moves = data.ids
            .map((id, sortOrder) => ({ id, sortOrder }))
            .filter((m) => was.has(m.id) && was.get(m.id) !== m.sortOrder);
        if (moves.length) {
            await prisma.$transaction(moves.map((m) => prisma.quickReply.update({ where: { id: m.id }, data: { sortOrder: m.sortOrder } })));
            quickRepliesChanged();
        }
        return NextResponse.json({ ok: true, moved: moves.length });
    } catch (e) {
        return handleApiError(e, "Failed to save the order");
    }
}
