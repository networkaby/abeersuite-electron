import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { requirePortalCustomer } from "@/shared/lib/auth/portalAuthGuard";
import { isR2Configured, messagesBucket, presignR2 } from "@/shared/lib/storage/r2";
import { checkCustomerMedia, customerChatPhone, customerMediaKey } from "@/modules/message/lib/appChat";

/**
 * POST /api/portal/chat/upload-url — { name, type, size } → { key, putUrl }:
 * a 10-minute signed PUT into the private R2 bucket under the customer's own
 * number, so the phone uploads the photo / PDF straight to storage. The send
 * then names `key`; only keys under that number are accepted.
 */

const schema = z.object({
    name: z.string().trim().min(1).max(200),
    type: z.string().trim().min(1).max(100),
    size: z.number().int().positive(),
});

export async function POST(req: Request) {
    const { customerId, response } = await requirePortalCustomer();
    if (response) return response;
    try {
        const { data, error } = await validateRequest(req, schema);
        if (error) return error;
        if (!isR2Configured()) return NextResponse.json({ error: "Files cannot be sent right now." }, { status: 503 });
        const bad = checkCustomerMedia(data.type, data.size);
        if (bad) return NextResponse.json({ error: bad }, { status: 400 });
        const phone = await customerChatPhone(customerId);
        if (!phone) return NextResponse.json({ error: "Add your mobile number in My Profile to chat with us." }, { status: 409 });
        const key = customerMediaKey(phone, data.name);
        const putUrl = presignR2({ bucket: messagesBucket(), key, method: "PUT", contentType: data.type, expiresSec: 600 });
        return NextResponse.json({ key, putUrl });
    } catch (e) {
        return handleApiError(e, "Could not prepare the upload");
    }
}
