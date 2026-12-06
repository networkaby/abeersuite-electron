import { NextResponse } from "next/server";
import { requireAuth } from "@/shared/lib/auth/permissions";
import { handleApiError } from "@/shared/lib/api";
import { loadActiveQuickReplies } from "@/modules/message/lib/quickReplies.server";

// GET /api/messages/quick-replies — the active saved replies the chat box offers
// after "/". Read-only; the browser keeps the answer (quickReplyStore.ts).
export async function GET() {
    const { response } = await requireAuth();
    if (response) return response;
    try {
        return NextResponse.json(await loadActiveQuickReplies());
    } catch (e) {
        return handleApiError(e, "Failed to load quick replies");
    }
}
