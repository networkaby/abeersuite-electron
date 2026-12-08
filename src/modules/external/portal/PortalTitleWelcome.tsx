import Link from "next/link";
import { ArrowRight, Crown } from "lucide-react";
import { formatRupees } from "@/shared/lib/format";
import type { PortalTierStatus } from "./portalTierStatus";

// The welcome that greets a customer by their title ("Season Gold") — portal
// home and the app's Account screen. Celebrates the title, says the "up to" %
// and names the one next step, so the visit ends with a target.

const pct = (n: number) => `${Number(n.toFixed(2))}%`;

export default function PortalTitleWelcome({ name, status, href }: { name: string; status: PortalTierStatus | null; href: string }) {
    const { title, totalPct, closest } = status ?? { title: "", totalPct: 0, closest: null };
    return (
        <Link href={href} className="block rounded-2xl bg-amber-100 p-4 text-amber-950 transition active:scale-[0.99] dark:bg-amber-500/15 dark:text-amber-100 sm:p-5">
            <div className="flex items-start gap-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-amber-300 text-amber-950 dark:bg-amber-500/40 dark:text-amber-100">
                    <Crown className="size-6" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm">Welcome back, {name}!</p>
                    {title ? (
                        <>
                            <p className="mt-1 text-xs uppercase tracking-wide opacity-70">Your title</p>
                            <p className="text-2xl font-bold leading-tight sm:text-3xl">{title}</p>
                            <p className="mt-2 text-sm">
                                Enjoy <b>up to {pct(totalPct)} off</b> on eligible products.
                            </p>
                        </>
                    ) : (
                        <p className="text-xl font-semibold leading-tight sm:text-2xl">Your first title is one purchase away</p>
                    )}
                    {closest && (
                        <p className="mt-2 text-sm font-medium">
                            {closest.needed <= 1 ? "Any purchase" : `Just ${formatRupees(Math.ceil(closest.needed))} more`} and you
                            become {closest.periodName} {closest.levelName} — up to {pct(closest.totalPct)}!
                        </p>
                    )}
                </div>
                <ArrowRight className="mt-1 size-4 shrink-0 opacity-60" />
            </div>
        </Link>
    );
}
