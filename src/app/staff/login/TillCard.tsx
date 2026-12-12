"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { formatClockTime, formatHhMmFriendly, todayIso, weekdayAndDate, weekdayName } from "@/shared/lib/format/formatDate";
import { formatWorked } from "@/shared/lib/hr/dutyTime";
import { formatInrLoose } from "@/shared/lib/format/moneyInr";
import { myDayStore, type MyDay } from "@/shared/lib/hr/myDay";
import { nextOpeningText } from "@/shared/lib/hr/nextOpeningText";
import DutyTimeline from "@/modules/hr/timeline/DutyTimeline";
import styles from "./login.module.css";

type CounterShift = {
    status:            "OPEN" | "AWAITING_HANDOVER";
    cashierName:       string;
    counterName:       string;
    openedAt:          string;
    handedOverAt:      string | null;
    countedPaise:      string | null;
    expectedCashPaise: string;
    /** Every non-cash method the counter takes, ₹0 rows included. Cash is the big figure. */
    tenders:           { label: string; amountPaise: string }[];
};

const inr = (paise: string) => formatInrLoose(Number(paise) / 100);

/**
 * The till's own card on the sign-in screen — one card, three things the person
 * standing at the counter wants to know, in the order they matter:
 *
 *   1. NEXT DUTY — when he is next expected, said big. The most useful line on
 *      the screen for the man on his way out, so it is the hero, not a footnote.
 *   2. TODAY — the day he just finished: worked against duty, away, late and
 *      the verdict. The month's netting stays on his payslip, not here.
 *   3. THE DRAWER — whose shift is on this counter and what to verify before
 *      taking it: the cash he counted on a deliberate handover, the books' figure
 *      when he simply left, and every payment method the counter takes with what
 *      each collected. Zero rows stay, so a quiet evening still shows the methods.
 *
 * Whose day it is (owner, 2026-10-14: *"the whole information is related to some
 * user + counter; if it's fully logged out only general information"*):
 *
 *   - SIGNED OUT: the day just handed over by a sign-out here, read once from
 *     `sessionStorage`; failing that, the counter's LAST USER's day from
 *     `/api/counter/last-user-day` (owner, 2026-12-13: shift open or closed, a
 *     counter has a last user — this replaced the 2026-10-14 rule above).
 *
 * The drawer belongs to the counter, not to a person, so it shows either way —
 * the next person checks it before taking over. `/api/counter/shift`, counter
 * PCs only, silent on every failure: a panel that cannot load must never stand
 * between a cashier and the keypad.
 *
 * Renders nothing when neither is there, so an ordinary signed-out till is exactly
 * the shell's screen and the cold-start handover does not jump.
 */
