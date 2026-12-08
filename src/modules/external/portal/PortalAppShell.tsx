"use client";

import Link from "next/link";
import { CUSTOMER_SIGN_OUT_PATH } from "@/shared/lib/constants/session";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useSession } from "next-auth/react";
import { signOutTo } from "@/shared/lib/auth/signOutTo";
import {
    ArrowRight,
    ChevronDown,
    CreditCard,
    Headset,
    LayoutDashboard,
    LogOut,
    MoreHorizontal,
    ShoppingBag,
    Ticket,
    UserRound,
    Receipt,
    X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LEGAL_LINKS } from "@/shared/lib/legal/legalContent";
import UserAvatar from "@/shared/components/UserAvatar";
import { PORTAL_CHAT_HREF, portalNavItems } from "@/modules/external/portal/portalNav";
import PortalShopButton from "@/modules/external/portal/PortalShopButton";
import ChatHeaderButton from "@/modules/external/portal/chat/ChatHeaderButton";
import PortalProfileSwitch from "@/modules/external/portal/PortalProfileSwitch";
import { usePortalAccountStore } from "@/store/external/portalAccountStore";

type PortalAppShellProps = {
    children: React.ReactNode;
    /** Loyalty programme on — My Wallet is listed only then. */
    loyaltyOn: boolean;
};


/** Phone bottom bar: four everyday tabs; "More" opens the full menu. */
const TAB_ITEMS = [
    { href: "/portal", label: "Home", icon: LayoutDashboard },
    { href: "/portal/orders", label: "Orders", icon: ShoppingBag },
    { href: "/portal/bills", label: "Bills", icon: Receipt },
    { href: "/portal/repairs", label: "Repairs", icon: Ticket },
] as const;

function isActive(pathname: string, href: string) {
    return pathname === href || (href !== "/portal" && pathname.startsWith(href));
}

/** Sign-up / password pages render bare — no sidebar for someone not signed in. */
const PORTAL_AUTH_PAGES = ["/portal/register", "/portal/forgot-password"];

function isPortalAuthPage(pathname: string) {
    return PORTAL_AUTH_PAGES.includes(pathname);
}

/** Main screens on top, the rest under a divider (as the reference design). */
const SIDEBAR_SPLIT_AFTER = "/portal/repairs";

function SidebarLink({ item, active, onNavigate }: { item: ReturnType<typeof portalNavItems>[number]; active: boolean; onNavigate?: () => void }) {
    const Icon = item.icon;
    return (
        <Link
            href={item.href}
            onClick={onNavigate}
            className={[
                "flex items-center gap-3 rounded-xl px-3 py-[7px] text-[14.5px] transition",
                active
                    ? "bg-gradient-to-r from-sky-400 to-blue-500 font-semibold text-white shadow-lg shadow-blue-950/30"
                    : "text-blue-50/90 hover:bg-white/10 hover:text-white",
            ].join(" ")}
        >
            <Icon className="size-5 shrink-0" />
            <span>{item.label}</span>
        </Link>
    );
}

