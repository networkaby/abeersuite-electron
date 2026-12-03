import { NextResponse } from "next/server";
import { handleApiError } from "@/shared/lib/api";
import { requirePortalCustomer } from "@/shared/lib/auth/portalAuthGuard";
import { customerChatUnread } from "@/modules/message/lib/appChat";

/** GET /api/portal/chat/unread — staff replies the customer has not opened (the header's dot). */
export async function GET() {
    const { customerId, response } = await requirePortalCustomer();
    if (response) return response;
    try {
        return NextResponse.json({ unread: await customerChatUnread(customerId) }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
        return handleApiError(e, "Could not check the chat");
    }
}
