import type { Metadata } from "next";
import { Fragment, type ReactNode } from "react";
import { loadStorefrontProductsLive, pickDealOfTheDay, pickDeals, pickFeatured } from "@/shared/lib/shop/storefrontProducts";
import { forCatalogue, inStockFirst } from "@/shared/lib/shop/browse";
import { dailyPick, loadBrowseTiles, type BrowseTile, type BrowseTiles } from "@/shared/lib/shop/browseTiles";
import type { ShopProductPublic } from "@/shared/lib/shop/productPublic";
import { STORE_PAGE_HEADING } from "@/shared/lib/shop/storeContent";
import {
    resolveHomeSections,
    activeSlides,
    HOME_BRAND_LIMIT,
    HOME_TILE_LIMIT,
    toHeroSlide,
    toPromoBanner,
    type HomeSectionInstance,
} from "@/shared/lib/shop/homeLayout";
import { loadHomeLayout } from "@/shared/lib/shop/loadHomeLayout";
import { loadShopAdContext } from "@/shared/lib/shop/adContext";
import type { ShopAdContext } from "@/shared/lib/shop/ads";
import { businessTodayIso } from "@/shared/lib/format/formatDate";
import HeroCarousel from "@/modules/external/store/HeroCarousel";
import TrustStrip from "@/modules/external/store/TrustStrip";
import CategoryShowcase from "@/modules/external/store/CategoryShowcase";
import PromoBanners from "@/modules/external/store/PromoBanners";
import DealOfTheDay from "@/modules/external/store/DealOfTheDay";
import MoreProductRows from "@/modules/external/shop/MoreProductRows";
import ProductRail from "@/modules/external/shop/ProductRail";
import BrandStrip from "@/modules/external/store/BrandStrip";
import ShopCatalogClient from "@/modules/external/shop/ShopCatalogClient";
import { BuyAgainRail, RecentlyViewedRail } from "@/modules/external/shop/PersonalRails";
import { BEST_SELLERS_POOL, loadBestSellers } from "@/shared/lib/shop/salesSignals";
import WalkInBanner from "@/modules/external/shop3d/WalkInBanner";
import { shop3dOnShow } from "@/modules/external/shop3d/shop3dOnShow";
import { SHOP_3D_PATH } from "@/shared/lib/constants/shop3d";
import JsonLd from "@/shared/components/JsonLd";
import { buildSiteLd } from "@/shared/lib/seo/jsonLd";

// Title and description live in the layout. Only the canonical belongs here:
// this page reads ?q= and ?category=, so without it every search term and
// category filter is a separately indexable copy of the home page.
export const metadata: Metadata = {
    alternates: { canonical: "/" },
};

/**
 * A section's daily handful: the biggest few stay, the rest rotate by date,
 * so the page feels fresh yet is one stable, cacheable page per day.
 */
function todaysTiles(all: BrowseTile[], limit: number, todayIso: string, salt: string) {
    return dailyPick(all, limit, todayIso, salt).map((t) => ({ name: t.name, count: t.count, fallbackImageUrl: t.imageUrl, href: t.href }));
}

type PageData = {
    /** Every category / collection tile; each section takes its own daily handful. */
    tiles: BrowseTiles;
    featured: ShopProductPublic[];
    bestSellers: ShopProductPublic[];
    deals: ShopProductPublic[];
    dealOfTheDay: ShopProductPublic | null;
    products: ShopProductPublic[];
    /** The same, plus sold-out ones when the visitor searched. */
    searched: ShopProductPublic[];
    allCategories: string[];
    query: string;
    initialCategory: string;
    /** The catalog section fills its row gaps from this, like /shop. */
    adContext: ShopAdContext;
    /** The sections on the page today — "More product rows" skips what they already show. */
    sections: HomeSectionInstance[];
};

/**
 * Render one resolved section. Every section is self-complete: a hero
 * carousel is this one instance's own slide list, a promo strip is its own
 * banner list — nothing is assembled from sibling sections.
 *
 * Slides are filtered by their own display period, so an out-of-season slide
 * drops out of the rotation while the rest keep showing. Every branch is
 * defensive: a section with nothing left to show renders nothing rather than
 * an empty shell, since `resolveHomeSections` only checked the section's own
 * schedule/priority, not whether its content was ever filled in.
 */
