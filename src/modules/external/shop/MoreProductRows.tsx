import ProductRail from "@/modules/external/shop/ProductRail";
import AdUnit from "@/modules/external/shop/ads/AdUnit";
import { BuyAgainRail, RecentlyViewedRail } from "@/modules/external/shop/PersonalRails";
import { AdPicker, type ShopAdContext } from "@/shared/lib/shop/ads";
import type { BrowseTile } from "@/shared/lib/shop/browseTiles";
import { groupHref } from "@/shared/lib/shop/groupTree";
import { BUDGET_PAISE, buildMoreRows } from "@/shared/lib/shop/hubRails";
import type { ShopProductPublic } from "@/shared/lib/shop/productPublic";
import { formatRupeesFromPaise } from "@/shared/lib/format/moneyInr";

/**
 * Best sellers, the biggest categories, an ad strip and low-price picks — the
 * rows that keep the home page and /shop from looking empty. Products in
 * `shown` (rows the page already draws) are never repeated.
 */
export default function MoreProductRows({
    products,
    bestSellers,
    shown,
    todayIso,
    categoryTiles,
    adContext,
    buyAgain = true,
    recentlyViewed = true,
}: {
    products: ShopProductPublic[];
    /** Pass more than one row's worth: those already in `shown` drop out. */
    bestSellers: ShopProductPublic[];
    shown: Iterable<number>;
    todayIso: string;
    categoryTiles: BrowseTile[];
    /** Absent = no ad strip (the page has its own ad spots). */
    adContext?: ShopAdContext;
    /** Off when the page already has that row as its own section. */
    buyAgain?: boolean;
    recentlyViewed?: boolean;
}) {
    const shownIds = [...shown];
    const rows = buildMoreRows(products, bestSellers, todayIso, shownIds);
    const onPage = [rows.bestSellers, rows.budget, ...rows.categories.map((c) => c.items)].flat().map((p) => p.id);
    const strip = adContext
        ? new AdPicker(adContext.ads, {
              todayIso: adContext.todayIso,
              products,
              onPageProductIds: [...shownIds, ...onPage],
              seed: adContext.adSeed,
              showPlaceholders: adContext.adPreview,
          }).pickTopStrip()
        : null;
    const categoryRail = (c: (typeof rows.categories)[number]) => (
        <ProductRail
            key={c.name}
            eyebrow="Shop by category"
            title={c.name}
            products={c.items}
            seeAllHref={categoryTiles.find((t) => t.name === c.name)?.href ?? groupHref({ name: c.name, slug: null })}
            seeAllLabel={`See all ${c.name}`}
        />
    );

    return (
        <>
            <ProductRail
                eyebrow="Best sellers"
                title="What customers are buying"
                products={rows.bestSellers}
                seeAllHref={null}
            />
            {buyAgain ? <BuyAgainRail /> : null}
            {rows.categories.slice(0, 2).map(categoryRail)}
            {strip?.top || strip?.mobileTop ? (
                <div className="mx-auto max-w-6xl border-b border-border/60 px-3 py-8 sm:px-4">
                    {strip.top ? <AdUnit ad={strip.top} className="hidden sm:flex" /> : null}
                    {strip.mobileTop ? <AdUnit ad={strip.mobileTop} className="sm:hidden" /> : null}
                </div>
            ) : null}
            <ProductRail
                eyebrow="Easy on the pocket"
                title={`Under ${formatRupeesFromPaise(BUDGET_PAISE).replace(/\.00$/, "")}`}
                products={rows.budget}
                seeAllHref={null}
            />
            {rows.categories.slice(2).map(categoryRail)}
            {recentlyViewed ? <RecentlyViewedRail className="border-b border-border/60" /> : null}
        </>
    );
}
