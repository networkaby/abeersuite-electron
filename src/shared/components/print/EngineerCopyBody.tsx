import type { VoucherTemplateDefaults } from "@/shared/lib/print/voucherTemplateDefaults";

/**
 * Engineer copy of a repair ticket — a short internal slip that stays with the device.
 * Main details only, to save paper: no shop header, no writing lines. The engineer
 * writes on the blank back; someone types that into the ticket later with Add Note.
 *
 * STAFF ONLY: it carries the device PIN / password and the internal notes. Render it
 * only behind requireStaffPage (/receipt/[id]?copy=engineer), never on a portal or
 * customer page. The customer's phone and email are left out on purpose.
 *
 * The 80mm layout is mirrored by printEngineerCopyMiddle in hardware-bridge/thermal.js.
 */
export interface EngineerCopyData {
    ticketNo:      string;
    date:          string;
    priority:      string;
    customerName:  string | null;
    device:        { type: string; brand: string; model: string };
    problem:       string;
    accessories:   string | null;
    accessInfo:    string | null;
    notes:         string | null;
    estimatedCost: string | null;
}

/** The Job Receipt template with its header and footer switched off. What is left of it
 *  is the thermal paper width and font. */
export function engineerCopyTemplate(t: VoucherTemplateDefaults): VoucherTemplateDefaults {
    return {
        ...t,
        headerLine2: "Engineer Copy",
        termsText: "", footerLine: "", disclaimerLine: "",
        showLogo: false,          showLogoThermal: false,
        showHeaderText: false,    showHeaderTextThermal: false,
        showAddress: false,       showAddressThermal: false,
        showBranchAddress: false, showBranchAddressThermal: false,
        showGstin: false,         showGstinThermal: false,
        showPhone: false,         showPhoneThermal: false,
        showSignature: false,     showSignatureThermal: false,
        showBarcode: false,       showBarcodeThermal: false,
        showBank: false,          showBankThermal: false,
    };
}

/** Label → value, in print order; a blank note or estimate prints nothing. */
function engineerRows(data: EngineerCopyData): { label: string; value: string }[] {
    const { device } = data;
    return [
        { label: "Customer",    value: data.customerName ?? "—" },
        { label: "Device",      value: `${device.type}, ${device.brand} ${device.model}` },
        { label: "Problem",     value: data.problem },
        { label: "Accessories", value: data.accessories ?? "None" },
        { label: "PIN",         value: data.accessInfo ?? "Not given" },
        ...(data.notes ? [{ label: "Notes", value: data.notes }] : []),
        ...(data.estimatedCost != null ? [{ label: "Estimate", value: `₹ ${data.estimatedCost}` }] : []),
    ];
}

const VALUE: React.CSSProperties = { whiteSpace: "pre-wrap", overflowWrap: "anywhere" };

// ── Thermal — 80mm roll strip ────────────────────────────────────────────────
function ThermalEngineerCopy({ data }: { data: EngineerCopyData }) {
    return (
        <>
            <div className="center" style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.1 }}>{data.ticketNo}</div>
            <div className="row"><span>{data.date}</span><b>{data.priority}</b></div>
            <div className="hr" />
            {engineerRows(data).map((r) => (
                <div key={r.label} style={{ ...VALUE, lineHeight: 1.35 }}>{r.label}: <b>{r.value}</b></div>
            ))}
        </>
    );
}

// ── A4 — its own layout: label column + wide value column, top of the page only ──
function A4EngineerCopy({ data }: { data: EngineerCopyData }) {
    return (
        <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, borderBottom: "1px solid #000", paddingBottom: 4 }}>
                <div style={{ fontSize: 32, fontWeight: 800, lineHeight: 1.1 }}>{data.ticketNo}</div>
                <div>{data.date} · <b>{data.priority}</b></div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: "4px 12px", marginTop: 8, fontSize: 14 }}>
                {engineerRows(data).map((r) => (
                    <div key={r.label} style={{ display: "contents" }}>
                        <div>{r.label}</div>
                        <div style={{ ...VALUE, fontWeight: 700 }}>{r.value}</div>
                    </div>
                ))}
            </div>
        </>
    );
}

// Two layouts on purpose — never stretch the thermal strip onto A4.
export function EngineerCopyBody({ data, thermal = false }: { data: EngineerCopyData; thermal?: boolean }) {
    return thermal ? <ThermalEngineerCopy data={data} /> : <A4EngineerCopy data={data} />;
}
