import Link from "next/link";
import { ArrowRight, BadgePercent, Crown, Gift, Sparkles } from "lucide-react";
import { formatRupees } from "@/shared/lib/format";
import type { PortalTierStatus } from "./portalTierStatus";

// The welcome that greets a customer by their title ("Chapter Platinum") — portal
// home and the app's Account screen. The title is the headline; the "up to" %
// and the one next step follow, so the visit ends with a target. Sized by its
// own width (@container), so the app's narrow column drops the art.

const pct = (n: number) => `${Number(n.toFixed(2))}%`;

export default function PortalTitleWelcome({ name, status, href }: { name: string; status: PortalTierStatus | null; href: string }) {
    const { title, totalPct, closest } = status ?? { title: "", totalPct: 0, closest: null };
    // "Chapter Platinum" → period "Chapter" (navy) + level "Platinum" (blue).
    const words = title.split(/\s+/).filter(Boolean);
    const level = words.pop() ?? "";
    const period = words.join(" ");

    return (
        <Link
            href={href}
            className="@container group relative isolate block overflow-hidden rounded-3xl border border-white bg-[linear-gradient(120deg,#ffffff_0%,#eef5ff_45%,#dbe9ff_100%)] p-4 shadow-[0_10px_30px_-12px_rgb(30_64_175/0.35)] ring-1 ring-blue-100 transition hover:shadow-[0_14px_36px_-12px_rgb(30_64_175/0.45)] active:scale-[0.995] dark:bg-[linear-gradient(120deg,#0b1a36_0%,#0f2550_100%)] dark:ring-blue-400/20 @xl:p-6"
        >
            {/* Soft wave + glow behind the content */}
            <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
                <div className="absolute -right-16 -top-20 size-72 rounded-full bg-sky-300/30 blur-3xl" />
                <svg className="absolute bottom-0 right-0 h-24 w-3/4" viewBox="0 0 400 100" preserveAspectRatio="none" fill="none">
                    <path d="M0 100 C 120 70, 220 20, 400 30 L400 100 Z" fill="rgb(147 197 253 / 0.28)" />
                    <path d="M40 100 C 160 80, 260 45, 400 55" stroke="rgb(255 255 255 / 0.9)" strokeWidth="3" />
                    <path d="M120 100 C 220 85, 300 70, 400 78" stroke="rgb(251 191 36 / 0.55)" strokeWidth="2" />
                </svg>
            </div>

            <div className="flex items-center gap-4 @xl:gap-6">
                {/* Crown medal */}
                <div className="hidden shrink-0 @xl:block">
                    <div className="flex size-20 items-center justify-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#fff3b0_0%,#fbbf24_45%,#d97706_100%)] shadow-[0_8px_20px_-6px_rgb(217_119_6/0.6)] ring-4 ring-amber-100">
                        <Crown className="size-10 text-amber-900/85" strokeWidth={2.2} />
                    </div>
                </div>

                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-slate-700 dark:text-slate-300 @xl:text-base">
                        Welcome back, <b className="font-bold text-slate-900 dark:text-white">{name}</b>!
                    </p>

                    {title ? (
                        <>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                                <p className="text-2xl font-extrabold leading-tight tracking-tight text-[#0b1f4d] dark:text-white @xl:text-4xl">
                                    {period && <span>{period} </span>}
                                    <span className="text-blue-600 dark:text-sky-300">{level}</span>
                                </p>
                                <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:bg-blue-500/20 dark:text-blue-200">
                                    Your title
                                </span>
                            </div>
                            <p className="mt-1.5 text-sm text-slate-800 dark:text-slate-200 @xl:text-base">
                                Enjoy <b className="font-bold text-blue-600 dark:text-sky-300">up to {pct(totalPct)} off</b> on eligible products.
                            </p>
                        </>
                    ) : (
                        <p className="mt-1 text-xl font-bold text-[#0b1f4d] dark:text-white">Your first title is one purchase away</p>
                    )}
                    {closest && (
                        <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300 @xl:text-base">
                            {closest.needed <= 1 ? "Any purchase" : `Just ${formatRupees(Math.ceil(closest.needed))} more`} and you become{" "}
                            <b className="font-semibold">{closest.periodName} {closest.levelName}</b> — up to {pct(closest.totalPct)}!
                        </p>
                    )}
                </div>

                {/* Gift + offer art */}
                <div className="relative hidden h-32 w-48 shrink-0 @3xl:block" aria-hidden>
                    <Sparkles className="absolute left-1 top-0 size-5 text-amber-400" />
                    <Sparkles className="absolute right-0 top-4 size-4 text-amber-400" />
                    <Sparkles className="absolute bottom-2 left-6 size-3.5 text-sky-400" />
                    <div className="absolute bottom-3 left-2 flex size-12 rotate-[-6deg] items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 shadow-lg">
                        <Gift className="size-7 text-white" />
                    </div>
                    <div className="absolute left-10 top-4 flex size-24 rotate-[-8deg] items-center justify-center rounded-3xl bg-gradient-to-br from-blue-500 to-blue-700 shadow-[0_12px_24px_-8px_rgb(29_78_216/0.7)]">
                        <Gift className="size-12 text-amber-300" />
                    </div>
                    <div className="absolute right-2 top-12 flex size-16 rotate-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 shadow-[0_10px_20px_-6px_rgb(2_132_199/0.7)]">
                        <BadgePercent className="size-9 text-white" />
                    </div>
                </div>

                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-blue-700 shadow-md ring-1 ring-blue-100 transition group-hover:translate-x-0.5 dark:bg-blue-500/20 dark:text-blue-100 dark:ring-blue-400/30">
                    <ArrowRight className="size-5" />
                </span>
            </div>
        </Link>
    );
}
