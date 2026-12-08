import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { CUSTOMER_SALE_VOUCHER_TYPES, ACCOUNT_GROUPS } from "@/shared/lib/constants/accounting";
import { phoneKeyVariants, phoneMatchKey } from "@/shared/lib/format/phone";
import { getOutstandings } from "@/modules/accountancy/lib/outstandings";
import type { AudienceRules } from "./audience";

// The audience filters that read another module's data — CRM, sales, loyalty,
// coupons, tickets, messages, calls, the app. Each turns one rule into Person
// filters, with one or two set queries (never one query per customer).
// Pure Person-column rules live in audienceServer.ts.

type PF = Prisma.PersonWhereInput;
const DAY = 86_400_000;
const since = (days: number | null | undefined) => (days ? new Date(Date.now() - days * DAY) : undefined);
const idIn = (ids: Iterable<number>): PF => ({ id: { in: [...new Set(ids)] } });

/** Posted customer sales, optionally since / before a date and of some voucher types or products. */
export function salesWhere(o: {
    days?: number | null;
    before?: Date;
    types?: readonly string[];
    product?: Prisma.InvProductWhereInput;
}): Prisma.VoucherDetailWhereInput {
    const from = since(o.days);
    const date = from || o.before ? { ...(from ? { gte: from } : {}), ...(o.before ? { lt: o.before } : {}) } : undefined;
    return {
        partyType: "customer",
        partyId: { not: null },
        universalVoucher: {
            status: "POSTED",
            type: { in: [...(o.types?.length ? o.types : CUSTOMER_SALE_VOUCHER_TYPES)] },
            ...(date ? { date } : {}),
            ...(o.product ? { inventoryLines: { some: { product: o.product } } } : {}),
        },
    };
}

export async function buyerIds(o: Parameters<typeof salesWhere>[0]): Promise<number[]> {
    const rows = await prisma.voucherDetail.findMany({ where: salesWhere(o), select: { partyId: true }, distinct: ["partyId"] });
    return rows.flatMap((r) => (r.partyId != null ? [r.partyId] : []));
}

/** Person ids behind ledger accounts (tickets, devices, coupons, loyalty hang off Account). */
export async function personsOfAccounts(accountIds: Iterable<number>): Promise<number[]> {
    const ids = [...new Set(accountIds)];
    if (!ids.length) return [];
    const rows = await prisma.account.findMany({ where: { id: { in: ids }, personId: { not: null } }, select: { personId: true } });
    return rows.map((r) => r.personId!);
}

/** Person ids owning any of these raw phone numbers (messages and calls are kept by phone). */
export async function personsOfPhones(raw: Iterable<string | null>): Promise<number[]> {
    const keys = new Set<string>();
    for (const p of raw) {
        const k = phoneMatchKey(p);
        if (k) keys.add(k);
    }
    if (!keys.size) return [];
    const variants = [...keys].flatMap(phoneKeyVariants);
    const rows = await prisma.phone.findMany({ where: { phone: { in: variants }, personId: { not: null } }, select: { personId: true } });
    return rows.map((r) => r.personId!);
}

// ── Buying ──────────────────────────────────────────────────────────────────

async function billsFilter(rule: NonNullable<AudienceRules["bills"]>): Promise<PF | null> {
    if (rule.min == null && rule.max == null) return null;
    const counts = await prisma.voucherDetail.groupBy({ by: ["partyId"], where: salesWhere({ days: rule.days }), _count: { _all: true } });
    if (rule.min != null && rule.min > 0) {
        return idIn(counts.filter((c) => c._count._all >= rule.min! && (rule.max == null || c._count._all <= rule.max)).map((c) => c.partyId!));
    }
    // No minimum: at most `max` bills, never-bought included.
    return { id: { notIn: counts.filter((c) => c._count._all > rule.max!).map((c) => c.partyId!) } };
}

async function firstBoughtFilter(days: number): Promise<PF> {
    const cut = new Date(Date.now() - days * DAY);
    const [recent, before] = await Promise.all([buyerIds({ days }), buyerIds({ before: cut })]);
    const old = new Set(before);
    return idIn(recent.filter((id) => !old.has(id)));
}

/** Sale lines whose warranty (sale date + term days) ends between today and `days` from now. */
async function warrantyFilter(days: number): Promise<PF> {
    const longest = await prisma.invWarrantyTerm.aggregate({ _max: { durationDays: true } });
    const maxDays = longest._max.durationDays ?? 0;
    if (maxDays <= 0) return idIn([]);
    const now = Date.now();
    const lines = await prisma.voucherInventoryLine.findMany({
        where: {
            warrantyTermId: { not: null },
            warrantyTerm: { durationDays: { not: null } },
            universalVoucher: {
                status: "POSTED",
                type: { in: [...CUSTOMER_SALE_VOUCHER_TYPES] },
                date: { gte: new Date(now - maxDays * DAY) },
                voucherDetail: { partyType: "customer", partyId: { not: null } },
            },
        },
        select: {
            warrantyTerm: { select: { durationDays: true } },
            universalVoucher: { select: { date: true, voucherDetail: { select: { partyId: true } } } },
        },
    });
    const ids: number[] = [];
    for (const l of lines) {
        const end = l.universalVoucher.date.getTime() + (l.warrantyTerm?.durationDays ?? 0) * DAY;
        const pid = l.universalVoucher.voucherDetail?.partyId;
        if (pid != null && end >= now && end <= now + days * DAY) ids.push(pid);
    }
    return idIn(ids);
}

