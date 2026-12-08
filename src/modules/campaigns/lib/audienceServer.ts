import "server-only";
import { unstable_cache } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { CUSTOMER_SALE_VOUCHER_TYPES } from "@/shared/lib/constants/accounting";
import { parseRules, type AudienceRules } from "./audience";
import { segmentRules } from "./customerSegments";

// Who is in an audience or a segment (built-in, or saved as a CustomerFilter of
// kind SEGMENT) — all are rules. A segment that is gone matches nobody.
// Rules: audience.ts. Every rule runs as a set query in the DB (no query per
// customer); the answer is cached for AUDIENCE_CACHE_SECONDS so the page's live
// count and a send moments later read the same figure once.
//
// For the Broadcast sender (sendCampaign.ts): call resolveAudience(audienceId)
// to get Person ids, then drop the ones who said no on that channel
// (MarketingOptOut / EmailOptOut) and keep those you can reach (devices,
// phones, emails). Consent is deliberately not applied here.

const AUDIENCE_CACHE_SECONDS = 120;

const daysAgo = (days: number | null) => (days ? new Date(Date.now() - days * 86_400_000) : undefined);

/** Posted customer sales, optionally since a date — the base of the bought / spent rules. */
function salesWhere(days: number | null, product?: Prisma.InvProductWhereInput): Prisma.VoucherDetailWhereInput {
    const since = daysAgo(days);
    return {
        partyType: "customer",
        partyId: { not: null },
        universalVoucher: {
            status: "POSTED",
            type: { in: [...CUSTOMER_SALE_VOUCHER_TYPES] },
            ...(since ? { date: { gte: since } } : {}),
            ...(product ? { inventoryLines: { some: { product } } } : {}),
        },
    };
}

async function buyerIds(days: number | null, product?: Prisma.InvProductWhereInput): Promise<number[]> {
    const rows = await prisma.voucherDetail.findMany({ where: salesWhere(days, product), select: { partyId: true }, distinct: ["partyId"] });
    return rows.flatMap((r) => (r.partyId != null ? [r.partyId] : []));
}

function boughtIds(rule: NonNullable<AudienceRules["bought"]>): Promise<number[]> {
    const productOr: Prisma.InvProductWhereInput[] = [];
    if (rule.skus.length) productOr.push({ sku: { in: rule.skus } });
    if (rule.categoryIds.length) productOr.push({ categoryId: { in: rule.categoryIds } });
    return buyerIds(rule.days, productOr.length ? { OR: productOr } : undefined);
}

/** Person filter for the spent rule: `in` for a minimum, `notIn` for a maximum alone. */
async function spentFilter(rule: NonNullable<AudienceRules["spent"]>): Promise<Prisma.PersonWhereInput | null> {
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

/** A segment key's rules: a built-in one, or `saved:<id>` read from CustomerFilter. */
async function rulesForKey(key: string): Promise<AudienceRules | null> {
    const saved = /^saved:(\d+)$/.exec(key);
    if (!saved) return segmentRules(key);
    const row = await prisma.customerFilter.findFirst({ where: { id: Number(saved[1]), kind: "SEGMENT" }, select: { rulesJson: true } });
    return row ? parseRules(row.rulesJson) : null;
}

/**
 * The rules as Person filters — segment keys expanded into their own rules.
 * `depth` stops a saved segment that picks segments from looping: one level only.
 */
async function personFilters(rules: AudienceRules, depth = 0): Promise<Prisma.PersonWhereInput[]> {
    const and: Prisma.PersonWhereInput[] = [];
    if (rules.customerGroupIds.length) and.push({ customerGroupId: { in: rules.customerGroupIds } });
    if (rules.pincodes.length) and.push({ addresses: { some: { pincode: { in: rules.pincodes } } } });
    if (rules.reach.push) and.push({ pushSubscriptions: { some: {} } });
    if (rules.reach.phone) and.push({ phones: { some: {} } });
    if (rules.reach.email) and.push({ emails: { some: {} } });

    const [bought, notBought, spent, segs] = await Promise.all([
        rules.bought ? boughtIds(rules.bought) : null,
        rules.notBought ? buyerIds(rules.notBought.days) : null,
        rules.spent ? spentFilter(rules.spent) : null,
        depth > 1
            ? []
            : Promise.all(rules.segments.map(rulesForKey)).then((list) =>
                  Promise.all(list.map((r) => (r ? personFilters(r, depth + 1) : [{ id: -1 }]))),
              ),
    ]);
    if (bought) and.push({ id: { in: bought } });
    if (notBought) and.push({ id: { notIn: notBought } });
    if (spent) and.push(spent);
    for (const s of segs) and.push(...s);
    return and;
}

async function computeIds(rules: AudienceRules): Promise<number[]> {
    const and = [{ isActive: true }, ...(await personFilters(rules))];
    const rows = await prisma.person.findMany({ where: { AND: and }, select: { id: true }, orderBy: { id: "asc" } });
    return rows.map((r) => r.id);
}

const cachedIds = unstable_cache(
    async (rulesKey: string) => computeIds(JSON.parse(rulesKey) as AudienceRules),
    ["campaigns:audience-ids"],
    { revalidate: AUDIENCE_CACHE_SECONDS },
);

/** Person ids matching these rules (active customers only; consent not applied). */
export function resolveRules(rules: AudienceRules): Promise<number[]> {
    return cachedIds(JSON.stringify(rules));
}

/** A few of the matched customers by name, for the preview list. */
export async function sampleCustomers(ids: number[], take = 30) {
    return prisma.person.findMany({
        where: { id: { in: ids.slice(-500) } },
        select: { id: true, name: true, phones: { select: { phone: true }, take: 1, orderBy: { isPrimary: "desc" } } },
        orderBy: { id: "desc" },
        take,
    });
}

/**
 * Person ids in a saved audience, ascending. Throws if the audience is gone.
 * Consent is NOT applied — the sender filters per channel.
 */
export async function resolveAudience(audienceId: number): Promise<number[]> {
    const row = await prisma.customerFilter.findUnique({ where: { id: audienceId }, select: { rulesJson: true } });
    if (!row) throw new Error(`Audience ${audienceId} not found`);
    return resolveRules(parseRules(row.rulesJson));
}

/** How many customers a saved audience holds right now. */
export async function countAudience(audienceId: number): Promise<number> {
    return (await resolveAudience(audienceId)).length;
}