export default function TillCard() {
    const justSignedOut = useSyncExternalStore(
        myDayStore.subscribe, myDayStore.getSnapshot, myDayStore.getServerSnapshot,
    );
    const [shift, setShift] = useState<CounterShift | null>(null);
    // No sign-out card (reload, restart, idle logout): the counter's last user's day.
    const [lastUserDay, setLastUserDay] = useState<MyDay | null>(null);
    const day = justSignedOut ?? lastUserDay;

    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const res = await fetch("/api/counter/shift");
                if (!res.ok) return;
                const out = await res.json() as CounterShift | null;
                if (alive && out) setShift(out);
            } catch {
                /* no panel, never a blocked sign-in */
            }
        })();
        return () => { alive = false; };
    }, []);

    useEffect(() => {
        if (justSignedOut) return;
        let alive = true;
        (async () => {
            try {
                const res = await fetch("/api/counter/last-user-day");
                if (!res.ok) return;
                const out = await res.json() as MyDay | null;
                if (alive && out?.tracked) setLastUserDay(out);
            } catch { /* silent, like the drawer */ }
        })();
        return () => { alive = false; };
    }, [justSignedOut]);

    if (!day && !shift) return null;

    const counterName = day?.counterName ?? shift?.counterName ?? "";
    const next = day?.nextDuty;
    const nextWords = next && day ? nextOpeningText(next, day.date, "mine") : null;
    // "Today" / "Tomorrow" on its own is the whole answer; a day further out is named in full.
    const near = next && day ? weekdayName(next.iso, day.date) : "";
    const nextDay = next && day
        ? (near === "Today" || near === "Tomorrow" ? near : weekdayAndDate(next.iso))
        : "";

    const verdict = !day ? "" :
        day.grade === "PRESENT"  ? "Full day"
      : day.grade === "HALF_DAY" ? "Half day"
      // He came and worked, just not 40% of duty yet — "Absent" would be wrong
      // to his face. An office mark of absent, or no work at all, stays Absent.
      // Never "not counted": the drawer's "counted" sits right below.
      : day.workedMinutes > 0 && !day.officeMarked ? "On duty"
      :                            "Absent";

    const filled = day && day.dutyMinutes > 0 ? Math.min(100, (day.workedMinutes / day.dutyMinutes) * 100) : null;
    const handedOver = shift?.status === "AWAITING_HANDOVER";
    const firstName = shift?.cashierName.split(/\s+/)[0] ?? "";

    return (
        <>
        <section className={styles.duty}>
            <p className={styles.dutyhead}>
                <span>{counterName || "This counter"}{day?.personName && ` · ${day.personName.split(/\s+/)[0]}`}</span>
                {/* Today's date is already under the greeting; only an older day is named. */}
                {day && day.date !== todayIso() && <span>{weekdayAndDate(day.date)}</span>}
            </p>

            {/* ── 1. Next duty ─────────────────────────────────────────────── */}
            {next && nextWords && (
                <div className={styles.nexthero}>
                    <p className={styles.nextlabel}>
                        Next duty day
                        {nextWords.closed && <em>{nextWords.closed.replace(/\.$/, "")}</em>}
                    </p>
                    <p className={styles.nextday}>{nextDay}</p>
                    <p className={styles.nexttime}>{formatHhMmFriendly(next.startHhMm)}</p>
                </div>
            )}

            {/* ── 2. Today ────────────────────────────────────────────────── */}
            {day && (
                <div className={styles.tillblock}>
                    <p className={styles.tilllabel}>
                        Today
                        {day.firstInAt && <span>in at {formatClockTime(day.firstInAt)}</span>}
                    </p>
                    <p className={styles.dutybig}>
                        {formatWorked(day.workedMinutes)}
                        <small> of {formatWorked(day.dutyMinutes)}</small>
                    </p>
                    {filled !== null && (
                        <div className={styles.dutybar}><i style={{ width: `${filled}%` }} /></div>
                    )}
                    <div className={styles.stats}>
                        <div className={day.grade === "PRESENT" ? styles.statgood : styles.statwarn}>
                            <b>{verdict}</b>
                            <span>{day.officeMarked ? "office marked" : "verdict"}</span>
                        </div>
                        {day.overtimeMinutes > 0 && <div><b>{formatWorked(day.overtimeMinutes)}</b><span>overtime</span></div>}
                        {day.shortMinutes > 0 && <div><b>{formatWorked(day.shortMinutes)}</b><span>away</span></div>}
                    </div>
                </div>
            )}

            {/* ── 3. The drawer ───────────────────────────────────────────── */}
            {shift && (
                <div className={styles.tillblock}>
                    <p className={styles.tilllabel}>
                        {handedOver ? "Drawer handed over" : "Drawer open"}
                        <span>
                            {handedOver && shift.handedOverAt
                                ? `${firstName} · ${formatClockTime(shift.handedOverAt)}`
                                : `${firstName} · since ${formatClockTime(shift.openedAt)}`}
                        </span>
                    </p>
                    {/* A deliberate handover shows only what the cashier COUNTED — the
                        server has already folded any gap into the Cash line, and books it
                        as Cash Short / Over when the next person accepts. A plain sign-out
                        has no count, so the books' figure leads and the methods below are
                        what there is to verify. */}
                    {handedOver && shift.countedPaise != null ? (
                        <p className={styles.dutybig}>
                            {inr(shift.countedPaise)}
                            <small> counted by {firstName}</small>
                        </p>
                    ) : (
                        <p className={styles.dutybig}>
                            {inr(shift.expectedCashPaise)}
                            <small> expected cash · verify</small>
                        </p>
                    )}
                    <dl className={styles.tenders}>
                        {shift.tenders.map((t) => (
                            <div key={t.label} className={Number(t.amountPaise) === 0 ? styles.nil : undefined}>
                                <dt>{t.label}</dt><dd>{inr(t.amountPaise)}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className={styles.dutyfoot}>
                        {handedOver
                            ? `${firstName} handed the drawer over. Sign in to take it — it becomes yours.`
                            : `${firstName} left without handing over. Check the drawer against these, then sign in to take it over — or ${firstName} signs back in and carries on.`}
                    </p>
                </div>
            )}
        </section>
        {/* Full width under both cards — the stage wraps it to its own row. */}
        {day && <DutyTimeline day={day} />}
        </>
    );
}
