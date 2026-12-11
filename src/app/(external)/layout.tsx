import type { Metadata, Viewport } from "next";
import ExternalRootShell from "@/modules/external/ExternalRootShell";
import StorefrontTracking from "@/modules/external/shop/StorefrontTracking";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import { SHOP_APP_MANIFEST, SHOP_APP_THEME } from "@/shared/lib/device/shopApp";
import { SITE_TITLE_TEMPLATE } from "@/shared/lib/seo/meta";

export const metadata: Metadata = {
    // A plain string here would switch the root's "%s · Network Service" template
    // off for every customer page (they showed bare "Gaming", "Shop"), so the
    // template is repeated. The default itself still gets the brand from the root.
    title: { default: "Customer portal", template: SITE_TITLE_TEMPLATE },
    description:
        "Network Service customer portal and online storefront for computer hardware purchases, repair tracking, invoices, warranties, and account sign-in.",
    applicationName: COMPANY_DETAILS.brandName,
    // The customer app (shop + portal) — installable, with bill notifications.
    manifest: SHOP_APP_MANIFEST,
    // iPhone has no manifest install: "Add to Home Screen" reads these instead.
    appleWebApp: { capable: true, title: COMPANY_DETAILS.brandName },
    // The shop's own tab icon — the root favicon.ico is the office's.
    icons: { icon: "/shop-icon-192.png", apple: "/shop-icon-192.png" },
};

export const viewport: Viewport = {
    themeColor: [
        { media: "(prefers-color-scheme: light)", color: SHOP_APP_THEME.light },
        { media: "(prefers-color-scheme: dark)", color: SHOP_APP_THEME.dark },
    ],
};

export default function ExternalLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <ExternalRootShell>{children}</ExternalRootShell>
            {/* Settings → Tracking Codes on every customer page — store, shop, legal,
                sign-in, /app and portal (never office or staff, which sit outside this group). */}
            <StorefrontTracking />
        </>
    );
}
