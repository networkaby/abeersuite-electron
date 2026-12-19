/** GET /api/coupons/[id]/whatsapp — what the Send on WhatsApp dialog shows. */
export type CouponSendPreview = {
    customer: string;
    phone: string | null;
    /** The message under the coupon card, filled in. */
    text: string;
    /** The customer wrote in the last 24 hours — goes as plain text, no charge. */
    free: boolean;
    /** Rupees, an estimate; 0 when free. */
    cost: number;
    /** Why it cannot go; null = ready. */
    problem: string | null;
    /** When this customer last got this coupon. */
    sentAt: string | null;
};
