import "server-only";
import { unstable_cache } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { CUSTOMER_SALE_VOUCHER_TYPES } from "@/shared/lib/constants/accounting";
import { parseRules, type SegmentRules } from "./segment";

// Who is in a segment. Rules: segment.ts. Every rule runs as a set query in the
// DB (no query per customer); the answer is cached for SEGMENT_CACHE_SECONDS so
// the page's live count and a send moments later read the same figure once.
//
// For the Broadcast sender (sendCampaign.ts): call resolveSegment(segmentId) to
// get Person ids, then drop the ones who said no on that channel
// (MarketingOptOut / EmailOptOut) and keep those you can reach (devices,
// phones, emails). Consent is deliberately not applied here.

const SEGMENT_CACHE_SECONDS = 120;

const daysAgo = (days: number | null) => (days ? new Date(Date.now() - days * 86_400_000) : undefined);

/** Posted customer sales, optionally since a date — the base of the bought / spent rules. */
function salesWhere(days: number | null): Prisma.VoucherDetailWhereInput {
    const since = daysAgo(days);
    return {
        partyType: "customer",
        partyId: { not: null },
        universalVoucher: {
            status: "POSTED",
            type: { in: [...CUSTOMER_SALE_VOUCHER_TYPES] },
            ...(since ? { date: { gte: since } } : {}),
        },
    };
}

async function boughtIds(rule: NonNullable<SegmentRules["bought"]>): Promise<number[]> {
    const base = salesWhere(rule.days);
    const productOr: Prisma.InvProductWhereInput[] = [];
    if (rule.skus.length) productOr.push({ sku: { in: rule.skus } });
    if (rule.categoryIds.length) productOr.push({ categoryId: { in: rule.categoryIds } });
    const where: Prisma.VoucherDetailWhereInput = productOr.length
        ? { ...base, universalVoucher: { ...(base.universalVoucher as Prisma.UniversalVoucherWhereInput), inventoryLines: { some: { product: { OR: productOr } } } } }
        : base;
    const rows = await prisma.voucherDetail.findMany({ where, select: { partyId: true }, distinct: ["partyId"] });
    return rows.map((r) => r.partyId!).filter((id) => id != null);
}

/** Person filter for the spent rule: `in` for a minimum, `notIn` for a maximum alone. */
async function spentFilter(rule: NonNullable<SegmentRules["spent"]>): Promise<Prisma.PersonWhereInput | null> {
    if (rule.min == null && rule.max == null) return null;
    const sums = await prisma.voucherDetail.groupBy({
        by: ["partyId"],
        where: salesWhere(rule.days),
        _sum: { totalAmount: true },
    });
    const total = (s: (typeof sums)[number]) => Number(s._sum.totalAmount ?? 0);
    if (rule.min != null && rule.min > 0) {
        const ids = sums.filter((s) => total(s) >= rule.min! && (rule.max == null || total(s) <= rule.max)).map((s) => s.partyId!);
        return { id: { in: ids } };
    }
    // No minimum: everyone at or under the maximum, never-bought included.
    const over = sums.filter((s) => total(s) > rule.max!).map((s) => s.partyId!);
    return { id: { notIn: over } };
}

async function computeIds(rules: SegmentRules): Promise<number[]> {
    const and: Prisma.PersonWhereInput[] = [{ isActive: true }];
    if (rules.customerGroupIds.length) and.push({ customerGroupId: { in: rules.customerGroupIds } });
    if (rules.pincodes.length) and.push({ addresses: { some: { pincode: { in: rules.pincodes } } } });
    if (rules.reach.push) and.push({ pushSubscriptions: { some: {} } });
    if (rules.reach.phone) and.push({ phones: { some: {} } });
    if (rules.reach.email) and.push({ emails: { some: {} } });

    const [bought, spent] = await Promise.all([
        rules.bought ? boughtIds(rules.bought) : null,
        rules.spent ? spentFilter(rules.spent) : null,
    ]);
    if (bought) and.push({ id: { in: bought } });
    if (spent) and.push(spent);

    const rows = await prisma.person.findMany({ where: { AND: and }, select: { id: true }, orderBy: { id: "asc" } });
    return rows.map((r) => r.id);
}

const cachedIds = unstable_cache(
    async (rulesKey: string) => computeIds(JSON.parse(rulesKey) as SegmentRules),
    ["campaigns:segment-ids"],
    { revalidate: SEGMENT_CACHE_SECONDS },
);

/** Person ids matching these rules (active customers only; consent not applied). */
export function resolveRules(rules: SegmentRules): Promise<number[]> {
    return cachedIds(JSON.stringify(rules));
}

/**
 * Person ids in a saved segment, ascending. Throws if the segment is gone.
 * Consent is NOT applied — the sender filters per channel.
 */
export async function resolveSegment(segmentId: number): Promise<number[]> {
    const seg = await prisma.campaignSegment.findUnique({ where: { id: segmentId }, select: { rulesJson: true } });
    if (!seg) throw new Error(`Segment ${segmentId} not found`);
    return resolveRules(parseRules(seg.rulesJson));
}

/** How many customers a saved segment holds right now. */
export async function countSegment(segmentId: number): Promise<number> {
    return (await resolveSegment(segmentId)).length;
}
