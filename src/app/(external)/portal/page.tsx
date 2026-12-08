import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Card, CardContent } from "@/components/ui/card";
import PortalPushCard from "@/modules/external/pwa/PortalPushCard";
import { loadLoyaltyOn } from "@/modules/external/portal/portalWallet";
import PortalTitleWelcome from "@/modules/external/portal/PortalTitleWelcome";
import PortalWishlistChip from "@/modules/external/portal/PortalWishlistChip";
import { loadPortalTierStatus } from "@/modules/external/portal/portalTierStatus";
import { loadPortalHomeCounts } from "@/modules/external/portal/portalHomeCounts";
import { PORTAL_CHAT_HREF } from "@/modules/external/portal/portalNav";
import { resolveActivePortalAccount } from "@/shared/lib/auth/portalActiveAccount";
import { ArrowRight, Crown, Headset, Heart, MapPin, Percent, ShoppingBag, Ticket, UserRound, Wallet } from "lucide-react";

/** Tile colours — icon square + count chip share one hue per screen. */
const TONE = {
    amber: { icon: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300", chip: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200" },
    violet: { icon: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300", chip: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200" },
    orange: { icon: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300", chip: "bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-200" },
    rose: { icon: "bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300", chip: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200" },
    purple: { icon: "bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300", chip: "bg-purple-100 text-purple-800 dark:bg-purple-500/15 dark:text-purple-200" },
    teal: { icon: "bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300", chip: "bg-teal-100 text-teal-800 dark:bg-teal-500/15 dark:text-teal-200" },
    green: { icon: "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300", chip: "bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-200" },
    sky: { icon: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300", chip: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200" },
} as const;
type Tone = keyof typeof TONE;
const CHIP = "rounded-full px-2.5 py-0.5 text-xs font-semibold";

/**
 * Customer portal home. Signed-out visitors go straight to sign-in. The
 * shop-or-portal choice after sign-in (`?welcome=1`) is WelcomeChoiceModal,
 * mounted in ExternalRootShell over these tiles.
 */
export default async function PortalHomePage() {
    const session = await auth();
    const user = session?.user as { kind?: string; name?: string; customerId?: string } | undefined;
    if (user?.kind !== "customer") redirect("/login");
    const name = user.name ?? "Customer";
    const loyaltyOn = await loadLoyaltyOn();
    // The title greets the customer; no tiers → the plain welcome line stays.
    const customerId = Number.parseInt(user.customerId ?? "", 10);
    const active = Number.isFinite(customerId) ? await resolveActivePortalAccount(customerId) : null;
    const [tierStatus, counts] = active
        ? await Promise.all([loadPortalTierStatus(active.active.accountId), loadPortalHomeCounts(customerId, active.active.accountId)])
        : [null, null];
    const n = (count: number | undefined, label: string) => (count ? `${count} ${label}` : undefined);

    return (
        <main className="mx-auto max-w-6xl space-y-3 px-3 py-4 sm:px-4 sm:py-5">
            {tierStatus ? (
                <PortalTitleWelcome name={name} status={tierStatus} href="/portal/status" />
            ) : (
                <h1 className="text-xl font-semibold tracking-tight sm:text-2xl lg:text-3xl">Welcome back, {name}.</h1>
            )}
            <PortalPushCard compact />
            <section className="grid grid-cols-2 gap-3 xl:grid-cols-3">
                <PortalCard href="/portal/status" icon={Crown} tone="amber" title="My Status" desc="Your title, discount and next target." chip={tierStatus?.title || undefined} />
                <PortalCard href="/portal/orders" icon={ShoppingBag} tone="violet" title="My Online Orders" desc="Track purchases and statuses." chip={n(counts?.activeOrders, "Active")} />
                <PortalCard href="/portal/repairs" icon={Ticket} tone="orange" title="My Repairs" desc="Follow service and repair progress." chip={n(counts?.openRepairs, "In Progress")} />
                <PortalCard href="/portal/coupons" icon={Percent} tone="rose" title="My Coupons" desc="View available discount offers." chip={n(counts?.coupons, counts?.coupons === 1 ? "Offer" : "Offers")} />
                {loyaltyOn && <PortalCard href="/portal/wallet" icon={Wallet} tone="green" title="My Wallet" desc="Check wallet balance and transactions." />}
                <PortalCard href="/portal/wishlist" icon={Heart} tone="purple" title="Wishlist" desc="Saved items ready to buy." chipNode={<PortalWishlistChip className={`${CHIP} ${TONE.purple.chip}`} />} />
                <PortalCard href="/portal/profile" icon={UserRound} tone="teal" title="My Profile" desc="Photo, details, contacts and the profile you shop with." />
                <PortalCard href="/portal/addresses" icon={MapPin} tone="sky" title="Addresses" desc="Where we deliver — add, edit, pick at checkout." />
                <Link
                    href={PORTAL_CHAT_HREF}
                    className="group flex flex-col justify-between gap-2 rounded-2xl bg-[linear-gradient(160deg,#0d3a9e_0%,#1658d6_70%,#1e6cf0_100%)] p-3 text-white shadow-md transition hover:-translate-y-0.5 hover:shadow-lg sm:p-4"
                >
                    <div className="flex items-start gap-3">
                        <Headset className="size-7 shrink-0 text-sky-200" />
                        <div className="min-w-0">
                            <p className="font-bold sm:text-lg">Need Help?</p>
                            <p className="hidden text-sm text-blue-100 sm:block">Chat with us about orders, repairs, bills and more.</p>
                        </div>
                    </div>
                    <span className="inline-flex w-fit items-center gap-1 rounded-full bg-white px-3.5 py-1 text-sm font-bold text-blue-700 shadow">
                        Chat Now <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
                    </span>
                </Link>
            </section>
        </main>
    );
}

function PortalCard({
    href,
    icon: Icon,
    tone,
    title,
    desc,
    chip,
    chipNode,
}: {
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    tone: Tone;
    title: string;
    desc: string;
    /** A short count or label on the tile ("2 Active"); hidden when empty. */
    chip?: string;
    chipNode?: React.ReactNode;
}) {
    const t = TONE[tone];
    return (
        <Link href={href} className="group">
            <Card className="h-full gap-0 rounded-2xl border-border/70 py-0 transition hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md">
                <CardContent className="flex h-full flex-col p-3 sm:px-4 sm:py-3.5">
                    <div className="flex items-start justify-between gap-2">
                        <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl sm:size-10 ${t.icon}`}>
                            <Icon className="size-5" />
                        </span>
                        {chip ? <span className={`${CHIP} ${t.chip} truncate`}>{chip}</span> : chipNode}
                    </div>
                    <p className="mt-2 font-bold tracking-tight text-[#0b1f4d] dark:text-white sm:text-lg">{title}</p>
                    <div className="mt-0.5 flex flex-1 items-end justify-between gap-3">
                        <p className="hidden text-sm text-slate-600 dark:text-slate-300 sm:block">{desc}</p>
                        <span className="ml-auto hidden size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary transition group-hover:translate-x-0.5 sm:flex">
                            <ArrowRight className="size-4" />
                        </span>
                    </div>
                </CardContent>
            </Card>
        </Link>
    );
}
