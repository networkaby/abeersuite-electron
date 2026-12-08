import Link from "next/link";
import { ArrowRight, ChevronRight, FileText, Headset, MessageCircle, Phone, RefreshCw, ShieldCheck, Trash2, Truck, UserRound, type LucideIcon } from "lucide-react";
import { auth } from "@/auth";
import MobileHeader from "@/modules/mobile/components/MobileHeader";
import AppSignOutButton from "@/modules/external/shopApp/AppSignOutButton";
import PortalProfileSwitch from "@/modules/external/portal/PortalProfileSwitch";
import { PORTAL_CHAT_HREF, portalNavItems } from "@/modules/external/portal/portalNav";
import ChatHeaderButton, { ChatUnreadCount } from "@/modules/external/portal/chat/ChatHeaderButton";
import { loadLoyaltyOn } from "@/modules/external/portal/portalWallet";
import PortalTitleWelcome from "@/modules/external/portal/PortalTitleWelcome";
import { loadPortalTierStatus } from "@/modules/external/portal/portalTierStatus";
import { loadPortalHomeCounts } from "@/modules/external/portal/portalHomeCounts";
import PortalWishlistChip from "@/modules/external/portal/PortalWishlistChip";
import { SCREEN_TONE, TILE_CHIP, TILE_TONE } from "@/modules/external/portal/portalTileStyle";
import { resolveActivePortalAccount } from "@/shared/lib/auth/portalActiveAccount";
import { APP, appLoginPath } from "@/modules/external/shopApp/appPaths";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import { chromeLinkTo } from "@/shared/lib/device/openInChrome";
import { LEGAL_LINKS } from "@/shared/lib/legal/legalContent";
import { AppVersionLine } from "@/shared/components/AppUpdateBar";
import { SHOP_APP_RELEASE } from "@/shared/lib/constants/appVersions";
import { SHOP_APP_APK, SHOP_APP_INSTALL, SHOP_APP_ON_PLAY, SHOP_APP_PLAY_URL, SHOP_NATIVE_UA } from "@/shared/lib/device/shopApp";

const ROW = "flex items-center gap-3 px-3 py-1.5 text-[15px] font-semibold text-[#0b1f4d] dark:text-white active:bg-muted";
const CARD = "overflow-hidden rounded-2xl border border-slate-200 bg-background shadow-sm dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10 [&>li]:ml-12 [&>li>a]:-ml-12";
const ICON_BOX = "flex size-7 shrink-0 items-center justify-center rounded-lg";
/** Policy icons by slug — the legal list carries none of its own. */
const LEGAL_ICON: Record<string, LucideIcon> = { "/terms": FileText, "/privacy": ShieldCheck, "/refunds": RefreshCw, "/shipping": Truck, "/delete-account": Trash2 };

/** Every portal screen has an app screen of the same name: /portal/bills → /m-shop-app/bills. */
const appHref = (portalHref: string) => `${APP}${portalHref.slice("/portal".length)}`;
/** The four most used, as tiles on top (as in Flipkart); the rest as a list. */
const TILES = ["/portal/orders", "/portal/bills", "/portal/repairs", "/portal/wishlist"];

/**
 * Account tab: who is signed in and the profile in use, quick tiles, every
 * other portal screen (the same list as the portal sidebar), help, policies,
 * Sign out. Signed out, it offers the sign-in instead.
 */
