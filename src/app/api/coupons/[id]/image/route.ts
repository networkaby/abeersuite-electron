import { requireAuth } from "@/shared/lib/auth/permissions";
import { parseNumericId } from "@/shared/lib/api/parseNumericId";
import { couponCard } from "@/modules/coupons/lib/couponCard";

// GET /api/coupons/[id]/image — the coupon card as a PNG, for staff: Share with
// image, Download image and the Send on WhatsApp preview.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const { response } = await requireAuth();
    if (response) return response;

    const id = parseNumericId((await params).id);
    const card = id === null ? null : await couponCard(id);
    if (!card) return new Response("Not found", { status: 404 });
    card.headers.set("cache-control", "private, no-cache");
    return card;
}
