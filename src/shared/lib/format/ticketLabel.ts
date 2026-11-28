/** What staff and customers see for a repair ticket: its series number
 *  (Settings → Year Ending → Service Repair Ticket) when it has one, else
 *  the row id as `#152`. Never show the bare id where a ticketNo exists. */
export function ticketLabel(id: number, ticketNo?: string | null): string {
    return ticketNo || `#${id}`;
}
