import "server-only";
import { createHash } from "crypto";
import { Prisma } from "@/generated/prisma/client";
import { prismaWhereSaved } from "@/shared/lib/prisma/prismaClient";
import { normalizeAds, type ShopAd } from "@/shared/lib/shop/ads";

/**
 * Saving the storefront ad list (OrgDefaults.storefrontAdsJson). The list is one
 * JSON value that two writers share — Campaigns → Shop Ads (saves the whole
 * list) and Claude (/api/agent/ads, one ad at a time) — so every save is a
 * compare-and-swap: it only lands if the stored list is still the one it read.
 *
 * `version` is a short hash of the cleaned list. The office page sends back the
 * version it loaded; a mismatch means someone else saved since, and the page is
 * told to reload instead of silently putting the old list back.
 */

export class AdsChangedError extends Error {
    constructor() {
        super("The ads were changed somewhere else since you opened them. Reload, then make your change again.");
    }
}

export function adsVersion(ads: ShopAd[]): string {
    return createHash("sha1").update(JSON.stringify(ads)).digest("hex").slice(0, 16);
}

/** The ad list as saved now (the database saves go to — never a lagging replica), with its version. */
export async function readShopAdsSaved(): Promise<{ ads: ShopAd[]; version: string; raw: Prisma.JsonValue | null }> {
    const od = await prismaWhereSaved().orgDefaults.findUnique({ where: { id: 1 }, select: { storefrontAdsJson: true } });
    if (!od) throw new Error("Org settings row is missing");
    const ads = normalizeAds(od.storefrontAdsJson);
    return { ads, version: adsVersion(ads), raw: od.storefrontAdsJson };
}

/**
 * Change the list and save it, only if nobody saved in between.
 *  - `expectedVersion` given (the office page): a mismatch throws AdsChangedError.
 *  - not given (Claude, one ad at a time): re-reads and re-applies, up to 3 tries.
 * `change` gets a fresh copy of the list each try; what it returns is cleaned by normalizeAds.
 */
export async function changeShopAds<T>(
    change: (ads: ShopAd[]) => { ads: ShopAd[]; result: T },
    expectedVersion?: string,
): Promise<{ ads: ShopAd[]; version: string; result: T }> {
    const db = prismaWhereSaved();
    for (let attempt = 0; attempt < 3; attempt++) {
        const { ads, version, raw } = await readShopAdsSaved();
        if (expectedVersion !== undefined && version !== expectedVersion) throw new AdsChangedError();
        const { ads: next, result } = change(ads.map((a) => ({ ...a, sizes: [...a.sizes] })));
        const clean = normalizeAds(next);
        const { count } = await db.orgDefaults.updateMany({
            where: { id: 1, storefrontAdsJson: raw === null ? { equals: Prisma.DbNull } : { equals: raw as Prisma.InputJsonValue } },
            data: { storefrontAdsJson: clean as unknown as Prisma.InputJsonValue },
        });
        if (count === 1) return { ads: clean, version: adsVersion(clean), result };
        if (expectedVersion !== undefined) throw new AdsChangedError();
    }
    throw new AdsChangedError();
}