function Sidebar({ pathname, loyaltyOn, onNavigate }: { pathname: string; loyaltyOn: boolean; onNavigate?: () => void }) {
    const items = portalNavItems(loyaltyOn);
    const split = items.findIndex((i) => i.href === SIDEBAR_SPLIT_AFTER) + 1 || items.length;
    return (
        <div className="relative isolate flex h-full flex-col overflow-hidden bg-[linear-gradient(165deg,#082463_0%,#0d3a9e_42%,#1658d6_78%,#1e6cf0_100%)] text-white">
            {/* Depth: soft glows + light swooshes, behind everything */}
            <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
                <div className="absolute -right-24 -top-24 size-72 rounded-full bg-sky-400/25 blur-3xl" />
                <div className="absolute -left-24 top-1/3 size-64 rounded-full bg-indigo-500/30 blur-3xl" />
                <div className="absolute -bottom-16 right-0 size-60 rounded-full bg-cyan-300/25 blur-3xl" />
                <svg className="absolute bottom-28 left-0 w-full" viewBox="0 0 256 120" preserveAspectRatio="none" fill="none">
                    <path d="M0 95 C 70 40, 150 120, 256 30" stroke="rgb(125 211 252 / 0.55)" strokeWidth="2.5" />
                    <path d="M0 110 C 80 60, 160 135, 256 50" stroke="rgb(255 255 255 / 0.18)" strokeWidth="8" />
                    <path d="M0 120 C 90 80, 170 140, 256 70 L256 120 Z" fill="rgb(56 189 248 / 0.12)" />
                </svg>
            </div>

            <div className="mx-4 flex items-center gap-3 border-b border-white/15 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-lg shadow-blue-950/30">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/logo.svg" alt="" className="size-full object-contain" />
                </span>
                <div className="min-w-0">
                    <p className="truncate text-base font-bold tracking-tight">Network Service</p>
                    <p className="truncate text-sm text-blue-100/85">Customer Portal</p>
                </div>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-2.5 [scrollbar-color:rgb(255_255_255/0.3)_transparent] [scrollbar-width:thin]">
                <div className="space-y-0.5">
                    {items.slice(0, split).map((item) => (
                        <SidebarLink key={item.href} item={item} active={isActive(pathname, item.href)} onNavigate={onNavigate} />
                    ))}
                </div>
                {split < items.length && <div className="mx-3 my-2 border-t border-white/15" />}
                <div className="space-y-0.5">
                    {items.slice(split).map((item) => (
                        <SidebarLink key={item.href} item={item} active={isActive(pathname, item.href)} onNavigate={onNavigate} />
                    ))}
                </div>
            </nav>

            <div className="px-3 pb-2">
                <div className="rounded-2xl border border-white/20 bg-white/10 p-3 shadow-xl shadow-blue-950/20 backdrop-blur-md">
                    <div className="flex items-start gap-3">
                        <Headset className="mt-0.5 size-6 shrink-0 text-sky-200" />
                        <div className="min-w-0">
                            <p className="font-bold">Need Help?</p>
                            <p className="mt-0.5 text-xs leading-snug text-blue-100/90 [@media(max-height:820px)]:hidden">
                                Chat with us about orders, repairs, bills and more.
                            </p>
                        </div>
                    </div>
                    <Link
                        href={PORTAL_CHAT_HREF}
                        onClick={onNavigate}
                        className="mt-2 inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1 text-sm font-bold text-blue-700 shadow hover:bg-blue-50"
                    >
                        Chat Now <ArrowRight className="size-4" />
                    </Link>
                </div>
            </div>
            <div className="space-y-1 px-4 pb-3 text-[11px] text-blue-100/70">
                <Link href="/shop" className="inline-flex items-center gap-1 hover:text-white">
                    <CreditCard className="size-3.5" />
                    Continue shopping
                </Link>
                <nav aria-label="Legal" className="flex flex-wrap gap-x-3 gap-y-0.5">
                    {LEGAL_LINKS.map((link) => (
                        <Link key={link.href} href={link.href} onClick={onNavigate} className="hover:text-white hover:underline">
                            {link.label}
                        </Link>
                    ))}
                </nav>
            </div>
        </div>
    );
}