async function dueFilter(min: number): Promise<PF> {
    const report = await getOutstandings(ACCOUNT_GROUPS.SUNDRY_DEBTORS);
    return idIn(report.parties.filter((p) => p.personId != null && p.totalOutstanding >= Math.max(min, 0.01)).map((p) => p.personId!));
}

async function pointsFilter(min: number): Promise<PF> {
    const sums = await prisma.loyaltyLot.groupBy({ by: ["accountId"], where: { pointsRemaining: { gt: 0 } }, _sum: { pointsRemaining: true } });
    return idIn(await personsOfAccounts(sums.filter((s) => (s._sum.pointsRemaining ?? 0) >= Math.max(min, 1)).map((s) => s.accountId)));
}

async function couponFilter(days: number | null): Promise<PF> {
    const rows = await prisma.couponRedemption.findMany({
        where: { accountId: { not: null }, ...(since(days) ? { createdAt: { gte: since(days) } } : {}) },
        select: { accountId: true },
        distinct: ["accountId"],
    });
    return idIn(await personsOfAccounts(rows.map((r) => r.accountId!)));
}

async function giftCardFilter(): Promise<PF> {
    const rows = await prisma.giftCard.findMany({ where: { ownerAccountId: { not: null } }, select: { ownerAccountId: true }, distinct: ["ownerAccountId"] });
    return idIn(await personsOfAccounts(rows.map((r) => r.ownerAccountId!)));
}

async function cartFilter(): Promise<PF> {
    const carts = await prisma.shopCart.findMany({ select: { personId: true, lines: true } });
    return idIn(carts.filter((c) => Array.isArray(c.lines) && c.lines.length > 0).map((c) => c.personId));
}

// ── Service (tickets) ───────────────────────────────────────────────────────

/** Ticket filter for a time window and open-only, shared by repairs / deals / help / follow-ups. */
const ticketWhere = (days: number | null, open: boolean): Prisma.TicketWhereInput => ({
    ...(since(days) ? { createdAt: { gte: since(days) } } : {}),
    ...(open ? { closedAt: null } : {}),
});

/**
 * Person ids behind tickets. A ticket names its customer in different places
 * by kind: the ledger account (`Ticket.accountId`), the deal or help-desk
 * record (`personId`), or — for a repair — the device's owner.
 */
export async function personsOfTickets(where: Prisma.TicketWhereInput): Promise<number[]> {
    const rows = await prisma.ticket.findMany({
        where,
        select: {
            accountId: true,
            deal: { select: { personId: true } },
            help: { select: { personId: true } },
            repair: { select: { device: { select: { accountId: true } } } },
        },
    });
    const accounts: number[] = [];
    const persons: number[] = [];
    for (const t of rows) {
        if (t.accountId != null) accounts.push(t.accountId);
        if (t.repair?.device.accountId != null) accounts.push(t.repair.device.accountId);
        if (t.deal?.personId != null) persons.push(t.deal.personId);
        if (t.help?.personId != null) persons.push(t.help.personId);
    }
    return [...persons, ...(await personsOfAccounts(accounts))];
}

async function repairFilter(rule: NonNullable<AudienceRules["repair"]>): Promise<PF> {
    return idIn(await personsOfTickets({ ...ticketWhere(rule.days, rule.open), repair: { isNot: null } }));
}

/** Won / lost read from the ticket: closed with a lost reason = lost, closed without = won. */
async function dealFilter(rule: NonNullable<AudienceRules["deal"]>): Promise<PF> {
    const state: Prisma.TicketDealWhereInput =
        rule.state === "OPEN"
            ? { ticket: { closedAt: null } }
            : rule.state === "WON"
              ? { ticket: { closedAt: { not: null } }, lostReason: null }
              : rule.state === "LOST"
                ? { ticket: { closedAt: { not: null } }, lostReason: { not: null } }
                : {};
    const rows = await prisma.ticketDeal.findMany({
        where: { personId: { not: null }, AND: [state, { ticket: ticketWhere(rule.days, false) }] },
        select: { personId: true },
        distinct: ["personId"],
    });
    return idIn(rows.map((r) => r.personId!));
}