export default async function CustomerAppAccountPage() {
    const session = await auth();
    const user = session?.user as { kind?: string; name?: string | null; customerId?: string } | undefined;
    const signedIn = user?.kind === "customer";
    // The customer's title for the welcome — null when signed out or no tiers.
    const customerId = Number.parseInt(user?.customerId ?? "", 10);
    const active = signedIn && Number.isFinite(customerId) ? await resolveActivePortalAccount(customerId) : null;
    const [tierStatus, counts] = active
        ? await Promise.all([loadPortalTierStatus(active.active.accountId), loadPortalHomeCounts(customerId, active.active.accountId)])
        : [null, null];
    // Small numbers on the tiles, as on the portal home ("2 Active").
    const chipFor = (href: string): string | undefined => {
        const n = (c: number | undefined, label: string) => (c ? `${c} ${label}` : undefined);
        if (href === "/portal/orders") return n(counts?.activeOrders, "Active");
        if (href === "/portal/repairs") return n(counts?.openRepairs, "In Progress");
        if (href === "/portal/coupons") return n(counts?.coupons, counts?.coupons === 1 ? "Offer" : "Offers");
        if (href === "/portal/status") return tierStatus?.title || undefined;
        return undefined;
    };
    const tone = (href: string) => TILE_TONE[SCREEN_TONE[href] ?? "sky"];
    // Chat with us sits in the help card below, beside Call and WhatsApp.
    const SCREENS = signedIn ? portalNavItems(await loadLoyaltyOn()).filter((i) => i.href !== "/portal" && i.href !== PORTAL_CHAT_HREF) : [];
    const { phone, whatsapp } = COMPANY_DETAILS.contact;

    return (
        <>
            <MobileHeader title="Account" menu={false} actions={<ChatHeaderButton href={appHref(PORTAL_CHAT_HREF)} className="mr-1 active:bg-muted" />} />
            <main className="space-y-2.5 px-3.5 py-3">
                {signedIn ? (
                    <>
                        <div className="flex items-center gap-3">
                            <span className="flex size-12 items-center justify-center rounded-full bg-primary/12 text-primary">
                                <UserRound className="size-6" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-base font-semibold">{user.name ?? "Customer"}</p>
                                <Link href={`${APP}/profile`} className="text-xs text-primary">
                                    Edit profile
                                </Link>
                            </div>
                            <PortalProfileSwitch />
                        </div>
                        {tierStatus && <PortalTitleWelcome name={user.name ?? "Customer"} status={tierStatus} href={`${APP}/status`} />}
                        <div className="grid grid-cols-2 gap-2">
                            {SCREENS.filter((sc) => TILES.includes(sc.href)).map(({ href, label, icon: Icon }) => {
                                const chip = chipFor(href);
                                return (
                                    <Link
                                        key={href}
                                        href={appHref(href)}
                                        className="flex min-w-0 items-center gap-2 rounded-2xl border border-border/70 bg-background px-2.5 py-1.5 shadow-sm active:scale-[0.98] active:bg-muted"
                                    >
                                        <span className={`${ICON_BOX} ${tone(href).icon}`}>
                                            <Icon className="size-[18px]" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[15px] font-bold text-[#0b1f4d] dark:text-white">{label.replace(/^My /, "")}</span>
                                            {chip ? (
                                                <span className={`${TILE_CHIP} ${tone(href).chip} mt-0.5 inline-block max-w-full truncate !px-2 !py-0 text-[11px]`}>{chip}</span>
                                            ) : href === "/portal/wishlist" ? (
                                                <PortalWishlistChip className={`${TILE_CHIP} ${tone(href).chip} mt-0.5 inline-block !px-2 !py-0 text-[11px]`} />
                                            ) : null}
                                        </span>
                                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
                                            <ArrowRight className="size-3.5" />
                                        </span>
                                    </Link>
                                );
                            })}
                        </div>
                        <ul className={CARD}>
                            {SCREENS.filter((sc) => !TILES.includes(sc.href)).map(({ href, label, icon: Icon }) => {
                                const chip = chipFor(href);
                                return (
                                    <li key={href}>
                                        <Link href={appHref(href)} className={ROW}>
                                            <span className={`${ICON_BOX} ${tone(href).icon}`}>
                                                <Icon className="size-[18px]" />
                                            </span>
                                            <span className="flex-1">{label}</span>
                                            {chip && <span className={`${TILE_CHIP} ${tone(href).chip}`}>{chip}</span>}
                                            <ChevronRight className="size-4 text-slate-500" />
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </>
                ) : (
                    <div className="space-y-3 rounded-2xl border border-border/70 bg-background p-4">
                        <p className="text-base font-semibold">Sign in to see your orders, bills and repairs</p>
                        <Link
                            href={appLoginPath(`${APP}/account`)}
                            className="flex h-12 items-center justify-center rounded-xl bg-primary text-[15px] font-semibold text-primary-foreground active:opacity-90"
                        >
                            Sign in
                        </Link>
                    </div>
                )}

                <div className="rounded-2xl bg-[linear-gradient(160deg,#0d3a9e_0%,#1658d6_70%,#1e6cf0_100%)] p-4 text-white shadow-md">
                    <Link href={appHref(PORTAL_CHAT_HREF)} className="flex items-start gap-3">
                        <Headset className="size-7 shrink-0 text-sky-200" />
                        <span className="min-w-0 flex-1">
                            <span className="block text-base font-bold">Need Help?</span>
                            <span className="block text-sm text-blue-100">Chat with us free, in the app — we reply here.</span>
                        </span>
                        <ChatUnreadCount />
                    </Link>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <Link href={appHref(PORTAL_CHAT_HREF)} className="inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-sm font-bold text-blue-700 shadow active:opacity-90">
                            Chat Now <ArrowRight className="size-4" />
                        </Link>
                        <a href={`tel:${phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold ring-1 ring-white/25 active:bg-white/25">
                            <Phone className="size-4" /> Call
                        </a>
                        <a href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`} className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold ring-1 ring-white/25 active:bg-white/25">
                            <MessageCircle className="size-4" /> WhatsApp
                        </a>
                    </div>
                </div>

                <ul className={CARD}>
                    {LEGAL_LINKS.map((l) => {
                        const Icon = LEGAL_ICON[l.href] ?? FileText;
                        return (
                        <li key={l.href}>
                            <Link href={`${APP}/policy${l.href}`} className={ROW}>
                                <span className={`${ICON_BOX} bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-200`}>
                                    <Icon className="size-[18px]" />
                                </span>
                                <span className="flex-1">{l.label}</span>
                                <ChevronRight className="size-4 text-slate-500" />
                            </Link>
                        </li>
                        );
                    })}
                </ul>

                {signedIn && <AppSignOutButton />}
                <AppVersionLine uaTag={SHOP_NATIVE_UA} release={SHOP_APP_RELEASE} installUrl={chromeLinkTo(COMPANY_DETAILS.sites.shop, SHOP_APP_INSTALL)} apk={SHOP_APP_APK} playUrl={SHOP_APP_PLAY_URL} playOnly={SHOP_APP_ON_PLAY} />
            </main>
        </>
    );
}
