import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { formatInrLoose } from "@/shared/lib/format/moneyInr";
import { loadCurrencySymbol } from "@/shared/lib/format/currencySymbol.server";
import { normalizeMobile10 } from "@/shared/lib/auth/portalIdentifier";
import { getOrganisation } from "@/shared/lib/org/getOrganisation";
import { WA_MARKETING_RATE_RUPEES } from "@/shared/lib/constants/campaigns";
import { isMarketingOptedOut } from "@/shared/lib/consent/marketingOptOut";
import { loadPartyPricing } from "@/modules/pricing-strategy/lib/groupPricingServer";
import { recordBillMessage, replyWindowOpen } from "@/modules/message/lib/customerMessages";
import { WA_APP_LINK, WA_COPY_CODE_MAX, fillBody, waSendHint, type WaFieldValues } from "@/shared/lib/whatsapp/billTemplates";
import { getApprovedWaTemplate, getWaTemplateDraft, waSendState } from "@/shared/lib/whatsapp/waTemplateStore";
import { isBillSendConfigured, sendTextWithAppButton } from "@/shared/lib/whatsapp/metaTemplates";
import { isSupplierAccount, sendPushAndWhatsApp } from "@/shared/lib/whatsapp/notifyBill";
import { sendWithFallback, type WaOutcome } from "@/shared/lib/whatsapp/waSendOutcome";
import { couponCardUrl } from "./couponCard";
import { couponLastDay, couponShareBlock, couponTerms, couponUseAt, couponValueText } from "./couponShare";
import { isNewCustomer } from "./offerReplyServer";
import type { CouponSendPreview } from "./couponSendTypes";

/**
 * Staff send one coupon to one customer on WhatsApp. Inside the 24-hour window
 * the words go as plain text (free, no approval needed); otherwise as the
 * approved COUPON template (Meta's marketing rate). Every rule is checked here,
 * for the preview and again at Send.
 */
const KIND = "COUPON" as const;

const named = { select: { name: true } };
const phonesSelect = { select: { phone: true }, orderBy: [{ isPrimary: "desc" as const }, { id: "asc" as const }] };

