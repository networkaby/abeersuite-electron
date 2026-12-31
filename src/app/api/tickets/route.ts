import { prisma, prismaWhereSaved } from "@/shared/lib/prisma/prismaClient";
import type { Prisma } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { requireAuth } from "@/shared/lib/auth/permissions";
import { z } from "zod";
import { Priority } from "@/generated/prisma/enums";
import { validateRequest, parseCursor, deltaSlice, deltaResponse, pageResponse, pageSlice } from "@/shared/lib/api";
import { handleApiError } from "@/shared/lib/api";
import { selectPrimaryPhone } from "@/shared/lib/prisma/fragments";
import { buildActorSnapshot } from "@/shared/lib/auth/actorSnapshot";
import { findEntryWorker } from "@/modules/repairing/lib/entryWorker";
import { autoAdvance } from "@/modules/repairing/lib/autoAdvance";
import { movingFiltersWhere, searchedTicketId } from "@/modules/repairing/lib/ticketListView";
import { serviceCentreName } from "@/modules/repairing/lib/serviceCentre";
import { nextRefFromSeries } from "@/modules/accountancy/lib/balance";
import { parseSince } from "@/shared/lib/prisma/counterMode";
import { sourceCounterId } from "@/shared/lib/counter/sourceCounter";
import { messageOnStatusEntry, messageRepairReceived } from "@/modules/repairing/lib/actions";

const createTicketSchema = z.object({
    sourceShopOrderId: z.coerce.number().int().positive().optional(),
    personId: z.coerce.number().int().positive().optional(),
    companyId: z.coerce.number().int().positive().optional(),
    billingAccountId: z.preprocess(
        (val) => (val == null || val === "") ? undefined : val,
        z.coerce.number().int().positive().optional()
    ),
    deviceType: z.string().trim().min(1, "Device type is required"),
    brand: z.string().trim().min(1, "Brand is required"),
    model: z.string().trim().min(1, "Model is required"),
    problem: z.string().trim().min(1, "Problem is required"),
    priority: z.nativeEnum(Priority).optional(),
    notes: z.string().trim().optional().or(z.literal("")),
    accessInfo: z.string().trim().optional().or(z.literal("")),
    accessories: z.string().trim().optional().or(z.literal("")),
    estimatedCost: z.preprocess(
        (value) => value === "" ? undefined : value,
        z.coerce.number().nonnegative().optional()
    ),
    isWarranty: z.boolean().optional(),
    warrantyRef: z.string().trim().optional().or(z.literal("")),
    purchaseDate: z.string().trim().optional().or(z.literal("")),
    pipelineId: z.string().trim().optional(),
    // The New Ticket form's "Repair received" tick. Absent = the form did not
    // ask (older counter, template off): only the workflow's own rules apply.
    // See repairing/lib/receivedTick.ts.
    notifyReceived: z.boolean().optional(),
}).refine(
    (d) => Boolean(d.personId || d.companyId || d.billingAccountId || d.sourceShopOrderId),
    {
        message: "Either personId, companyId, billingAccountId, or sourceShopOrderId is required",
    }
);

// Repair-detail include used for both list + create responses.
const repairInclude = {
    repair: {
        include: {
            device: {
                include: {
                    account: {
                        select: {
                            id: true, name: true,
                            person: { select: { phones: selectPrimaryPhone } },
                            company: { select: { phones: selectPrimaryPhone } },
                        },
                    },
                },
            },
        },
    },
} as const;

// Flatten the repair detail back onto the ticket so the repair UI keeps its old
// flat shape (ticket.device / ticket.warrantyStatus / …). Also exposes a flat phone
// on device.account for client compatibility.
type RepairTicketRow = { repair: Record<string, unknown> | null } & Record<string, unknown>;
function flattenRepair<T extends RepairTicketRow>(t: T) {
    const repair = (t.repair ?? {}) as Record<string, unknown>;
    const dev = repair.device as { account?: { person?: { phones?: { phone: string }[] }; company?: { phones?: { phone: string }[] } } | null } | undefined;
    const device = dev
        ? { ...dev, account: dev.account ? { ...dev.account, phone: dev.account.person?.phones?.[0]?.phone ?? dev.account.company?.phones?.[0]?.phone ?? null } : null }
        : null;
    const name = serviceCentreName(t.context);
    return { ...t, ...repair, device, serviceCenter: name ? { name } : null };
}

const TICKET_INCLUDE = {
    ...repairInclude,
    ticketStatus: { select: { label: true, color: true, isTerminal: true } },
    ticketWorker: { select: { label: true, color: true } },
    pipeline:     { select: { id: true, label: true, color: true } },
} as const;