export default function PortalAppShell({ children, loyaltyOn }: PortalAppShellProps) {
    const pathname = usePathname();
    const { data: session, status } = useSession();
    const [open, setOpen] = useState(false);
    const user = session?.user as { kind?: string; name?: string } | undefined;
    const isCustomer = user?.kind === "customer";
    // The store copy wins once loaded: it follows a rename or a new photo
    // straight away, while the session name only refreshes on next sign-in.
    const profile = usePortalAccountStore((s) => s.profile);
    const displayName = profile?.name ?? user?.name ?? "";

    if (isPortalAuthPage(pathname)) {
        return <div className="min-h-screen bg-background">{children}</div>;
    }

    return (
        <div className="min-h-screen bg-background">
            <header className="sticky top-0 z-30 border-b border-border/70 bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/80">
                <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-4">
                    <div className="flex min-w-0 items-center gap-2">
                        {/* Phones drop the title: the Home tab already leads here. */}
                        <Link href="/portal" className="hidden truncate text-sm font-semibold tracking-tight sm:inline">
                            Network Service Portal
                        </Link>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                        <PortalShopButton compact />
                        {isCustomer ? (
                            <>
                                <ChatHeaderButton href={PORTAL_CHAT_HREF} className="size-9 hover:bg-muted" />
                                <PortalProfileSwitch />
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button variant="ghost" size="sm" className="gap-1 px-1 sm:gap-2 sm:pl-1.5" aria-label="Account menu">
                                            <UserAvatar avatarUrl={profile?.avatarUrl} name={displayName || "Customer"} role={null} sizePx={26} />
                                            <span className="hidden max-w-[8rem] truncate sm:inline">{displayName || "My Account"}</span>
                                            <ChevronDown className="hidden size-3.5 shrink-0 opacity-60 sm:block" />
                                        </Button>
                                    </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                    <DropdownMenuItem asChild>
                                        <Link href="/portal/profile">
                                            <UserRound className="size-4" />
                                            My Profile
                                        </Link>
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                        variant="destructive"
                                        onClick={() => void signOutTo(CUSTOMER_SIGN_OUT_PATH)}
                                    >
                                        <LogOut className="size-4" />
                                        Sign out
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                                </DropdownMenu>
                            </>
                        ) : status === "unauthenticated" ? (
                            // Not while the session is still loading: a signed-in
                            // customer would see "Sign in" flash on every page.
                            <Button variant="outline" size="sm" asChild>
                                <Link href="/login">Sign in</Link>
                            </Button>
                        ) : null}
                    </div>
                </div>
            </header>

            <div className="mx-auto flex max-w-7xl">
                {isCustomer ? (
                    <aside className="hidden h-[calc(100vh-56px)] w-72 shrink-0 md:sticky md:top-14 md:block md:py-3 md:pl-3 [&>div]:rounded-3xl [&>div]:shadow-xl [&>div]:shadow-blue-900/20">
                        <Sidebar pathname={pathname} loyaltyOn={loyaltyOn} />
                    </aside>
                ) : null}
                <main className={`min-w-0 flex-1 ${isCustomer ? "pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0" : ""}`}>{children}</main>
            </div>

            {isCustomer ? (
                <nav
                    aria-label="Portal tabs"
                    className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border/70 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
                >
                    {TAB_ITEMS.map((item) => {
                        const Icon = item.icon;
                        const active = isActive(pathname, item.href);
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                aria-current={active ? "page" : undefined}
                                className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? "text-primary" : "text-muted-foreground"}`}
                            >
                                <Icon className="size-5" />
                                {item.label}
                            </Link>
                        );
                    })}
                    <button
                        type="button"
                        onClick={() => setOpen(true)}
                        className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${open || !TAB_ITEMS.some((t) => isActive(pathname, t.href)) ? "text-primary" : "text-muted-foreground"}`}
                    >
                        <MoreHorizontal className="size-5" />
                        More
                    </button>
                </nav>
            ) : null}

            {isCustomer && open ? (
                <div className="fixed inset-0 z-50 md:hidden">
                    <button
                        type="button"
                        className="absolute inset-0 bg-black/40"
                        aria-label="Close menu backdrop"
                        onClick={() => setOpen(false)}
                    />
                    <aside className="absolute left-0 top-0 h-full w-72 max-w-[85vw] overflow-y-auto border-r border-border bg-background shadow-xl">
                        <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
                            <p className="text-sm font-semibold">Menu</p>
                            <Button type="button" variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Close menu">
                                <X className="size-4" />
                            </Button>
                        </div>
                        <Sidebar pathname={pathname} loyaltyOn={loyaltyOn} onNavigate={() => setOpen(false)} />
                    </aside>
                </div>
            ) : null}
        </div>
    );
}

