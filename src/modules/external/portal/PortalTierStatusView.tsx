import { Crown, Target } from "lucide-react";
import { formatRupees } from "@/shared/lib/format";
import type { PortalTierPeriod, PortalTierStatus } from "./portalTierStatus";

// My Status — the customer's title, the "up to" % and how each period adds to it.
// Every % is worded "up to … on eligible products": the bill applies the shop's
// own limits, so the screen promises no more than that.

const pct = (n: number) => `${Number(n.toFixed(2))}%`;
const rupees = (n: number) => formatRupees(Math.ceil(n));
/** "last 0–30 days" / "31–90 days ago" — never calendar dates. */
const daysLabel = (p: PortalTierPeriod) => (p.fromDay === 0 ? `last 0–${p.toDay} days` : `${p.fromDay}–${p.toDay} days ago`);

/** The step up for one period. Only a slice starting today counts today's
 *  purchase; older slices fill as bills age, so they name the threshold. */
function nextStep(p: PortalTierPeriod): string {
    if (!p.next) return p.fromDay === 0 ? `top level — keep ${rupees(p.level?.minSpend ?? 0)} a month` : "top level";
    if (!p.level && p.fromDay > 0) return "opens as your bills age";
    if (p.fromDay === 0 && p.next.needed <= 1) return `any purchase → ${p.next.name} ${pct(p.next.pct)}`;
    const amount = p.fromDay === 0 ? `${rupees(p.next.needed)} more` : `reach ${rupees(p.next.minSpend)}`;
    return `${amount} → ${p.next.name} ${pct(p.next.pct)}`;
}

export default function PortalTierStatusView({ status }: { status: PortalTierStatus }) {
    const { title, totalPct, periods, closest } = status;
    return (
        <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl bg-amber-100 p-4 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-amber-300 text-amber-950 dark:bg-amber-500/40 dark:text-amber-100">
                    <Crown className="size-6" />
                </div>
                <div>
                    <p className="text-xs opacity-80">Your title</p>
                    <p className="text-2xl font-semibold leading-tight">{title || "Not yet earned"}</p>
                </div>
            </div>

            <div className="rounded-2xl border p-4 text-center">
                <p className="text-xs text-muted-foreground">Your discount</p>
                <p className="text-4xl font-semibold tracking-tight">up to {pct(totalPct)}</p>
                <p className="text-xs text-muted-foreground">on eligible products</p>
            </div>

            <div className="rounded-2xl border p-4">
                <p className="mb-2 text-sm font-semibold">How your {pct(totalPct)} adds up</p>
                <table className="w-full text-sm">
                    <tbody className="divide-y">
                        {periods.map((p) => (
                            <tr key={p.id} className="align-top">
                                <td className="py-2 pr-2">
                                    <p className="whitespace-nowrap">
                                        {p.name} · <span className="font-medium">{p.level?.name ?? "not yet"}</span>
                                    </p>
                                    <p className="text-xs text-muted-foreground">{daysLabel(p)}</p>
                                </td>
                                <td className="whitespace-nowrap py-2 pr-3 font-medium">{pct(p.level?.pct ?? 0)}</td>
                                <td className="py-2 text-right text-xs text-primary">{nextStep(p)}</td>
                            </tr>
                        ))}
                        <tr className="font-semibold">
                            <td className="py-2">Total</td>
                            <td className="py-2" colSpan={2}>{pct(totalPct)}</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            {closest && (
                <div className="flex items-center gap-2 rounded-xl bg-primary/10 p-3 text-sm text-primary">
                    <Target className="size-4 shrink-0" />
                    <span>
                        <b>{closest.needed <= 1 ? "Any purchase" : `Spend ${rupees(closest.needed)} more`}</b> → {closest.periodName} {closest.levelName} → up to {pct(closest.totalPct)}
                    </span>
                </div>
            )}

            <p className="text-xs text-muted-foreground">
                Up to the % shown, on eligible products only, before GST. Each period counts your bills from that many days
                ago — today&apos;s purchase counts in the first one, then moves to the next as it gets older. The shop may change levels and benefits.
            </p>
        </div>
    );
}
