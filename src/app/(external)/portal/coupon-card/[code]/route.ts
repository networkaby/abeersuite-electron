import { cardForLink } from "@/modules/coupons/lib/couponCard";

// GET /portal/coupon-card/<code> — the picture WhatsApp fetches for a coupon
// message: one coupon, or the list of an offer reply. Open to anyone holding
// the link; see couponCardUrl.
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
    const card = await cardForLink((await params).code);
    if (!card) return new Response("Not found", { status: 404 });
    card.headers.set("cache-control", "public, max-age=3600");
    return card;
}
