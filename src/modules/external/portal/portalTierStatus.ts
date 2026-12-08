import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { resolveTierForAccount } from "@/shared/lib/pricing";
import { loadPartyPricing } from "@/modules/pricing-strategy/lib/groupPricingServer";

/** One spend period as the customer sees it: where they stand and the next step up. */
export type PortalTierPeriod = {
    id: number;
    name: string;
    fromDay: number;
    toDay: number;
    /** Posted spend inside the bracket (₹). */
    spend: number;
    /** Level held now, null when the first level is not reached yet. */
    level: { name: string; pct: number; minSpend: number } | null;
    /** The next level up and the rupees still to spend; null at the top. */
    next: { name: string; pct: number; minSpend: number; needed: number } | null;
};

export type PortalTierStatus = {
    /** "Season Gold" — the customer's title (resolveTierTitles → customerTitle). */
    title: string;
    /** Σ of every period's %. Shown as "up to", on eligible products. */
    totalPct: number;
    periods: PortalTierPeriod[];
    /** The cheapest step up across periods, and the total it would give. */
    closest: { periodName: string; levelName: string; needed: number; totalPct: number } | null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

async function compute(accountId: number): Promise<PortalTierStatus | null> {
    const [{ benefits }, ctx] = await Promise.all([
        loadPartyPricing(prisma, accountId),
        resolveTierForAccount(prisma, accountId),
    ]);
    // Tier switched off for this customer (group / no-discount flag) → no screen.
    if (!benefits.tier) return null;

    // A "current sale only" period is a first-bill offer with no history — nothing to climb.
    const ladders = ctx.tierPeriodInputs.filter((p) => !p.currentSaleOnly && p.levels.length > 0);
    if (ladders.length === 0) return null;

    const periods: PortalTierPeriod[] = ladders
        .sort((a, b) => a.fromDay - b.fromDay)
        .map((p) => {
            const asc = [...p.levels].sort((a, b) => a.minSpend - b.minSpend);
            const held = [...asc].reverse().find((l) => p.spend >= l.minSpend) ?? null;
            const up = asc.find((l) => l.minSpend > p.spend) ?? null;
            return {
                id: p.id,
                name: p.name,
                fromDay: p.fromDay,
                toDay: p.toDay,
                spend: round2(p.spend),
                level: held ? { name: held.name, pct: held.discountPct, minSpend: held.minSpend } : null,
                next: up ? { name: up.name, pct: up.discountPct, minSpend: up.minSpend, needed: round2(up.minSpend - p.spend) } : null,
            };
        });

    const totalPct = round2(periods.reduce((s, p) => s + (p.level?.pct ?? 0), 0));
    // Only a slice starting today counts a purchase made now; older slices fill
    // as bills age, so they are never the "spend now" target.
    const step = periods
        .filter((p) => p.next && p.fromDay === 0)
        .sort((a, b) => a.next!.needed - b.next!.needed)[0];

    return {
        title: ctx.tier.badgeLevelName,
        totalPct,
        periods,
        closest: step?.next
            ? {
                  periodName: step.name,
                  levelName: step.next.name,
                  needed: step.next.needed,
                  totalPct: round2(totalPct - (step.level?.pct ?? 0) + step.next.pct),
              }
            : null,
    };
}

/**
 * One profile's spend-tier standing for the customer app's My Status — title,
 * the "up to" % and how every period adds to it, and the cheapest next step.
 * Kept a minute per profile, the same freshness as My Wallet.
 */
export const loadPortalTierStatus = unstable_cache(compute, ["portal:tier-status"], { revalidate: 60 });
