import AppHomeHeader from "@/modules/external/shopApp/AppHomeHeader";
import AppHeroSwiper from "@/modules/external/shopApp/AppHeroSwiper";
import AppProductRail from "@/modules/external/shopApp/AppProductRail";
import AppRecentlyViewed from "@/modules/external/shopApp/AppRecentlyViewed";
import { BrandRow, CategoryStrip, DealsGrid, HomeSection } from "@/modules/external/shopApp/AppHomeSections";
import { loadStorefrontProductsLive, pickDeals, pickFeatured, storefrontCategories } from "@/shared/lib/shop/storefrontProducts";
import AppSuggested from "@/modules/external/shopApp/AppBrowseGrid";
import { browseProducts, forCatalogue, NO_FILTERS } from "@/shared/lib/shop/browse";
import { SHOP_LIST_PART } from "@/shared/lib/constants/paging";
import { loadShopBrands } from "@/shared/lib/shop/shopBrands";
import { loadHomeLayout } from "@/shared/lib/shop/loadHomeLayout";
import { activeSlides, resolveHomeSections, toHeroSlide } from "@/shared/lib/shop/homeLayout";
import { businessTodayIso } from "@/shared/lib/format/formatDate";
import WalkInBanner from "@/modules/external/shop3d/WalkInBanner";
import { shop3dOnShow } from "@/modules/external/shop3d/shop3dOnShow";
import { APP, appProductsPath } from "@/modules/external/shopApp/appPaths";
import { unstable_cache } from "next/cache";

// Rendered on request, never at build time: the build must not read the catalogue
// (on a schema release the build DB lacks the new columns). Product
// words and photos, layout and brands are saved 5 minutes; price and stock are read live.
export const dynamic = "force-dynamic";

const loadHomeLayoutCached = unstable_cache(loadHomeLayout, ["shop-app:home-layout"], { revalidate: 300 });
const loadShopBrandsCached = unstable_cache(loadShopBrands, ["shop-app:brands"], { revalidate: 300 });

/**
 * App Home, laid out like Flipkart / Amazon: brand-colour top bar with
 * delivery pincode and search, a swipeable category row, sliding banners,
 * Deals for you (2×2), Top picks, Recently viewed, Shop by brand, then every
 * product as a grid that loads more as it is scrolled, in stock first. The banners are the website hero's
 * own slides (Customize Home), so one edit updates both.
 */
export default async function CustomerAppHomePage() {
    const [products, instances, brands, walkIn] = await Promise.all([loadStorefrontProductsLive(), loadHomeLayoutCached(), loadShopBrandsCached(), shop3dOnShow()]);
    const todayIso = businessTodayIso();
    const hero = resolveHomeSections(instances, todayIso).find((i) => i.type === "hero");
    const slides = hero ? activeSlides(hero.content, todayIso).map(toHeroSlide) : [];
    const ready = forCatalogue(products);
    const deals = pickDeals(ready);
    const picks = pickFeatured(ready);
    const suggested = browseProducts(products, { q: "", sort: "relevance", ...NO_FILTERS }, 0, SHOP_LIST_PART);

    return (
        // Grey page, white section cards — the usual shopping-app look.
        <div className="min-h-dvh bg-muted/60">
            <AppHomeHeader />
            <CategoryStrip categories={storefrontCategories(products)} />
            <div className="space-y-2 pb-4">
                {walkIn && (
                    <div className="bg-background px-3 pb-1">
                        <WalkInBanner href={`${APP}/3d`} />
                    </div>
                )}
                <div className="bg-background pb-3">
                    <AppHeroSwiper slides={slides} />
                </div>
                {deals.length > 0 && (
                    <HomeSection title="Deals for you" href={appProductsPath()}>
                        <DealsGrid products={deals} />
                    </HomeSection>
                )}
                {picks.length > 0 && (
                    <div className="bg-background py-3">
                        <AppProductRail title="Top picks" products={picks} />
                    </div>
                )}
                <AppRecentlyViewed />
                {brands.length > 0 && (
                    <HomeSection title="Shop by brand">
                        <BrandRow brands={brands} />
                    </HomeSection>
                )}
                {products.length > 0 && (
                    <HomeSection title="Suggested for you" href={appProductsPath()}>
                        <AppSuggested first={suggested} />
                    </HomeSection>
                )}
            </div>
        </div>
    );
}
