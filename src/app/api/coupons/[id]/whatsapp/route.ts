import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/shared/lib/auth/permissions";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { parseNumericId } from "@/shared/lib/api/parseNumericId";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { previewCoupon, sendCoupon } from "@/modules/coupons/lib/sendCoupon";
import { waProblem } from "@/shared/lib/whatsapp/waSendOutcome";

type RouteCtx = { params: Promise<{ id: string }> };

// GET /api/coupons/[id]/whatsapp?accountId= — the message, its cost, and why it cannot go.
export async function GET(req: Request, { params }: RouteCtx) {
    const { response } = await requirePermission(PERMISSIONS.COUPONS_SEND);
    if (response) return response;
    const id = parseNumericId((await params).id);
    const accountId = parseNumericId(new URL(req.url).searchParams.get("accountId") ?? "");
    if (id === null || accountId === null) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    try {
        const preview = await previewCoupon(id, accountId);
        if (!preview) return NextResponse.json({ error: "Coupon or customer not found" }, { status: 404 });
        return NextResponse.json(preview);
    } catch (e) {
        return handleApiError(e, "Failed to load the coupon message");
    }
}

const schema = z.object({
    accountId: z.number().int().positive(),
    /** Staff saw "already sent" and chose to send again. */
    again: z.boolean().default(false),
});

// POST /api/coupons/[id]/whatsapp — send this coupon to one customer.
export async function POST(req: Request, { params }: RouteCtx) {
    const { response } = await requirePermission(PERMISSIONS.COUPONS_SEND);
    if (response) return response;
    const id = parseNumericId((await params).id);
    if (id === null) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    const { data, error } = await validateRequest(req, schema);
    if (error) return error;
    try {
        const r = await sendCoupon(id, data.accountId, data.again);
        if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
        if (r.wa.status === "sent") return NextResponse.json({ ok: true }, { status: 201 });
        console.error("[coupon-whatsapp]", id, r.wa.status, r.wa.error);
        return NextResponse.json({ error: waProblem(r.wa.status) ?? "WhatsApp could not send it" }, { status: 502 });
    } catch (e) {
        return handleApiError(e, "Failed to send the coupon");
    }
}