async function helpFilter(rule: NonNullable<AudienceRules["help"]>): Promise<PF> {
    const rows = await prisma.ticketHelp.findMany({
        where: {
            personId: { not: null },
            ...(rule.outcomes.length ? { outcome: { in: [...rule.outcomes] } } : {}),
            ticket: ticketWhere(rule.days, false),
        },
        select: { personId: true },
        distinct: ["personId"],
    });
    return idIn(rows.map((r) => r.personId!));
}

async function deviceFilter(): Promise<PF> {
    const rows = await prisma.device.findMany({ where: { accountId: { not: null } }, select: { accountId: true }, distinct: ["accountId"] });
    return idIn(await personsOfAccounts(rows.map((r) => r.accountId!)));
}

async function followUpFilter(): Promise<PF> {
    return idIn(await personsOfTickets({ closedAt: null, dueAt: { not: null } }));
}

// ── Talking to us ───────────────────────────────────────────────────────────

async function whatsappFilter(rule: NonNullable<AudienceRules["whatsapp"]>): Promise<PF> {
    const rows = await prisma.message.findMany({
        where: {
            channel: "WHATSAPP",
            spam: false,
            phone: { not: null },
            ...(rule.direction !== "ANY" ? { direction: rule.direction } : {}),
            ...(since(rule.days) ? { occurredAt: { gte: since(rule.days) } } : {}),
        },
        select: { phone: true },
        distinct: ["phone"],
    });
    return idIn(await personsOfPhones(rows.map((r) => r.phone)));
}

async function openChatFilter(): Promise<PF> {
    const rows = await prisma.messageConversation.findMany({ where: { closedAt: null }, select: { phone: true }, distinct: ["phone"] });
    return idIn(await personsOfPhones(rows.map((r) => r.phone)));
}

async function calledFilter(days: number | null): Promise<PF> {
    const rows = await prisma.call.findMany({
        where: { direction: "INCOMING", spam: false, phone: { not: null }, ...(since(days) ? { occurredAt: { gte: since(days) } } : {}) },
        select: { phone: true },
        distinct: ["phone"],
    });
    return idIn(await personsOfPhones(rows.map((r) => r.phone)));
}

/** Every rule here as Person filters (all must hold). */
export async function sourceFilters(r: AudienceRules): Promise<PF[]> {
    const and: PF[] = [];

    // Profile (CRM) — Person columns and relations, no extra query.
    if (r.lifecycle.length) and.push({ lifecycleStage: { in: [...r.lifecycle] } });
    if (r.tags.length) and.push({ tags: { hasSome: r.tags } });
    if (r.ownerPositionIds.length) and.push({ ownerPositionId: { in: r.ownerPositionIds } });
    if (r.noDiscount) and.push({ noDiscount: true });
    if (r.partyType === "BUSINESS") and.push({ AND: [{ gstin: { not: null } }, { gstin: { not: "" } }] });
    if (r.partyType === "INDIVIDUAL") and.push({ OR: [{ gstin: null }, { gstin: "" }] });
    if (r.atCompany) and.push({ companies: { some: { unlinkedAt: null } } });
    if (r.addedDays) and.push({ createdAt: { gte: since(r.addedDays) } });
    if (r.missing.phone) and.push({ phones: { none: {} } });
    if (r.missing.email) and.push({ emails: { none: {} } });
    if (r.missing.address) and.push({ addresses: { none: {} } });
    if (r.appAccount) and.push({ portalCredential: { isNot: null } });
    if (r.pushTapped) and.push({ pushMessages: { some: { clickedAt: since(r.pushTapped.days) ? { gte: since(r.pushTapped.days) } : { not: null } } } });

    const pending: Promise<PF | null>[] = [];
    if (r.bills) pending.push(billsFilter(r.bills));
    if (r.firstBoughtDays) pending.push(firstBoughtFilter(r.firstBoughtDays));
    if (r.warrantyEndsDays) pending.push(warrantyFilter(r.warrantyEndsDays));
    if (r.dueMin != null) pending.push(dueFilter(r.dueMin));
    if (r.pointsMin != null) pending.push(pointsFilter(r.pointsMin));
    if (r.coupon) pending.push(couponFilter(r.coupon.days));
    if (r.giftCard) pending.push(giftCardFilter());
    if (r.cartWaiting) pending.push(cartFilter());
    if (r.repair) pending.push(repairFilter(r.repair));
    if (r.deal) pending.push(dealFilter(r.deal));
    if (r.help) pending.push(helpFilter(r.help));
    if (r.hasDevice) pending.push(deviceFilter());
    if (r.followUp) pending.push(followUpFilter());
    if (r.whatsapp) pending.push(whatsappFilter(r.whatsapp));
    if (r.openChat) pending.push(openChatFilter());
    if (r.called) pending.push(calledFilter(r.called.days));
    for (const f of await Promise.all(pending)) if (f) and.push(f);
    return and;
}
