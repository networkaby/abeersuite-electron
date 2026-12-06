import type { Metadata, Viewport } from "next";
import NativeAppReady from "@/modules/mobile/components/NativeAppReady";
import CustomerAppShell from "@/modules/external/shopApp/CustomerAppShell";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import { chromeLinkTo } from "@/shared/lib/device/openInChrome";
import { SHOP_APP_APK, SHOP_APP_INSTALL, SHOP_APP_ON_PLAY, SHOP_APP_PLAY_URL, SHOP_APP_THEME, SHOP_NATIVE_UA } from "@/shared/lib/device/shopApp";
import AppUpdateBar from "@/shared/components/AppUpdateBar";
import StorefrontTracking from "@/modules/external/shop/StorefrontTracking";
import { SHOP_APP_RELEASE } from "@/shared/lib/constants/appVersions";

export const metadata: Metadata = {
    title: { absolute: COMPANY_DETAILS.brandName },
    // App screens, not web pages: the website (/, /shop) is what search engines get.
    robots: { index: false, follow: false },
};

// Draw under the status bar and gesture bar, so the top bar and the tab bar can
// pad themselves by env(safe-area-inset-*) — without "cover" those read 0.
export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: [
        { media: "(prefers-color-scheme: light)", color: SHOP_APP_THEME.light },
        { media: "(prefers-color-scheme: dark)", color: SHOP_APP_THEME.dark },
    ],
};

/**
 * The customer app — the screens the Android shell (`shop-app-native/`) opens.
 * Phone-only and separate from the website, which stays as it is for browsers.
 * No session read here, so Home and Categories stay cached pages; the Account
 * tab reads the session itself.
 */
export default function CustomerAppLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <NativeAppReady />
            {/* Install page on the dotted shop address, so the link leaves the app's WebView for Chrome. */}
            <AppUpdateBar uaTag={SHOP_NATIVE_UA} release={SHOP_APP_RELEASE} installUrl={chromeLinkTo(COMPANY_DETAILS.sites.shop, SHOP_APP_INSTALL)} apk={SHOP_APP_APK} playUrl={SHOP_APP_PLAY_URL} playOnly={SHOP_APP_ON_PLAY} />
            <CustomerAppShell>{children}</CustomerAppShell>
            {/* Settings → Tracking Codes, which tag each hit "app" (user agent) so GA4 tells app customers from website ones. */}
            <StorefrontTracking />
        </>
    );
}
