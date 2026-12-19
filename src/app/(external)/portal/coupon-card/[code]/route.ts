import { SAMPLE_CARD_CODE, couponCard, couponIdFromCardCode, sampleCouponCard } from "@/modules/coupons/lib/couponCard";

// GET /portal/coupon-card/<code> — the coupon picture WhatsApp fetches for a
// coupon message. Open to anyone holding the link; see couponCardUrl.
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
    const { code } = await params;
    const id = code === SAMPLE_CARD_CODE ? null : await couponIdFromCardCode(code);
    const card = code === SAMPLE_CARD_CODE ? await sampleCouponCard() : id === null ? null : await couponCard(id);
    if (!card) return new Response("Not found", { status: 404 });
    card.headers.set("cache-control", "public, max-age=3600");
    return card;
}
