import Link from "next/link";
import { ArrowRight, BadgePercent, Crown, Gift, Sparkles } from "lucide-react";
import { formatRupees } from "@/shared/lib/format";
import type { PortalTierStatus } from "./portalTierStatus";

// The welcome that greets a customer by their title ("Chapter Platinum") — portal
// home and the app's Account screen. Celebrates the title, says the "up to" %
// and names the one next step, so the visit ends with a target.

const pct = (n: number) => `${Number(n.toFixed(2))}%`;

export default function PortalTitleWelcome({ name, status, href }: { name: string; status: PortalTierStatus | null; href: string }) {
    const { title, totalPct, closest } = status ?? { title: "", totalPct: 0, closest: null };
    // "Chapter Platinum" → period "Chapter" (bold) + level "Platinum".
    const words = title.split(/\s+/).filter(Boolean);
    const level = words.pop() ?? "";
    const period = words.join(" ");

    return (
        <Link
            href={href}
            className="@container group relative block overflow-hidden rounded-3xl border border-amber-300/70 bg-gradient-to-br from-amber-50 via-white to-sky-50 p-4 shadow-sm transition hover:shadow-md active:scale-[0.995] dark:border-amber-500/30 dark:from-amber-500/10 dark:via-background dark:to-sky-500/10 @xl:p-6"
        >
            <div className="flex items-center gap-4 @xl:gap-6">
                {/* Medal */}
                <div className="relative hidden shrink-0 @xl:block">
                    <div className="flex size-24 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-amber-600 p-1.5 shadow-md">
                        <div className="flex size-full items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-amber-700 ring-4 ring-amber-200/80">
                            <Crown className="size-11 text-amber-50 drop-shadow" />
                        </div>
                    </div>
                </div>

                <div className="min-w-0 flex-1">
                    <p className="text-sm text-muted-foreground">Welcome back,</p>
                    <p className="truncate text-2xl font-bold tracking-tight text-blue-900 dark:text-blue-100 @xl:text-3xl">{name}!</p>

                    {title ? (
                        <>
                            <span className="mt-2 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-amber-300 to-amber-400 px-3.5 py-1.5 text-amber-950 shadow-sm @xl:text-lg">
                                <Crown className="size-5 shrink-0" />
                                <span>
                                    {period && <b className="font-bold">{period} </b>}
                                    <b className="font-bold">{level}</b> Member
                                </span>
                            </span>
                            <p className="mt-2 text-sm @xl:text-base">
                                Enjoy <b className="text-lg font-bold text-blue-700 dark:text-blue-300 @xl:text-xl">up to {pct(totalPct)} off</b> on eligible products.
                            </p>
                        </>
                    ) : (
                        <p className="mt-2 text-lg font-semibold">Your first title is one purchase away</p>
                    )}
                    {closest && (
                        <p className="mt-1 text-sm font-medium text-foreground/80">
                            {closest.needed <= 1 ? "Any purchase" : `Just ${formatRupees(Math.ceil(closest.needed))} more`} and you become{" "}
                            {closest.periodName} {closest.levelName} — up to {pct(closest.totalPct)}!
                        </p>
                    )}
                </div>

                {/* Gift + offer art */}
                <div className="relative hidden h-28 w-40 shrink-0 @3xl:block" aria-hidden>
                    <Sparkles className="absolute left-0 top-1 size-5 text-amber-400" />
                    <Sparkles className="absolute right-2 bottom-1 size-4 text-amber-400" />
                    <div className="absolute left-5 top-5 flex size-20 rotate-[-8deg] items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-blue-700 shadow-lg">
                        <Gift className="size-11 text-amber-300" />
                    </div>
                    <div className="absolute right-3 top-9 flex size-14 rotate-12 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 shadow-lg">
                        <BadgePercent className="size-8 text-white" />
                    </div>
                </div>

                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-blue-700 shadow ring-1 ring-blue-100 transition group-hover:translate-x-0.5 dark:bg-blue-500/20 dark:text-blue-200 dark:ring-blue-400/30">
                    <ArrowRight className="size-5" />
                </span>
            </div>
        </Link>
    );
}
