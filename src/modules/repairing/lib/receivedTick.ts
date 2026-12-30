/**
 * The New Ticket form's "Send 'Repair received' message" tick, against the
 * workflow's own rules (a status' templates, an entry worker's actions).
 *
 * `undefined` = nobody was asked (older counter, template off, every move after
 * creation): the workflow sends as set. Otherwise the tick owns "Repair received":
 *   WhatsApp — never from the workflow; ticked, `messageRepairReceived` sends it once.
 *   Email — unticked holds it back; ticked, the workflow's email still goes (once per
 *   ticket, whichever path claims it first).
 * Any other template (T&C…) is never touched.
 */
export function heldByTick(channel: "wa" | "email", template: string | null | undefined, receivedTick: boolean | undefined): boolean {
    if (template !== "REPAIR_RECEIVED" || receivedTick === undefined) return false;
    return channel === "wa" || !receivedTick;
}
