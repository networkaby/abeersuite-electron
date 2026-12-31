/**
 * What the All Repair list shows, decided once for the server and the browser.
 *
 * A closed ticket (its status is terminal: Returned, Scrap) stays off the list
 * unless staff ask for it: the "Show closed" tick, a search, or a status picked
 * by name. The server leaves them out of the pages; the browser applies the same
 * rule to its saved copy, so a ticket goes as soon as a sync says it closed.
 */
import type { Prisma } from "@/generated/prisma/client";

export type TicketListFilters = {
    status?:   string | null;
    priority?: string | null;
    /** "warranty" | "non_warranty" */
    warranty?: string | null;
    /** "hide" leaves closed tickets out. */
    closed?:   string | null;
    search?:   string | null;
};

const hidesClosed = (f: TicketListFilters) => f.closed === "hide" && !f.search?.trim() && !f.status;

/** The filters a ticket can move in or out of while it sits on the list. */
export function movingFiltersWhere(f: TicketListFilters): Prisma.TicketWhereInput {
    return {
        ...(f.status   ? { status: f.status } : {}),
        ...(f.priority ? { priority: f.priority as Prisma.TicketWhereInput["priority"] } : {}),
        ...(f.warranty === "warranty"     ? { repair: { isWarranty: true } } : {}),
        ...(f.warranty === "non_warranty" ? { repair: { isWarranty: false } } : {}),
        ...(hidesClosed(f) ? { ticketStatus: { isTerminal: false } } : {}),
    };
}

/** The same filters on a row already in the browser. */
export function staysOnList(
    row: { status: string; priority: string; isWarranty: boolean; ticketStatus: { isTerminal?: boolean } },
    f: TicketListFilters,
): boolean {
    if (f.status && row.status !== f.status) return false;
    if (f.priority && row.priority !== f.priority) return false;
    if (f.warranty === "warranty" && !row.isWarranty) return false;
    if (f.warranty === "non_warranty" && row.isWarranty) return false;
    return !(hidesClosed(f) && row.ticketStatus.isTerminal);
}

/** Largest value a ticket id column holds; a 10-digit phone number can be past it. */
const MAX_ID = 2_147_483_647;

/** The row id a search means ("211" or "#211"), or null when it cannot be one. */
export function searchedTicketId(search: string): number | null {
    const digits = /^#?(\d+)$/.exec(search.trim())?.[1];
    const id = digits ? Number(digits) : NaN;
    return id > 0 && id <= MAX_ID ? id : null;
}