async function prepare(couponId: number, accountId: number) {
    await loadCurrencySymbol();
    const [c, acct] = await Promise.all([
        prisma.coupon.findUnique({
            where: { id: couponId },
            include: {
                freeProduct: { select: { name: true } },
                buyProduct: { select: { name: true } },
                rules: { orderBy: { id: "asc" }, select: { kind: true, product: named, brand: named, group: named, category: named } },
                _count: { select: { redemptions: { where: { reversedAt: null } } } },
            },
        }),
        prisma.account.findUnique({
            where: { id: accountId },
            select: { person: { select: { name: true, phones: phonesSelect } }, company: { select: { name: true, phones: phonesSelect } } },
        }),
    ]);
    const party = acct?.person ?? acct?.company ?? null;
    if (!c || !party) return null;

    const phone = party.phones.map((p) => normalizeMobile10(p.phone)).find((p) => p) ?? null;
    const [window, sendState, configured, supplier, optedOut, pricing, usedByCustomer, last, config] = await Promise.all([
        phone ? replyWindowOpen(phone) : null,
        waSendState(KIND),
        isBillSendConfigured(),
        isSupplierAccount(accountId),
        phone ? isMarketingOptedOut("WHATSAPP", phone) : false,
        loadPartyPricing(prisma, accountId),
        c.perCustomerLimit == null ? 0 : prisma.couponRedemption.count({ where: { couponId, accountId, reversedAt: null } }),
        phone
            ? prisma.message.findFirst({
                where: { phone, direction: "OUT", billKind: KIND, billRefId: couponId, OR: [{ status: null }, { status: { not: "failed" } }] },
                orderBy: { occurredAt: "desc" },
                select: { occurredAt: true },
            })
            : null,
        prisma.couponConfig.findUnique({ where: { id: 1 }, select: { maxTotalDiscountPct: true, maxCouponDiscountPct: true } }),
    ]);
    const caps = [config?.maxTotalDiscountPct, config?.maxCouponDiscountPct].flatMap((p) => (p == null ? [] : [Number(p)]));
    const free = window?.open ?? false;

    const why = async (): Promise<string | null> => {
        const blocked = couponShareBlock(c, c._count.redemptions);
        if (blocked) return blocked;
        if (!c.code && c.applyMode !== "AUTO") return "This coupon has no code to send";
        if (c.ownerAccountId != null && c.ownerAccountId !== accountId) return "This coupon belongs to another customer";
        if (!phone) return "This customer has no mobile number";
        if (supplier) return "This party is a supplier — coupons go to customers only";
        if (!pricing.benefits.coupons) return "This customer does not get coupons (no-discount, or their customer group)";
        if (c.perCustomerLimit != null && usedByCustomer >= c.perCustomerLimit) return "This customer has already used this coupon";
        if (c.eligibility !== "ANY" && (c.eligibility === "NEW") !== (await isNewCustomer(accountId))) {
            return c.eligibility === "NEW" ? "This coupon is for new customers only" : "This coupon is for returning customers only";
        }
        if (optedOut) return "This customer replied STOP — no offers on WhatsApp";
        if (!configured) return "WhatsApp sending is not set up";
        // Switched off stops both ways; a missing approval stops only the paid one.
        if (sendState === "off" || (!free && sendState !== "ready")) return waSendHint(sendState);
        // The paid template's Copy code button must carry a code, and a short one.
        if (!free && !c.code) return "This coupon has no code — add one to send it, or send it within 24 hours of the customer's message";
        if (!free && c.code!.length > WA_COPY_CODE_MAX) return `The code is longer than ${WA_COPY_CODE_MAX} characters — WhatsApp's Copy code button cannot carry it`;
        return null;
    };

    const values: WaFieldValues = {
        customer: party.name.trim() || "Customer",
        shop: getOrganisation().brandName,
        app: WA_APP_LINK,
        offer: couponValueText(c),
        code: c.code ?? "Not needed, applies by itself",
        minBill: Number(c.minBillValue ?? 0) > 0 ? formatInrLoose(Number(c.minBillValue)) : "No minimum",
        validTill: c.endsAt ? couponLastDay(c.endsAt) : "No end date",
        useAt: couponUseAt(c.channels),
        terms: couponTerms(c, caps.length ? Math.min(...caps) : null),
        billNo: "", amount: "", date: "", device: "", subject: "", prevBalance: "", balance: "", link: "",
    };
    const draft = (await getApprovedWaTemplate(KIND))?.draft ?? (await getWaTemplateDraft(KIND));
    const preview: CouponSendPreview = {
        customer: values.customer,
        phone,
        text: fillBody(draft.body, values),
        free,
        cost: free ? 0 : WA_MARKETING_RATE_RUPEES,
        problem: await why(),
        sentAt: last?.occurredAt.toISOString() ?? null,
    };
    // The picture in words: for our own chat copy, and when the picture cannot go.
    const inWords = `*Offer: ${values.offer}*\n🎟️ CODE: *${values.code}*\nMinimum bill: ${values.minBill}\nValid till: ${values.validTill}\n\n${preview.text}`;
    return { preview, values, card: couponCardUrl(c), inWords, fromNumberId: window?.fromNumberId ?? null };
}

/** What would go out, and why it cannot; null = no such coupon or customer. */
export async function previewCoupon(couponId: number, accountId: number): Promise<CouponSendPreview | null> {
    return (await prepare(couponId, accountId))?.preview ?? null;
}

export type SendCouponResult = { ok: true; wa: WaOutcome } | { ok: false; status: number; error: string };

export async function sendCoupon(couponId: number, accountId: number, again: boolean): Promise<SendCouponResult> {
    const p = await prepare(couponId, accountId);
    if (!p) return { ok: false, status: 404, error: "Coupon or customer not found" };
    const { preview, values, card, inWords } = p;
    if (preview.problem || !preview.phone) return { ok: false, status: 409, error: preview.problem ?? "This customer has no mobile number" };
    if (preview.sentAt && !again) return { ok: false, status: 409, error: "This coupon was already sent to this customer" };
    const phone = preview.phone;

    if (preview.free) {
        const wa = await sendWithFallback(() => sendTextWithAppButton(phone, preview.text, p.fromNumberId, { link: card, plainText: inWords }));
        if (wa.messageId) {
            await recordBillMessage({ mobile10: phone, externalId: wa.messageId, billKind: KIND, billRefId: couponId, body: inWords });
        }
        return { ok: true, wa };
    }
    // personId null: WhatsApp only — app offers are Campaigns' job.
    const { wa } = await sendPushAndWhatsApp({
        kind: KIND, refId: couponId, linkCode: "", personId: null,
        phones: [{ phone, isPrimary: true, verifiedAt: null }],
        values, push: { title: "", body: "" }, summary: inWords, headerImage: card,
    });
    return { ok: true, wa };
}
