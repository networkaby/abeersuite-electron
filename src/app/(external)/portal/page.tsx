import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Card, CardContent } from "@/components/ui/card";
import PortalPushCard from "@/modules/external/pwa/PortalPushCard";
import { loadLoyaltyOn } from "@/modules/external/portal/portalWallet";
import PortalTitleWelcome from "@/modules/external/portal/PortalTitleWelcome";
import { loadPortalTierStatus } from "@/modules/external/portal/portalTierStatus";
import { resolveActivePortalAccount } from "@/shared/lib/auth/portalActiveAccount";
import {
    ArrowRight,
    Crown,
    Heart,
    MapPin,
    Percent,
    ShoppingBag,
    Ticket,
    UserRound,
    Wallet,
} from "lucide-react";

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
    const tierStatus = active ? await loadPortalTierStatus(active.active.accountId) : null;

    return (
        <main className="mx-auto max-w-6xl px-3 py-4 sm:px-4 sm:py-10 lg:py-12 space-y-4 sm:space-y-6">
            {tierStatus ? (
                <PortalTitleWelcome name={name} status={tierStatus} href="/portal/status" />
            ) : (
                <h1 className="text-xl font-semibold tracking-tight sm:text-2xl lg:text-3xl">Welcome back, {name}.</h1>
            )}
            <PortalPushCard compact />
            <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
                <PortalCard href="/portal/status" icon={Crown} title="My Status" desc="Your title, discount and next target." />
                <PortalCard href="/portal/orders" icon={ShoppingBag} title="My Online Orders" desc="Track purchases and statuses." />
                <PortalCard href="/portal/repairs" icon={Ticket} title="My Repairs" desc="Follow service and repair progress." />
                <PortalCard href="/portal/coupons" icon={Percent} title="My Coupons" desc="View available discount offers." />
                {loyaltyOn && <PortalCard href="/portal/wallet" icon={Wallet} title="My Wallet" desc="Check wallet balance and transactions." />}
                <PortalCard href="/portal/wishlist" icon={Heart} title="Wishlist" desc="Saved items ready to buy." />
                <PortalCard href="/portal/profile" icon={UserRound} title="My Profile" desc="Photo, details, contacts and the profile you shop with." />
                <PortalCard href="/portal/addresses" icon={MapPin} title="Addresses" desc="Where we deliver — add, edit, pick at checkout." />
            </section>
        </main>
    );
}

function PortalCard({
    href,
    icon: Icon,
    title,
    desc,
}: {
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    title: string;
    desc: string;
}) {
    return (
        <Link href={href} className="group">
            <Card className="h-full border-border/70 transition hover:border-primary/35 hover:shadow-sm">
                <CardContent className="p-3 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="font-semibold tracking-tight">{title}</p>
                            <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{desc}</p>
                        </div>
                        <Icon className="size-5 shrink-0 text-primary/80 sm:size-4" />
                    </div>
                    <p className="mt-4 hidden sm:inline-flex items-center gap-1 text-xs font-medium text-primary">
                        Open
                        <ArrowRight className="size-3.5 transition group-hover:translate-x-0.5" />
                    </p>
                </CardContent>
            </Card>
        </Link>
    );
}
