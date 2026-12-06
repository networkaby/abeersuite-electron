import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, prismaUniqueError, validateRequest } from "@/shared/lib/api";
import {
    SHORTCUT_TAKEN, quickRepliesChanged, quickReplyCreateSchema, quickReplyRowSelect, requireQuickReplyEditor, withEditorNames,
} from "@/modules/message/lib/quickReplies.server";

// Settings → Quick Replies — the team's saved chat replies ("/" in the chat box).
// Every call needs the page's own sidebar tick; the chat box reads the active
// list from /api/messages/quick-replies instead.

// GET /api/settings/quick-replies — every reply, inactive too, in list order.
export async function GET() {
    const { response } = await requireQuickReplyEditor();
    if (response) return response;
    try {
        const rows = await prisma.quickReply.findMany({ orderBy: [{ sortOrder: "asc" }, { shortcut: "asc" }], select: quickReplyRowSelect });
        return NextResponse.json(await withEditorNames(rows));
    } catch (e) {
        return handleApiError(e, "Failed to load quick replies");
    }
}

// POST /api/settings/quick-replies — add one at the end of the list.
export async function POST(req: Request) {
    const { user, response } = await requireQuickReplyEditor();
    if (response) return response;
    try {
        const { data, error } = await validateRequest(req, quickReplyCreateSchema);
        if (error) return error;
        if (await prisma.quickReply.findUnique({ where: { shortcut: data.shortcut }, select: { id: true } })) {
            return NextResponse.json({ error: SHORTCUT_TAKEN }, { status: 409 });
        }
        const last = await prisma.quickReply.aggregate({ _max: { sortOrder: true } });
        const row = await prisma.quickReply.create({
            data: { ...data, sortOrder: (last._max.sortOrder ?? -1) + 1, updatedById: user.id },
            select: quickReplyRowSelect,
        });
        quickRepliesChanged();
        return NextResponse.json((await withEditorNames([row]))[0], { status: 201 });
    } catch (e) {
        return prismaUniqueError(e, SHORTCUT_TAKEN) ?? handleApiError(e, "Failed to add the quick reply");
    }
}
