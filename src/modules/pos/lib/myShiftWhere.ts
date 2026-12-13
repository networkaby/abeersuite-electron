type PosShiftStatus = "OPEN" | "AWAITING_HANDOVER" | "CLOSED";
import { thisCounterId } from "@/shared/lib/auth/counterPin";

/**
 * The `where` for "the signed-in person's running shift".
 *
 * A bill belongs to the counter it is made on (owner, 2026-12-13). The same person
 * may be signed in on two counters with a shift open on each, so on a counter PC
 * the lookup is pinned to THIS PC's counter — never "any shift of theirs", which
 * once put Counter 22's cash into Counter 24's drawer. Off a counter (office web)
 * there is no counter to pin to and the person's own shift is used as before.
 */
export function myShiftWhere(
    userId: number,
    status: PosShiftStatus | PosShiftStatus[] = "OPEN",
): { userId: number; status: PosShiftStatus | { in: PosShiftStatus[] }; counterId?: number } {
    const counterId = thisCounterId();
    return {
        userId,
        status: Array.isArray(status) ? { in: status } : status,
        ...(counterId ? { counterId } : {}),
    };
}
