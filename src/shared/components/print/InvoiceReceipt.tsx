import { notFound } from "next/navigation";
import PrintToolbar from "@/shared/components/print/PrintToolbar";
import ReceiptPreview from "@/shared/components/print/ReceiptPreview";
import { resolvePaperFormat } from "@/shared/lib/print/voucherTemplate";
import { loadInvoicePrint } from "@/modules/accountancy/lib/invoicePrintData";

// Shared invoice-print body for InvVoucher-shaped sales. Extracted so both
// the staff print surface (`/receipt/invoice/[id]`, any voucher, full paper/
// autoprint controls) and the customer bill view (`/portal/orders/[id]/bill`,
// ownership-checked, always A4/ONLINE_INVOICE) render from one place — the
// two callers differ only in WHO may reach this component and WHICH params
// they're allowed to pass, not in how the receipt itself is built. The data
// itself comes from loadInvoicePrint, which the silent thermal reprint
// (`/api/print/thermal/inv/[id]`) shares too.
export default async function InvoiceReceipt({
    id,
    kindParam = "SALE",
    placeOfSupplyParam = "",
    paper,
    mode,
    autoprint,
    embed = false,
}: {
    id: string;
    kindParam?: string;
    placeOfSupplyParam?: string;
    paper?: string;
    /** "thermal" when the document arrived by the thermal way (fires the bridge). */
    mode?: string;
    autoprint?: string;
    /** Drawn inside another screen (the customer app's bill view): the page
     *  sheet only, its styles kept to its own box, no print toolbar. */
    embed?: boolean;
}) {
    const data = await loadInvoicePrint({ id: Number(id), kindParam, placeOfSupplyParam });
    if (!data) notFound();
    const { template, sample, posRelayPayload, reference } = data;

    // ?paper= override wins; then ?mode=thermal; otherwise A4.
    const format = resolvePaperFormat(template, paper, mode);

    // Print rule (two ways): the thermal way (`?mode=thermal`, POS reprint /
    // 3-dot "Print (thermal)") fires the bridge once; no printer / bridge down
    // leaves this page open as the format-selection page. Any other way in is
    // the selection page from the start. `?autoprint=0` suppresses auto-fire.
    const isThermal = format === "THERMAL_80MM" && mode === "thermal";
    const autoPrint = autoprint !== "0";

    return (
        <ReceiptPreview
            format={format}
            template={template}
            sample={sample}
            previewMode={embed}
            previewFill={embed}
            toolbar={
                embed ? undefined : (
                    <PrintToolbar
                        bridge={posRelayPayload && isThermal && autoPrint
                            ? { endpoint: "/print/pos", payload: posRelayPayload }
                            : undefined}
                        autoPrint={autoPrint}
                        showFormatPicker
                        currentPaper={format}
                    />
                )
            }
            docTitle={`Invoice ${reference}`}
        />
    );
}
