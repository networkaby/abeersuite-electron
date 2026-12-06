import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, prismaUniqueError, validateRequest } from "@/shared/lib/api";
import {
    SHORTCUT_TAKEN, quickRepliesChanged, quickReplyRowSelect, quickReplyUpdateSchema, requireQuickReplyEditor, withEditorNames,
} from "@/modules/message/lib/quickReplies.server";

type Ctx = { params: Promise<{ id: string }> };

async function idOf(ctx: Ctx): Promise<number | null> {
    const id = Number((await ctx.params).id);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// PATCH /api/settings/quick-replies/[id] — change shortcut, text or on/off.
export async function PATCH(req: Request, ctx: Ctx) {
    const { user, response } = await requireQuickReplyEditor();
    if (response) return response;
    try {
        const id = await idOf(ctx);
        if (id == null) return NextResponse.json({ error: "Invalid quick reply id" }, { status: 400 });
        const { data, error } = await validateRequest(req, quickReplyUpdateSchema);
        if (error) return error;
        if (data.shortcut) {
            const clash = await prisma.quickReply.findUnique({ where: { shortcut: data.shortcut }, select: { id: true } });
            if (clash && clash.id !== id) return NextResponse.json({ error: SHORTCUT_TAKEN }, { status: 409 });
        }
        const row = await prisma.quickReply.update({ where: { id }, data: { ...data, updatedById: user.id }, select: quickReplyRowSelect });
        quickRepliesChanged();
        return NextResponse.json((await withEditorNames([row]))[0]);
    } catch (e) {
        return prismaUniqueError(e, SHORTCUT_TAKEN) ?? handleApiError(e, "Failed to save the quick reply");
    }
}

// DELETE /api/settings/quick-replies/[id] — nothing points at a quick reply
// (a sent message keeps its own text), so a hard delete is safe.
export async function DELETE(_req: Request, ctx: Ctx) {
    const { response } = await requireQuickReplyEditor();
    if (response) return response;
    try {
        const id = await idOf(ctx);
        if (id == null) return NextResponse.json({ error: "Invalid quick reply id" }, { status: 400 });
        await prisma.quickReply.deleteMany({ where: { id } });
        quickRepliesChanged();
        return NextResponse.json({ ok: true });
    } catch (e) {
        return handleApiError(e, "Failed to delete the quick reply");
    }
}
