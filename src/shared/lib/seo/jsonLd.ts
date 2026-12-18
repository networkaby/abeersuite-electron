/**
 * JSON-LD structured data for the public storefront.
 *
 * Builders only — pure, no React, no prisma — so a route can compose the object
 * and hand it to `<JsonLd />`. Everything is derived from COMPANY_DETAILS and
 * the product's own public shape, so the markup can never claim something the
 * visible page does not say. That equivalence is the whole point: Google treats
 * structured data that contradicts the rendered page as spam.
 *
 * Only the storefront emits these. The internal build is noindex end to end
 * (see lib/appMode.ts), so describing it to a crawler would be pointless.
 */
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import type { ShopProductPublic } from "@/shared/lib/shop/productPublic";
import { productPath } from "@/shared/lib/shop/productPublic";

const { sites, address, contact } = COMPANY_DETAILS;

/** Stable node ids so the graph nodes can reference each other. */
const ORG_ID = `${sites.shop}/#organization`;
const SITE_ID = `${sites.shop}/#website`;
const STORE_ID = `${sites.shop}/#store`;

const postalAddress = {
    "@type": "PostalAddress",
    streetAddress: [address.line1, address.line2].filter(Boolean).join(", "),
    addressLocality: address.city,
    addressRegion: address.state,
    postalCode: address.pin,
    addressCountry: "IN",
};

/** Configured social profiles only — an empty string is "not set", not a link. */
const sameAs = Object.values(COMPANY_DETAILS.social).filter((url) => url.length > 0);

/**
 * The site-level graph: who we are, what the website is, and the physical shop.
 *
 * Three nodes rather than one because they answer different questions — the
 * Organization is the legal entity behind both hostnames, the WebSite is this
 * storefront, and the Store is the counter a customer can actually walk into.
 * Emitted once, on the store home page.
 */
export function buildSiteLd() {
    return {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "Organization",
                "@id": ORG_ID,
                name: COMPANY_DETAILS.brandName,
                legalName: COMPANY_DETAILS.legalName,
                url: sites.shop,
                description: COMPANY_DETAILS.description,
                logo: `${sites.shop}${COMPANY_DETAILS.logoUrl}`,
                address: postalAddress,
                vatID: COMPANY_DETAILS.tax.gstin,
                contactPoint: {
                    "@type": "ContactPoint",
                    contactType: "customer support",
                    telephone: contact.phone,
                    email: contact.supportEmail,
                    areaServed: "IN",
                    availableLanguage: ["en", "hi", "as"],
                },
                ...(sameAs.length > 0 ? { sameAs } : {}),
            },
            {
                "@type": "WebSite",
                "@id": SITE_ID,
                url: sites.shop,
                name: COMPANY_DETAILS.brandName,
                publisher: { "@id": ORG_ID },
                inLanguage: "en-IN",
            },
            {
                "@type": "Store",
                "@id": STORE_ID,
                name: COMPANY_DETAILS.brandName,
                parentOrganization: { "@id": ORG_ID },
                url: sites.shop,
                image: `${sites.shop}${COMPANY_DETAILS.logoUrl}`,
                telephone: contact.phone,
                email: contact.supportEmail,
                address: postalAddress,
                priceRange: "₹₹",
                currenciesAccepted: COMPANY_DETAILS.currencyCode,
                // Same hours the legal pages and Google Business Profile show (Friday closed).
                openingHoursSpecification: {
                    "@type": "OpeningHoursSpecification",
                    dayOfWeek: COMPANY_DETAILS.openingHours.days,
                    opens: COMPANY_DETAILS.openingHours.opens,
                    closes: COMPANY_DETAILS.openingHours.closes,
                },
            },
        ],
    };
}

/**
 * A single product offer.
 *
 * `price` comes from the same `pricePaise` the page renders, so the markup and
 * the visible price can never drift apart. Availability mirrors the storefront's
 * own resolution rather than raw stock — a backorderable item is genuinely
 * orderable, and saying otherwise would cost a valid listing.
 */
/**
 * The customer app, for the /app install page. No aggregateRating: Google treats
 * a hand-copied Play rating as fake review markup.
 */
export function buildAppLd(playUrl: string) {
    return {
        "@context": "https://schema.org",
        "@type": "MobileApplication",
        name: COMPANY_DETAILS.brandName,
        operatingSystem: "Android",
        applicationCategory: "ShoppingApplication",
        installUrl: playUrl,
        url: `${sites.shop}/app`,
        publisher: { "@id": ORG_ID },
        offers: { "@type": "Offer", price: "0", priceCurrency: COMPANY_DETAILS.currencyCode },
    };
}

/**
 * The page's place in the shop — "Shop › IT Products › Mouse › this product" —
 * as Google's breadcrumb trail. `path` is site-relative; the last crumb (the
 * page itself) may leave it out.
 */
export function buildBreadcrumbLd(crumbs: { name: string; path?: string }[]) {
    return {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: crumbs.map((c, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: c.name,
            ...(c.path ? { item: `${sites.shop}${c.path}` } : {}),
        })),
    };
}

const NON_RETURNABLE = new Set(COMPANY_DETAILS.policies.nonReturnableCategories.map((c) => c.toLowerCase()));

/** The product's category, its own group or any parent group is on the no-returns list. */
function isNonReturnable(p: ShopProductPublic): boolean {
    return [p.category, p.groupName, ...p.categoryPath].some((c) => !!c && NON_RETURNABLE.has(c.toLowerCase()));
}

export function buildProductLd(p: ShopProductPublic) {
    const url = `${sites.shop}${productPath(p)}`;
    const images = p.galleryUrls.length > 0 ? p.galleryUrls : p.imageUrl ? [p.imageUrl] : [];

    const availability = !p.orderable
        ? "https://schema.org/OutOfStock"
        : p.stockStatus === "backorder"
          ? "https://schema.org/BackOrder"
          : "https://schema.org/InStock";

    return {
        "@context": "https://schema.org",
        "@type": "Product",
        name: p.displayName,
        url,
        // Same id as <g:id> in the Merchant Center feed, so Google ties this page
        // to that offer. MPN only with a brand — the feed's own rule.
        sku: String(p.id),
        ...(p.brand && p.modelNo ? { mpn: p.modelNo } : {}),
        ...(p.description ? { description: p.description } : {}),
        ...(images.length > 0 ? { image: images } : {}),
        ...(p.category ? { category: p.category } : {}),
        ...(p.brand ? { brand: { "@type": "Brand", name: p.brand } } : {}),
        // Offers without a real price are worse than no offers — Google rejects
        // the listing and the page loses its Product markup entirely.
        ...(p.pricePaise > 0
            ? {
                  offers: {
                      "@type": "Offer",
                      url,
                      price: (p.pricePaise / 100).toFixed(2),
                      priceCurrency: COMPANY_DETAILS.currencyCode,
                      availability,
                      itemCondition: "https://schema.org/NewCondition",
                      seller: { "@id": ORG_ID },
                      // Same window the Returns page states (policies.returnWindowDays), or
                      // "no returns" for its "What we cannot take back" categories. Nothing
                      // about who pays return shipping — the page does not say it here.
                      hasMerchantReturnPolicy: isNonReturnable(p)
                          ? {
                                "@type": "MerchantReturnPolicy",
                                applicableCountry: "IN",
                                returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
                            }
                          : {
                                "@type": "MerchantReturnPolicy",
                                applicableCountry: "IN",
                                returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
                                merchantReturnDays: COMPANY_DETAILS.policies.returnWindowDays,
                            },
                  },
              }
            : {}),
    };
}
