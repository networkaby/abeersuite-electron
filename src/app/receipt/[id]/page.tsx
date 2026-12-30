import { prisma } from "@/shared/lib/prisma/prismaClient";
import { notFound } from "next/navigation";
import PrintToolbar from "@/shared/components/print/PrintToolbar";
import ReceiptPreview from "@/shared/components/print/ReceiptPreview";
import type { ThermalReceiptSample } from "@/shared/components/print/ThermalReceiptPreview";
import { formatDateTime } from "@/shared/lib/format/formatDate";
import { selectPrimaryPhone, selectPrimaryEmail } from "@/shared/lib/prisma/fragments";
import { getVoucherTemplate, resolvePaperFormat } from "@/shared/lib/print/voucherTemplate";
import { resolveTemplateForFormat } from "@/shared/lib/print/voucherTemplateDefaults";
import { RepairTicketBody, type RepairTicketBodyData } from "@/shared/components/print/RepairTicketBody";
import { EngineerCopyBody, engineerCopyTemplate, type EngineerCopyData } from "@/shared/components/print/EngineerCopyBody";
import { requireStaffPage } from "@/shared/lib/auth/permissions";
import { loadCurrencySymbol } from "@/shared/lib/format/currencySymbol.server";

// Repair ticket / job receipt. Prints through the shared template-driven
// renderer (REPAIR_TICKET kind) following the house print rule: thermal fires
// the combined bridge first and falls back to the browser, where a format
// picker switches A4 / thermal — each format rendering its own template. The
// ticket-specific middle (device / problem / estimate) is the <RepairTicketBody>
// — its OWN document, not the invoice line-items layout; the header + terms +
// signature + footer chrome are shared.
//
// `?copy=engineer` prints the engineer copy instead (device PIN + writing lines;
// staff only, see EngineerCopyBody), 80mm unless `?paper=A4`. `?then=engineer`
// prints the customer slip and then moves this same window on to the engineer
// copy: a second window opened after a save is stopped by the popup blocker.

export default async function ReceiptPage({
    params,
    searchParams,
}: {
    params:        Promise<{ id: string }>;
    searchParams?: Promise<{ paper?: string; autoprint?: string; mode?: string; copy?: string; then?: string }>;
}) {
    await requireStaffPage();
    await loadCurrencySymbol();

    const { id } = await params;
    const sp = (await searchParams) ?? {};

    const ticket = await prisma.ticket.findUnique({
        where: { id: Number(id) },
        include: {
            repair: {
                include: {
                    device: {
                        include: {
                            account: {
                                include: {
                                    person: { include: { phones: selectPrimaryPhone, emails: selectPrimaryEmail } },
                                    company: { include: { phones: selectPrimaryPhone, emails: selectPrimaryEmail } },
                                },
                            },
                        },
                    },
                },
            },
        },
    });

    if (!ticket?.repair) notFound();

    // Print template (org header / GSTIN / address / footer / terms) — the same
    // per-kind registry the vouchers use, so the shop's branding is configured
    // once on the Print Templates settings page.
    const engineerCopy = sp.copy === "engineer";
    const jobTemplate = await getVoucherTemplate("REPAIR_TICKET");
    const template = engineerCopy ? engineerCopyTemplate(jobTemplate) : jobTemplate;
    // Repair family: the template's default paper decides (no ticks on the
    // form) — thermal default = the thermal way (bridge once on mount).
    const format = resolvePaperFormat(template, sp.paper, engineerCopy ? "thermal" : sp.mode);
    const isThermal = format === "THERMAL_80MM";
    const autoPrint = sp.autoprint !== "0";

    const { device } = ticket.repair;
    const owner = device.account?.person ?? device.account?.company;
    const account = owner
        ? {
              name: owner.name,
              phone: owner.phones[0]?.phone ?? null,
              email: owner.emails[0]?.email ?? null,
          }
        : null;
    const createdByName = (ticket.createdBy as { userName?: string })?.userName ?? null;
    const ticketNo = ticket.repair.ticketNo || `#${String(ticket.id).padStart(4, "0")}`;

    // Minimal sample — the shared header/footer chrome reads reference/date/party;
    // the ticket body below carries everything else. No line-items table.
    const sample: ThermalReceiptSample = {
        reference:  ticketNo,
        date:       formatDateTime(ticket.createdAt),
        partyName:  account?.name ?? null,
        partyPhone: engineerCopy ? null : account?.phone ?? null,
        lines:      [],
        subtotal:   null,
        taxAmount:  null,
        total:      null,
        notes:      null,
    };

    const bodyData: RepairTicketBodyData = {
        ticketNo,
        date:          formatDateTime(ticket.createdAt),
        customer:      { name: account?.name ?? null, phone: account?.phone ?? null, email: account?.email ?? null },
        device:        { type: device.type, brand: device.brand, model: device.model },
        problem:       device.problem,
        accessories:   ticket.repair.accessories ?? null,
        estimatedCost: ticket.repair.estimatedCost != null ? String(ticket.repair.estimatedCost) : null,
        priority:      ticket.priority,
        createdBy:     createdByName,
    };
    // Built only for the engineer copy, so the PIN is never in the customer slip's page.
    const engineerData: EngineerCopyData | null = engineerCopy
        ? {
              ticketNo,
              date:          bodyData.date,
              priority:      bodyData.priority,
              createdBy:     createdByName,
              customerName:  account?.name ?? null,
              device:        bodyData.device,
              problem:       bodyData.problem,
              accessories:   bodyData.accessories,
              accessInfo:    ticket.repair.accessInfo || null,
              notes:         ticket.notes || null,
              estimatedCost: bodyData.estimatedCost != null ? String(bodyData.estimatedCost) : null,
          }
        : null;
    const body = engineerData
        ? <EngineerCopyBody data={engineerData} thermal={isThermal} />
        : <RepairTicketBody data={bodyData} thermal={isThermal} />;

    return (
        <ReceiptPreview
            format={format}
            template={template}
            sample={sample}
            body={body}
            toolbar={
                <PrintToolbar
                    bridge={isThermal && autoPrint
                        ? {
                            // Its own command: an older counter app refuses it and this
                            // page stays open, instead of printing the wrong slip.
                            endpoint: engineerData ? "/print/engineer-copy" : "/print/voucher",
                            payload:  {
                                kind:     engineerData ? "REPAIR_ENGINEER_COPY" : "REPAIR_TICKET",
                                title:    `${engineerData ? "Engineer copy" : "Ticket"} ${ticketNo}`,
                                sample,
                                // Device / problem / estimate body — the bridge
                                // renders it (sample.lines is empty for a ticket).
                                body:     engineerData ?? bodyData,
                                template: resolveTemplateForFormat(template, "THERMAL_80MM"),
                            },
                        }
                        : undefined}
                    autoPrint={autoPrint}
                    showFormatPicker
                    currentPaper={format}
                    next={!engineerCopy && sp.then === "engineer"
                        ? { href: `/receipt/${ticket.id}?copy=engineer`, label: "Engineer copy" }
                        : undefined}
                />
            }
            docTitle={`${engineerCopy ? "Engineer copy" : "Receipt"} - Ticket ${ticketNo}`}
        />
    );
}
