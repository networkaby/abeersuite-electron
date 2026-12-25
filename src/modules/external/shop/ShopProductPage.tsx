import type { Metadata } from "next";
import Link from "next/link";
import { productPath, type ShopProductPublic } from "@/shared/lib/shop/productPublic";
import ProductDetailView from "@/modules/external/shop/ProductDetailView";
import ProductRail from "@/modules/external/shop/ProductRail";
import { NoteViewed, RecentlyViewedRail } from "@/modules/external/shop/PersonalRails";
import AdUnit from "@/modules/external/shop/ads/AdUnit";
import { standsIn3D } from "@/modules/external/shop3d/loadShop3D";
import { similarProducts, SIMILAR_PRODUCTS_LIMIT } from "@/shared/lib/shop/similarProducts";
import { loadShopAdContext } from "@/shared/lib/shop/adContext";
import { loadStorefrontProductsLive } from "@/shared/lib/shop/storefrontProducts";
import { forCatalogue } from "@/shared/lib/shop/browse";
import { buildBridgeRows } from "@/shared/lib/shop/productRelations";
import { buildCompatRows } from "@/shared/lib/shop/compatibility";
import { buildVariantOptions } from "@/shared/lib/shop/variants";
import { loadBoughtTogether } from "@/shared/lib/shop/salesSignals";
import { dailyPick } from "@/shared/lib/shop/browseTiles";
import { businessTodayIso } from "@/shared/lib/format/formatDate";
import { groupHref, loadShopGroupIndex } from "@/shared/lib/shop/groupCategory";
import { AdPicker } from "@/shared/lib/shop/ads";
import { ChevronRight } from "lucide-react";
import JsonLd from "@/shared/components/JsonLd";
import { buildBreadcrumbLd, buildProductLd } from "@/shared/lib/seo/jsonLd";
import { metaDescription } from "@/shared/lib/seo/meta";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";

// The customer's product page, at the root: `/hp-15-laptop` (or `/123` by id).
// Served by `src/app/(external)/(shop)/[slug]/page.tsx`, which tries a product
// first. Staff preview a product (draft or live) on /preview/product/<id>
// instead, which draws the same ProductDetailView from the same loader.

export function shopProductMetadata(p: ShopProductPublic): Metadata {
    // The page shows the whole text; Google shows ~160 characters of this.
    const description = metaDescription(p.description);
    // A product is reachable by numeric id AND by slug. Point both at the slug
    // form so the two URLs are not indexed as two products.
    const canonical = productPath(p);
    const image = p.galleryUrls[0] ?? p.imageUrl ?? undefined;

    return {
        // Just the product name — the root template appends the brand, and
        // "· Shop" in between only eats characters Google will truncate.
        title: p.displayName,
        description,
        alternates: { canonical },
        // Next replaces the root's openGraph wholesale, so site name and locale
        // are restated here or the share preview loses them.
        openGraph: {
            type: "website",
            siteName: COMPANY_DETAILS.brandName,
            locale: COMPANY_DETAILS.locale,
            title: p.displayName,
            description,
            url: canonical,
            // The product's own photo beats the generic store card here — this
            // is the one page where the share preview should show the thing
            // being sold.
            images: image ? [{ url: image, alt: p.displayName }] : undefined,
        },
    };
}

