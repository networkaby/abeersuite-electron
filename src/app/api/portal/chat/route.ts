import { NextResponse, after } from "next/server";
import { z } from "zod";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { requirePortalCustomer } from "@/shared/lib/auth/portalAuthGuard";
import { pushInboundToStaff } from "@/shared/lib/push/staffPush";
import { AppChatError, ingestAppMessage, listCustomerChat } from "@/modules/message/lib/appChat";
import { APP_CHAT_TEXT_MAX } from "@/shared/lib/constants/appChat";

/**
 * GET  /api/portal/chat?after=<id> — the signed-in customer's in-app chat
 *      (only what is newer than `after` when given: the open screen's poll).
 * POST /api/portal/chat — { text, media? }: a message to the shop. It lands in
 *      CRM → Messages beside WhatsApp (channel APP); staff phones are pushed.
 * `media` is a file uploaded straight to R2 through /api/portal/chat/upload-url.
 */

export async function GET(req: Request) {
    const { customerId, response } = await requirePortalCustomer();
    if (response) return response;
    try {
        const after = Number(new URL(req.url).searchParams.get("after")) || undefined;
        return NextResponse.json(await listCustomerChat(customerId, after), { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
        return handleApiError(e, "Could not load the chat");
    }
}

const sendSchema = z.object({
    text: z.string().trim().max(APP_CHAT_TEXT_MAX, "Message is too long").default(""),
    media: z.object({ key: z.string().min(1), type: z.string().min(1), name: z.string().min(1).max(200), size: z.number().int().positive() }).nullish(),
}).refine((d) => d.text || d.media, { message: "Type a message", path: ["text"] });

export async function POST(req: Request) {
    const { customerId, response } = await requirePortalCustomer();
    if (response) return response;
    try {
        const { data, error } = await validateRequest(req, sendSchema);
        if (error) return error;
        const { id, push } = await ingestAppMessage({ personId: customerId, text: data.text, media: data.media });
        if (push) after(() => pushInboundToStaff([push]));
        return NextResponse.json({ id }, { status: 201 });
    } catch (e) {
        if (e instanceof AppChatError) return NextResponse.json({ error: e.message }, { status: 409 });
        return handleApiError(e, "Message not sent");
    }
}