function renderSection(inst: HomeSectionInstance, data: PageData, todayIso: string): ReactNode {
    const { content } = inst;
    switch (inst.type) {
        case "hero": {
            const slides = activeSlides(content, todayIso).map(toHeroSlide);
            return slides.length > 0 ? <HeroCarousel slides={slides} /> : null;
        }
        case "promoBanner":
        case "shopByNeed":
        case "serviceBlock":
        case "storeLocator":
        case "whatsappStrip": {
            const banners = activeSlides(content, todayIso).map(toPromoBanner);
            return banners.length > 0 ? <PromoBanners banners={banners} columns={content.columns ?? 1} /> : null;
        }
        case "trustStrip":
            return <TrustStrip items={content.items} />;
        case "categoryShowcase":
            return (
                <CategoryShowcase
                    categories={todaysTiles(data.tiles.categories, content.limit ?? HOME_TILE_LIMIT, todayIso, "categories")}
                    eyebrow={content.eyebrow}
                    title={content.title}
                    subtitle={content.subtitle}
                    moreHref={data.tiles.categories.length > (content.limit ?? HOME_TILE_LIMIT) ? "/shop?view=categories" : undefined}
                    moreLabel="More categories"
                />
            );
        case "collectionShowcase":
            return (
                <CategoryShowcase
                    categories={todaysTiles(data.tiles.collections, content.limit ?? HOME_TILE_LIMIT, todayIso, "collections")}
                    eyebrow={content.eyebrow ?? "Collections"}
                    title={content.title ?? "Shop by collection"}
                    subtitle={content.subtitle ?? "Ready-made picks for how you use them."}
                    moreHref={data.tiles.collections.length > (content.limit ?? HOME_TILE_LIMIT) ? "/shop?view=collections" : undefined}
                    moreLabel="More collections"
                />
            );
        case "productRail": {
            // Only "featured" and "deals" have real product-selection logic
            // wired up so far — other rail kinds are addable/schedulable
            // already, but render nothing until their picking rule exists.
            const products =
                content.railKind === "deals"
                    ? data.deals
                    : content.railKind === "featured"
                      ? data.featured
                      : content.railKind === "bestSellers"
                        ? data.bestSellers.slice(0, 8)
                        : null;
            if (!products) return null;
            return (
                <ProductRail
                    id={inst.id}
                    eyebrow={content.eyebrow}
                    title={content.title ?? "Products"}
                    subtitle={content.subtitle}
                    products={products}
                    accent={content.accent === "amber" ? "primary" : (content.accent ?? "primary")}
                />
            );
        }
        case "moreProducts": {
            const has = (type: HomeSectionInstance["type"]) => data.sections.some((s) => s.type === type);
            const rail = (kind: string) => data.sections.some((s) => s.type === "productRail" && s.content.railKind === kind);
            const shown = [
                ...(rail("deals") ? data.deals : []),
                ...(rail("featured") ? data.featured : []),
                ...(rail("bestSellers") ? data.bestSellers.slice(0, 8) : []),
                ...(has("dealOfTheDay") && data.dealOfTheDay ? [data.dealOfTheDay] : []),
            ];
            return (
                <MoreProductRows
                    products={data.products}
                    bestSellers={rail("bestSellers") ? [] : data.bestSellers}
                    shown={shown.map((p) => p.id)}
                    todayIso={todayIso}
                    collectionTiles={data.tiles.collections}
                    // The full catalogue has its own ad spots; one ad must not show twice.
                    adContext={has("fullCatalog") ? undefined : data.adContext}
                    buyAgain={!has("recentPurchases")}
                    recentlyViewed={!has("recentlyViewed")}
                />
            );
        }
        case "dealOfTheDay":
            return <DealOfTheDay product={data.dealOfTheDay} eyebrow={content.eyebrow} title={content.title} />;
        case "brandStrip":
            return <BrandStrip eyebrow={content.eyebrow} title={content.title} limit={content.limit ?? HOME_BRAND_LIMIT} todayIso={todayIso} />;
        case "fullCatalog":
            return (
                <ShopCatalogClient
                    products={data.searched}
                    allCategories={data.allCategories}
                    initialQuery={data.query}
                    initialCategory={data.initialCategory}
                    title={content.title}
                    adContext={data.adContext}
                />
            );
        // Not wired up yet — addable/schedulable in Customize Home, but the
        // data they need (cart, view history, order history, coupons)
        // doesn't exist on the storefront yet.
        // Per-visitor rows load in the browser, so this page stays one cacheable page.
        case "recentPurchases":
            return <BuyAgainRail eyebrow={content.eyebrow} title={content.title} subtitle={content.subtitle} />;
        case "recentlyViewed":
            return <RecentlyViewedRail className="border-b border-border/60" />;
        case "couponStrip":
        case "wishlistNudge":
        case "cartPreview":
        case "abandonedCart":
        case "relatedAlternatives":
            return null;
    }
}

export default async function StoreHomePage({
    searchParams,
}: {
    searchParams: Promise<{ q?: string; category?: string; adPreview?: string }>;
}) {
    const sp = await searchParams;
    const initialCategory = sp.category && sp.category !== "" ? sp.category : "all";

    const [all, instances, adContext, tiles, walkIn] = await Promise.all([
        loadStorefrontProductsLive(),
        loadHomeLayout(),
        loadShopAdContext(sp),
        loadBrowseTiles(),
        shop3dOnShow(),
    ]);
    const products = forCatalogue(all);
    // The catalog section answers ?q=, and a search still finds a sold-out product, last.
    const searched = sp.q?.trim() ? inStockFirst(all) : products;
    const bestSellers = await loadBestSellers(products, BEST_SELLERS_POOL);

    const todayIso = businessTodayIso();
    const allCategories = [...new Set(searched.map((p) => p.category))];
    const winners = resolveHomeSections(instances, todayIso);
    const data: PageData = {
        sections: winners,
        tiles,
        bestSellers,
        featured: dailyPick(pickFeatured(products, 24), 8, todayIso, "featured", 2),
        deals: pickDeals(products),
        dealOfTheDay: pickDealOfTheDay(products),
        products,
        searched,
        allCategories,
        query: sp.q ?? "",
        initialCategory,
        adContext,
    };

    return (
        <main>
            {/* Organization + WebSite + Store, emitted once for the whole site. */}
            <JsonLd data={buildSiteLd()} />

            {/* The page's single h1 — see STORE_PAGE_HEADING for why it is hidden. */}
            <h1 className="sr-only">{STORE_PAGE_HEADING}</h1>

            {/* After the first section (the hero), so the shop still opens the way it always did. */}
            {winners.map((inst, i) => (
                <Fragment key={inst.id}>
                    {renderSection(inst, data, todayIso)}
                    {walkIn && i === 0 && (
                        <div className="mx-auto max-w-6xl px-3 py-4 sm:px-4 sm:py-6">
                            <WalkInBanner href={SHOP_3D_PATH} />
                        </div>
                    )}
                </Fragment>
            ))}
        </main>
    );
}