export default async function ShopProductPage({
    product,
    handle,
    searchParams,
}: {
    product: ShopProductPublic;
    /** The URL segment as typed — an id-form link shows the permalink. */
    handle: string;
    searchParams: { adPreview?: string };
}) {
    // Similar = same office GROUP, widening up the ancestor chain only if the
    // leaf is thin. The previous implementation matched on the group's ROOT,
    // which pooled every mouse, keyboard, cabinet and monitor together (all root
    // at "IT Products") and fetched them unbounded — now that the catalogue is
    // actually classified that is 80+ cards on a single product page.
    // A few rows past the rail's limit are taken on purpose: they are what a
    // product ad on this page may pick from, since everything in the rail is
    // already on the page and an ad never repeats a visible product.
    const [adContext, groupIndex, all] = await Promise.all([
        loadShopAdContext(searchParams),
        loadShopGroupIndex(),
        loadStorefrontProductsLive(),
    ]);
    // The rows offer what can be bought now; the option buttons still show a sold-out variant.
    const catalogue = forCatalogue(all);
    const similarPool = similarProducts(product, catalogue, groupIndex, SIMILAR_PRODUCTS_LIMIT + 4);
    const similar = similarPool.slice(0, SIMILAR_PRODUCTS_LIMIT);
    // Collections bridge to OTHER groups: one row per collection the product
    // sits in (productRelations.ts). Built from the same catalogue.
    const bridges = buildBridgeRows(product, catalogue, similar.map((p) => p.id));
    // Real bills first: what customers actually bought with this (cached daily).
    const [together, in3D] = await Promise.all([loadBoughtTogether(product.id, catalogue), standsIn3D(product, all)]);
    // What fits what, from the products' "Compatible Models" (compatibility.ts) — printer ↔ ink, razor ↔ blade.
    const compat = buildCompatRows(product, catalogue);
    // "Recommended": same department, other categories, not already on the page.
    const onPage = new Set([
        product.id, ...similar.map((p) => p.id), ...together.map((p) => p.id), ...bridges.flatMap((r) => r.items.map((p) => p.id)),
        ...compat.forThis.map((p) => p.id), ...compat.sameFamily.map((p) => p.id), ...compat.fits.map((p) => p.id),
    ]);
    const department = product.categoryPath[0] ?? null;
    const recommended = dailyPick(
        catalogue.filter((p) => !onPage.has(p.id) && p.groupId !== product.groupId && (department == null || p.categoryPath[0] === department)),
        8,
        businessTodayIso(),
        `rec-${product.id}`,
        0
    );
    const pageAd = new AdPicker(adContext.ads, {
        todayIso: adContext.todayIso,
        products: similarPool,
        onPageProductIds: [product.id, ...similar.map((p) => p.id)],
        seed: adContext.adSeed,
        showPlaceholders: adContext.adPreview,
    }).pick("productPage");

    const canonicalPath = productPath(product);

    // Full group chain, department-first: Shop › IT Products › Mouse › …
    // Ancestors arrive nearest-first, so they are reversed to read top-down.
    // Each crumb goes to the group's own page when it has a slug.
    const group = product.groupId != null ? groupIndex.get(product.groupId) : undefined;
    const ownCrumb = { name: product.category, slug: group?.name === product.category ? group.slug : null };
    const crumbs = [...(group?.ancestors ?? []).slice().reverse(), ownCrumb];
    const categoryHref = groupHref(ownCrumb);

    return (
        <main className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
            {/* Built from the same `product` object the page renders, so the
                offer price and availability always match what the customer sees. */}
            <JsonLd data={buildProductLd(product)} />
            <JsonLd
                data={buildBreadcrumbLd([
                    { name: "Shop", path: "/shop" },
                    ...crumbs.map((c) => ({ name: c.name, path: groupHref(c) })),
                    { name: product.displayName },
                ])}
            />

            <nav className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground mb-8">
                <Link href="/shop" className="hover:text-foreground">
                    Shop
                </Link>
                {crumbs.map((c) => (
                    <span key={c.name} className="flex items-center gap-1">
                        <ChevronRight className="size-4 opacity-60" />
                        <Link href={groupHref(c)} className="hover:text-foreground">
                            {c.name}
                        </Link>
                    </span>
                ))}
                <ChevronRight className="size-4 opacity-60" />
                <span className="text-foreground font-medium line-clamp-1">{product.displayName}</span>
            </nav>

            {product.slug && /^\d+$/.test(decodeURIComponent(handle)) ? (
                <p className="mb-4 text-xs text-muted-foreground">
                    Permalink:{" "}
                    <Link href={canonicalPath} className="text-primary underline">
                        {canonicalPath}
                    </Link>
                </p>
            ) : null}

            <ProductDetailView product={product} variants={buildVariantOptions(product, all)} in3D={in3D} />
            <NoteViewed productId={product.id} />

            {pageAd ? <AdUnit ad={pageAd} className="mt-12" /> : null}

            {compat.forThis.length > 0 ? (
                <ProductRail
                    className="mt-16"
                    bordered={false}
                    eyebrow="Fits this"
                    title="Made for this one"
                    subtitle="Inks, parts and accessories that list this model"
                    products={compat.forThis}
                    seeAllHref={null}
                />
            ) : null}

            {compat.sameFamily.length > 0 ? (
                <ProductRail
                    className="mt-16"
                    bordered={false}
                    eyebrow="Goes with this"
                    title="For the same machine"
                    subtitle="Other colours and parts that fit the same models"
                    products={compat.sameFamily}
                    seeAllHref={null}
                />
            ) : null}

            {compat.fits.length > 0 ? (
                <ProductRail
                    className="mt-16"
                    bordered={false}
                    eyebrow="Works with"
                    title="Works with these"
                    subtitle="Models from this product's compatible list"
                    products={compat.fits}
                    seeAllHref={null}
                />
            ) : null}

            {together.length > 0 ? (
                <ProductRail
                    className="mt-16"
                    bordered={false}
                    eyebrow="Frequently bought together"
                    title="Customers also bought"
                    subtitle="Picked up on the same bill as this one"
                    products={together}
                    seeAllHref={null}
                />
            ) : null}

            <ProductRail
                className="mt-20 border-t border-border/80 pt-12"
                bordered={false}
                eyebrow="Similar products"
                title="More like this"
                subtitle={`Other items in ${product.category}`}
                products={similar}
                seeAllHref={categoryHref}
                seeAllLabel={`See all ${product.category}`}
            />

            {bridges.map((row) => (
                <ProductRail
                    key={row.collection}
                    className="mt-16"
                    bordered={false}
                    eyebrow={row.collection}
                    title={`Goes with this in ${row.collection}`}
                    subtitle={`From ${row.groups} other ${row.groups === 1 ? "category" : "categories"}`}
                    products={row.items}
                    seeAllHref={null}
                />
            ))}

            <ProductRail
                className="mt-16"
                bordered={false}
                eyebrow="Recommended"
                title="You may also like"
                subtitle={department ? `More from ${department}` : undefined}
                products={recommended}
                seeAllHref="/shop?view=categories"
                seeAllLabel="Explore categories"
            />

            <RecentlyViewedRail excludeId={product.id} className="mt-16" />
        </main>
    );
}
