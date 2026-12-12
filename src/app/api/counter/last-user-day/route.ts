// GET /api/counter/last-user-day
//
// "Who last worked this counter, and how is their day?" — for the sign-in screen
// when the sign-out's one-time card is gone (reload, app restart, idle logout).
//
// Owner, 2026-12-13: shift open or closed, a counter has a last user, and the
// signed-out screen shows that person's Next duty / Today. This replaces the
// 2026-10-14 rule "fully logged out → general information only".
//
// The last user is the newest attendance span on this counter — written by the
// activity heartbeat, synced, so it survives restarts and needs no new table.
//
// Same fence as /api/counter/shift: answers only inside a counter shell, only
// about this counter, takes no input, read against the replica, silent (null) on
// every failure. Cached in memory for a minute so a sitting lock screen costs
// nothing.

import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { thisCounterId } from "@/shared/lib/auth/counterPin";
import { buildMyDay } from "@/modules/hr/lib/myDayServer";
import type { MyDay } from "@/shared/lib/hr/myDay";

const TTL_MS = 60_000;
let cache: { counterId: number; at: number; day: MyDay | null } | null = null;

export async function GET() {
    const counterId = thisCounterId();
    if (!counterId) return NextResponse.json(null);
    if (cache && cache.counterId === counterId && Date.now() - cache.at < TTL_MS) {
        return NextResponse.json(cache.day);
    }

    try {
        const span = await prisma.attendanceSpan.findFirst({
            where:   { counterId },
            orderBy: { startedAt: "desc" },
            select:  { userId: true, user: { select: { name: true } } },
        });
        let day: MyDay | null = null;
        if (span) {
            const built = await buildMyDay(span.userId);
            if (built.tracked) day = { ...built, personName: span.user.name };
        }
        cache = { counterId, at: Date.now(), day };
        return NextResponse.json(day);
    } catch {
        return NextResponse.json(null);
    }
}