/**
 * GET /api/tickets?pipelineId=P1
 *
 * Two modes:
 *
 * 1. **List mode (default)** — every matching ticket, bare array. This is what
 *    every caller before the Repair Tickets rework expects (`UniversalHelperSearch`,
 *    `TodaysPulse`), so it must not change shape.
 *
 * 2. **Sync mode** — `?sync=1[&cursor=<id>|&since=<iso>]`, for the Repair Tickets
 *    board, which pages 25 at a time and caches its local table (see
 *    `useTicketsDelta.ts`). Returns an ENVELOPE:
 *      { mode: "page",  rows, nextCursor, computedAt }
 *      { mode: "delta", rows, overflow, computedAt }
 *    Filters (status/priority/warranty/date/search) are server-side here — with
 *    paging, filtering the browser's array would only filter whatever page
 *    happened to be loaded. `closed=hide` leaves closed (terminal) tickets out,
 *    unless there is a search or a picked status (see `ticketListView.ts`).
 *
 *    A caller that sends `closed` (hide | show) also promises to filter its own
 *    rows, so its delta carries every changed ticket, whatever its status,
 *    priority or warranty. That is how a ticket that just closed, or left the
 *    picked status, reaches the browser and is dropped from the saved copy.
 *
 *    There is no delete tombstone for tickets (unlike vouchers' `AuditLog`), so a
 *    hard-deleted ticket inside the client's loaded window is not chased down by
 *    a delta — the client's own `MAX_AGE_MS` cache expiry is the backstop, same
 *    as the POS product cache. Ticket hard-deletes are already rare and gated
 *    (blocked by linked vouchers / child tickets), so this is an acceptable gap
 *    rather than new tombstone plumbing.
 */
export async function GET(req: Request) {
    const { response } = await requireAuth();
    if (response) return response;
    try {
        const { searchParams } = new URL(req.url);
        const pipelineId = searchParams.get("pipelineId");
        const from       = searchParams.get("from");
        const to         = searchParams.get("to");
        const search     = searchParams.get("search")?.trim() ?? "";
        const closed     = searchParams.get("closed");
        const searchedId = searchedTicketId(search);

        const searchOr: Prisma.TicketWhereInput[] = search ? [
            { repair: { device: { brand: { contains: search, mode: "insensitive" } } } },
            { repair: { device: { model: { contains: search, mode: "insensitive" } } } },
            { repair: { device: { account: { name: { contains: search, mode: "insensitive" } } } } },
            { repair: { device: { account: { person:  { phones: { some: { phone: { contains: search } } } } } } } },
            { repair: { device: { account: { company: { phones: { some: { phone: { contains: search } } } } } } } },
            { repair: { ticketNo: { contains: search, mode: "insensitive" } } },
            ...(searchedId ? [{ id: searchedId }] : []),
        ] : [];

        // Visibility is flat — any authenticated staff sees all tickets. Per-scope
        // read filtering (own/department/branch) was retired with the repair RBAC
        // re-wire; re-introduce a scope helper here if it comes back.
        const fixedWhere: Prisma.TicketWhereInput = {
            ...(pipelineId ? { pipelineId } : {}),
            ...(from || to ? {
                createdAt: {
                    ...(from ? { gte: new Date(from) } : {}),
                    ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
                },
            } : {}),
            ...(searchOr.length > 0 ? { OR: searchOr } : {}),
        };
        const where: Prisma.TicketWhereInput = {
            ...fixedWhere,
            ...movingFiltersWhere({
                status:   searchParams.get("status"),
                priority: searchParams.get("priority"),
                warranty: searchParams.get("warranty"),
                closed, search,
            }),
        };

        if (!searchParams.get("sync")) {
            // ── List mode — bare array, unchanged for existing callers ──────────
            const tickets = await prisma.ticket.findMany({
                where,
                orderBy: { createdAt: "desc" },
                include: TICKET_INCLUDE,
            });
            return NextResponse.json(tickets.map(flattenRepair));
        }

        // ── Sync mode (Repair Tickets board cache) ───────────────────────────────
        const computedAt = new Date();
        const since = parseSince(searchParams.get("since"));
        const orderBy: Prisma.TicketOrderByWithRelationInput[] = [{ createdAt: "desc" }, { id: "desc" }];

        if (since) {
            const { changed, overflow } = await deltaSlice((take) => prisma.ticket.findMany({
                where: { ...(closed ? fixedWhere : where), updatedAt: { gt: since } },
                orderBy,
                take,
                include: TICKET_INCLUDE,
            }));
            return deltaResponse(changed.map(flattenRepair), overflow, computedAt);
        }

        const { cursor, take } = parseCursor(searchParams, { defaultLimit: 25, maxLimit: 25 });
        // The cursor ticket may have closed since the last page, so it is no longer
        // in `where`: drop it by id. A blind `skip: 1` would skip a real ticket.
        const fromCursor = await prisma.ticket.findMany({
            where,
            orderBy,
            take: take + (cursor ? 2 : 1),
            ...(cursor ? { cursor: { id: cursor } } : {}),
            include: TICKET_INCLUDE,
        });
        const rowsPlusOne = fromCursor.filter((t) => t.id !== cursor).slice(0, take + 1);
        const { rows: found, nextCursor } = pageSlice(rowsPlusOne, take);

        return pageResponse(found.map(flattenRepair), nextCursor, computedAt);
    } catch (e) {
        return handleApiError(e, "Failed to fetch tickets");
    }
}

