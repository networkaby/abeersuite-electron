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

    return (
        <Link
            href={href}
            className="@container group relative isolate block overflow-hidden rounded-3xl border border-amber-200/80 bg-[linear-gradient(120deg,#fffdf5_0%,#fff6dc_50%,#ffe9b0_100%)] p-3.5 shadow-[0_10px_28px_-14px_rgb(180_83_9/0.45)] ring-1 ring-amber-100 transition hover:shadow-[0_14px_36px_-12px_rgb(180_83_9/0.5)] active:scale-[0.995] dark:bg-[linear-gradient(120deg,#0b1a36_0%,#0f2550_100%)] dark:ring-blue-400/20 @xl:p-6"
        >
            {/* Soft wave + glow behind the content */}
            <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
                <div className="absolute -right-16 -top-20 size-72 rounded-full bg-amber-300/35 blur-3xl" />
                <svg className="absolute bottom-0 right-0 h-24 w-3/4" viewBox="0 0 400 100" preserveAspectRatio="none" fill="none">
                    <path d="M0 100 C 120 70, 220 20, 400 30 L400 100 Z" fill="rgb(252 211 77 / 0.25)" />
                    <path d="M40 100 C 160 80, 260 45, 400 55" stroke="rgb(255 255 255 / 0.9)" strokeWidth="3" />
                    <path d="M120 100 C 220 85, 300 70, 400 78" stroke="rgb(251 191 36 / 0.55)" strokeWidth="2" />
                </svg>
            </div>

            <div className="flex items-center gap-3 @xl:gap-6">
                {/* Gold medal: laurel, coin with crown, ribbon */}
                <div className="flex shrink-0 items-center gap-3 @xl:gap-6" aria-hidden>
                    <svg viewBox="0 0 120 120" className="size-[76px] @xl:size-28 drop-shadow-[0_8px_12px_rgb(180_83_9/0.35)]">
                        <defs>
                            <radialGradient id="ptw-coin" cx="38%" cy="32%" r="70%">
                                <stop offset="0" stopColor="#fff3b0" />
                                <stop offset="0.45" stopColor="#fbbf24" />
                                <stop offset="1" stopColor="#b45309" />
                            </radialGradient>
                            <linearGradient id="ptw-gold" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0" stopColor="#fde68a" />
                                <stop offset="1" stopColor="#d97706" />
                            </linearGradient>
                        </defs>
                        {[0, 1, 2, 3, 4, 5].map((i) => (
                            <g key={i}>
                                <ellipse cx={22 + i * 1.5} cy={78 - i * 11} rx="5" ry="9" fill="url(#ptw-gold)" transform={`rotate(${-35 + i * 9} ${22 + i * 1.5} ${78 - i * 11})`} />
                                <ellipse cx={98 - i * 1.5} cy={78 - i * 11} rx="5" ry="9" fill="url(#ptw-gold)" transform={`rotate(${35 - i * 9} ${98 - i * 1.5} ${78 - i * 11})`} />
                            </g>
                        ))}
                        <path d="M40 92 L30 112 L44 106 L50 118 L58 96 Z" fill="#d97706" />
                        <path d="M80 92 L90 112 L76 106 L70 118 L62 96 Z" fill="#d97706" />
                        <circle cx="60" cy="58" r="33" fill="url(#ptw-gold)" />
                        <circle cx="60" cy="58" r="28" fill="url(#ptw-coin)" />
                        <path d="M45 68 L42 48 L52 56 L60 42 L68 56 L78 48 L75 68 Z" fill="#fff7d6" stroke="#92400e" strokeWidth="2" strokeLinejoin="round" />
                    </svg>
                    <span className="h-16 w-px bg-amber-300/70 @xl:h-24" />
                </div>

                <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-700 dark:text-slate-300 @xl:text-base">Welcome back,</p>
                    <p className="truncate text-[22px] leading-tight font-extrabold tracking-tight text-[#0b1f4d] dark:text-white @xl:text-4xl">{name}!</p>

                    {title ? (
                        <>
                            <span className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full bg-[linear-gradient(180deg,#fde68a_0%,#fbbf24_55%,#f59e0b_100%)] px-3 py-1 text-[15px] text-[#1f1300] @xl:px-4 @xl:py-1.5 shadow-[0_4px_12px_-4px_rgb(217_119_6/0.6)] ring-1 ring-amber-300 @xl:text-xl">
                                <Crown className="size-4 shrink-0 @xl:size-6" strokeWidth={2.4} />
                                <span>
                                    <b className="font-extrabold">{title}</b> Member
                                </span>
                            </span>
                            <p className="mt-1.5 text-[13px] leading-snug text-slate-800 dark:text-slate-200 @xl:text-base">
                                Enjoy <b className="text-base font-extrabold text-blue-700 dark:text-sky-300 @xl:text-xl">up to {pct(totalPct)} off</b> on eligible products.
                            </p>
                        </>
                    ) : (
                        <p className="mt-1 text-xl font-bold text-[#0b1f4d] dark:text-white">Your first title is one purchase away</p>
                    )}
                    {closest && (
                        <p className="mt-0.5 text-[13px] leading-snug text-slate-700 dark:text-slate-300 @xl:text-base">
                            {closest.needed <= 1 ? "Any purchase" : `Just ${formatRupees(Math.ceil(closest.needed))} more`} and you become{" "}
                            {closest.periodName} {closest.levelName} — up to {pct(closest.totalPct)}!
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

                <span className="hidden size-11 shrink-0 @xl:flex items-center justify-center rounded-full bg-white text-blue-700 shadow-md ring-1 ring-blue-100 transition group-hover:translate-x-0.5 dark:bg-blue-500/20 dark:text-blue-100 dark:ring-blue-400/30">
                    <ArrowRight className="size-5" />
                </span>
            </div>
        </Link>
    );
}
