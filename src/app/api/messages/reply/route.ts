import { NextResponse, after } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { phoneMatchKey } from "@/shared/lib/format";
import { ReplyRefusedError, sendReply } from "@/modules/message/lib/customerMessages";
import { MetaApiError } from "@/shared/lib/whatsapp/waSendOutcome";
import { pushAppReply, sendAppReply } from "@/modules/message/lib/appChat";

// POST /api/messages/reply — { phone, text, media?, channel? }: a staff reply,
// on WhatsApp (default) or in the customer's app (channel APP — free, a push
// notification instead of a paid Meta message, no 24-hour window).
// `media` is a file the browser/client already uploaded directly to R2 via /api/messages/upload-url (presigned PUT);
// `text` is then its caption and may be empty.
// Checked at the API (not only the button): every WhatsApp reply is a paid Meta message.

const schema = z.object({
    phone: z.string().trim().min(1),
    text: z.string().trim().max(4000, "Message is too long").default(""),
    media: z.object({ key: z.string().min(1), type: z.string().min(1), name: z.string().min(1).max(200), size: z.number().int().positive() }).nullish(),
    channel: z.enum(["WHATSAPP", "APP"]).default("WHATSAPP"),
}).refine((d) => d.text || d.media, { message: "Type a message", path: ["text"] });

export async function POST(req: Request) {
    const { user, response } = await requirePermission(PERMISSIONS.MESSAGES_REPLY);
    if (response) return response;
    try {
        const { data, error } = await validateRequest(req, schema);
        if (error) return error;
        const phone = phoneMatchKey(data.phone);
        if (!phone) return NextResponse.json({ error: "Not a valid number" }, { status: 400 });
        if (data.channel === "APP") {
            const { row, personId } = await sendAppReply({ phone, text: data.text, userId: user.id, media: data.media });
            after(() => pushAppReply(personId, row.id, data.text, !!data.media));
            return NextResponse.json({ id: row.id }, { status: 201 });
        }
        const row = await sendReply({ phone, text: data.text, userId: user.id, media: data.media });
        return NextResponse.json({ id: row.id }, { status: 201 });
    } catch (e) {
        if (e instanceof ReplyRefusedError) return NextResponse.json({ error: e.message }, { status: 409 });
        // Meta's own reason (token, number not registered, …) — staff can act on it.
        if (e instanceof MetaApiError) {
            console.error("[messages/reply] Meta refused", e.message);
            return NextResponse.json({ error: `WhatsApp: ${e.message}` }, { status: 502 });
        }
        return handleApiError(e, "Failed to send the reply");
    }
}