export async function POST(req: Request) {
    // Open to all staff by design — owner's decision (2026-10-18).
    const { user, response } = await requireAuth();
    if (response) return response;
    try {
        const { data, error } = await validateRequest(req, createTicketSchema);
        if (error) return error;
        const body = data;
        // The bill-to ledger is the ticket's only link to its customer, so a picked
        // person / company sent without one is looked up, never saved as nobody.
        let accountId = body.billingAccountId ?? null;
        if (!accountId && (body.personId || body.companyId)) {
            const ledger = await prismaWhereSaved().account.findUnique({
                where: body.personId ? { personId: body.personId } : { companyId: body.companyId },
                select: { id: true },
            });
            if (!ledger) return NextResponse.json({ error: "This customer has no ledger account yet" }, { status: 400 });
            accountId = ledger.id;
        }
        const author = await buildActorSnapshot(user.id);

        // A repair ticket = a core Ticket (GL bridge on accountId) + a TicketRepair
        // detail carrying the device it was raised for.
        const ticket = await prisma.$transaction(async (tx) => {
            // No silent fallback: a failed number used to save a blank ticketNo.
            const ticketNo = await nextRefFromSeries(tx, "REPAIR_TICKET");

            const t = await tx.ticket.create({
                data: {
                    // Which till raised this — same column and resolver as every voucher.
                    sourceCounterId: await sourceCounterId(tx),
                    priority:   body.priority ?? Priority.MEDIUM,
                    notes:      body.notes || null,
                    pipelineId: body.pipelineId || "P1",
                    accountId,
                    createdBy:  author,
                    repair: {
                        create: {
                            ticketNo,
                            device: {
                                create: {
                                    type: body.deviceType,
                                    brand: body.brand,
                                    model: body.model,
                                    problem: body.problem,
                                    ...(accountId ? { accountId } : {}),
                                },
                            },
                            accessInfo:          body.accessInfo || null,
                            accessories:         body.accessories || null,
                            estimatedCost:       body.estimatedCost ? Number(body.estimatedCost) : null,
                            isWarranty:          Boolean(body.isWarranty),
                            warrantyStatus:      body.isWarranty ? "CLAIMED" : "NONE",
                            warrantyRef:         body.warrantyRef || null,
                            purchaseDate:        body.purchaseDate ? new Date(body.purchaseDate) : null,
                            sourceOrderTicketId: body.sourceShopOrderId ?? null,
                        },
                    },
                },
                include: repairInclude,
            });

            // Log initial status
            await tx.ticketLog.create({
                data: {
                    ticketId: t.id,
                    status:   "S1",
                    note:     "Ticket created",
                    author,
                },
            });

            return t;
        });

        // Auto-enter the entry-point worker for this status (a fromWorkerId=null
        // transition whose target applies to the status), so a new ticket is immediately
        // a workable item rather than a bare status. Lowest order wins.
        const entrySub = await findEntryWorker(ticket.status);
        if (entrySub) {
            await prisma.ticket.update({ where: { id: ticket.id }, data: { workerId: entrySub.id } });
            await prisma.ticketLog.create({
                data: { ticketId: ticket.id, status: ticket.status, workerId: entrySub.id, note: `Entered: ${entrySub.label}`, author },
            });
            // If the entry worker is an Action (auto Work), run it + chain (best-effort).
            await autoAdvance(ticket.id, user.id, { receivedTick: body.notifyReceived }).catch(() => { /* never blocks create */ });
        }

        await messageOnStatusEntry(ticket.id, ticket.status, user.id, undefined, body.notifyReceived);
        if (body.notifyReceived) await messageRepairReceived(ticket.id, ticket.status, user.id);
        return NextResponse.json({ ...flattenRepair(ticket), workerId: entrySub?.id ?? null });
    } catch (e) {
        return handleApiError(e, "Failed to create ticket");
    }
}
