import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import { getOrganisation } from "@/shared/lib/org/getOrganisation";
import { loadCurrencySymbol } from "@/shared/lib/format/currencySymbol.server";
import { loadPartyPricing } from "@/modules/pricing-strategy/lib/groupPricingServer";
import { TIER_SPEND_VOUCHER_TYPES } from "@/shared/lib/pricing/tierSpend";
import { getWaTemplateDraft } from "@/shared/lib/whatsapp/waTemplateStore";
import { WA_CALL_BUTTON, fillBody } from "@/shared/lib/whatsapp/billTemplates";
import { loadCustomerCoupons } from "./customerCoupons";
import { couponListCardUrl } from "./couponCard";
import { buildOfferCaption, buildOfferReply } from "./offerReply";

/** The template kind (wording + switch) and the Message.billKind of an offer reply. */
export const OFFER_REPLY_KIND = "COUPON_OFFERS" as const;

/** No posted sale on any channel yet — the same rule the POS sale uses. */
export async function isNewCustomer(accountId: number): Promise<boolean> {
    return (await prisma.voucherDetail.count({
        where: { universalVoucher: { partyAccountId: accountId, status: "POSTED", type: { in: [...TIER_SPEND_VOUCHER_TYPES] } } },
    })) === 0;
}

/** The offer reply for one customer: every coupon that may apply to them. A
 *  number we do not know counts as a new customer. A party whose group gets no
 *  coupons is told there are none, as at the counter. */
export async function offerReply(d: { customerName: string | null; accountId: number | null }): Promise<{ text: string; photo: { link: string; plainText: string } | null }> {
    await loadCurrencySymbol();
    const [draft, all, isNew, party] = await Promise.all([
        getWaTemplateDraft(OFFER_REPLY_KIND),
        loadCustomerCoupons(d.accountId),
        d.accountId == null ? true : isNewCustomer(d.accountId),
        loadPartyPricing(prisma, d.accountId),
    ]);
    const coupons = party.benefits.coupons
        ? all.filter((c) => c.eligibility === "ANY" || (c.eligibility === "NEW") === isNew)
        : [];
    const customer = d.customerName?.trim() || "there";
    const shop = getOrganisation().brandName;
    const reply = {
        // The saved line announces a list; with no coupon there is none to announce.
        greeting: coupons.length ? fillBody(draft.body, { customer, shop }) : `Hi ${customer} 👋 No coupon is running right now.`,
        coupons,
        link: `${COMPANY_DETAILS.sites.shop}/portal/coupons`,
        // With +91 and no spaces WhatsApp makes it a tap-to-call link.
        phone: WA_CALL_BUTTON.phone,
    };
    const words = buildOfferReply(reply);
    const link = await couponListCardUrl(coupons.map((c) => c.id));
    return link ? { text: buildOfferCaption(reply), photo: { link, plainText: words } } : { text: words, photo: null };
}
