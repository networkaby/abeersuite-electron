import type { VoucherTemplateDefaults } from "@/shared/lib/print/voucherTemplateDefaults";

/**
 * Engineer copy of a repair ticket — an internal sheet that stays with the device:
 * what was reported, then blank lines the engineer fills in by hand. Someone types
 * those into the ticket later with Add Note.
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
    createdBy:     string | null;
    customerName:  string | null;
    device:        { type: string; brand: string; model: string };
    problem:       string;
    accessories:   string | null;
    accessInfo:    string | null;
    notes:         string | null;
    estimatedCost: string | null;
}

/** The Job Receipt template with only its letterhead kept: the terms, thanks line,
 *  signature and bank details speak to the customer, not to the engineer. */
export function engineerCopyTemplate(t: VoucherTemplateDefaults): VoucherTemplateDefaults {
    return {
        ...t,
        headerLine2: "Engineer Copy",
        termsText: "", footerLine: "", disclaimerLine: "",
        showSignature: false, showSignatureThermal: false,
        showBank: false, showBankThermal: false,
    };
}

const PRE: React.CSSProperties = { whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.4 };
const PIN: React.CSSProperties = { ...PRE, fontFamily: "monospace", fontWeight: 700 };

function WriteLines({ count, height }: { count: number; height: number }) {
    return Array.from({ length: count }, (_, i) => (
        <div key={i} style={{ height, borderBottom: "1px solid #000" }} />
    ));
}

// ── Thermal — 80mm roll strip ────────────────────────────────────────────────
function StripTitle({ children }: { children: React.ReactNode }) {
    return <div style={{ fontWeight: 700, textTransform: "uppercase", marginTop: 8 }}>{children}</div>;
}

function StripRow({ label, value }: { label: string; value: string }) {
    return (
        <div className="row">
            <span>{label}</span>
            <span style={{ fontWeight: 700, textAlign: "right", overflowWrap: "anywhere" }}>{value}</span>
        </div>
    );
}

function ThermalEngineerCopy({ data }: { data: EngineerCopyData }) {
    return (
        <>
            <div className="center">
                <div style={{ fontSize: 26, fontWeight: 700 }}>{data.ticketNo}</div>
                <div>{data.date}</div>
            </div>
            <div className="hr" />
            <StripRow label="Priority" value={data.priority} />
            {data.createdBy && <StripRow label="Created by" value={data.createdBy} />}
            <StripRow label="Customer" value={data.customerName ?? "—"} />
            <div className="hr" />
            <StripRow label="Type" value={data.device.type} />
            <StripRow label="Brand" value={data.device.brand} />
            <StripRow label="Model" value={data.device.model} />
            <StripTitle>Problem</StripTitle>
            <div style={PRE}>{data.problem}</div>
            <StripTitle>Accessories received</StripTitle>
            <div style={PRE}>{data.accessories ?? "None"}</div>
            <StripTitle>PIN / password</StripTitle>
            <div style={{ ...PIN, fontSize: 16 }}>{data.accessInfo ?? "Not given"}</div>
            {data.notes && (
                <>
                    <StripTitle>Internal notes</StripTitle>
                    <div style={PRE}>{data.notes}</div>
                </>
            )}
            {data.estimatedCost != null && (
                <div style={{ marginTop: 8 }}><StripRow label="Estimated cost" value={`₹ ${data.estimatedCost}`} /></div>
            )}
            <div className="hr" />
            <StripTitle>Checked / found</StripTitle>
            <WriteLines count={3} height={30} />
            <StripTitle>Work done</StripTitle>
            <WriteLines count={3} height={30} />
            <StripTitle>Parts needed</StripTitle>
            <WriteLines count={2} height={30} />
            <StripTitle>Cost</StripTitle>
            <WriteLines count={1} height={30} />
            <StripTitle>Engineer&apos;s name</StripTitle>
            <WriteLines count={1} height={30} />
            <StripTitle>Date</StripTitle>
            <WriteLines count={1} height={30} />
        </>
    );
}

// ── A4 — its own page: facts in boxes on top, wide writing areas below ───────
const A4_BOX: React.CSSProperties = { flex: 1, minWidth: 0, border: "1px solid #999", borderRadius: 4, padding: 8 };
const A4_TITLE: React.CSSProperties = { fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, marginBottom: 3 };

function A4Box({ title, children }: { title: string; children: React.ReactNode }) {
    return <div style={A4_BOX}><div style={A4_TITLE}>{title}</div>{children}</div>;
}

function A4Lines({ title, count }: { title: string; count: number }) {
    return (
        <div style={{ marginTop: 12, breakInside: "avoid" }}>
            <div style={{ ...A4_TITLE, marginBottom: 0 }}>{title}</div>
            <WriteLines count={count} height={28} />
        </div>
    );
}

function A4EngineerCopy({ data }: { data: EngineerCopyData }) {
    const { device } = data;
    const pair: React.CSSProperties = { display: "flex", gap: 10, marginTop: 10 };
    return (
        <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, marginTop: 6 }}>
                <div style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.1 }}>{data.ticketNo}</div>
                <div style={{ textAlign: "right" }}>
                    <div>{data.date}</div>
                    <div>Priority: <b>{data.priority}</b></div>
                    {data.createdBy && <div>Created by: {data.createdBy}</div>}
                </div>
            </div>
            <div style={pair}>
                <A4Box title="Customer"><b>{data.customerName ?? "—"}</b></A4Box>
                <A4Box title="Device">
                    <div>Type: <b>{device.type}</b></div>
                    <div>Brand: <b>{device.brand}</b></div>
                    <div>Model: <b>{device.model}</b></div>
                </A4Box>
                <A4Box title="PIN / password"><div style={{ ...PIN, fontSize: 16 }}>{data.accessInfo ?? "Not given"}</div></A4Box>
            </div>
            <div style={pair}>
                <A4Box title="Problem"><div style={PRE}>{data.problem}</div></A4Box>
                <A4Box title="Accessories received"><div style={PRE}>{data.accessories ?? "None"}</div></A4Box>
            </div>
            {(data.notes || data.estimatedCost != null) && (
                <div style={pair}>
                    {data.notes && <A4Box title="Internal notes"><div style={PRE}>{data.notes}</div></A4Box>}
                    {data.estimatedCost != null && <A4Box title="Estimated cost"><b>₹ {data.estimatedCost}</b></A4Box>}
                </div>
            )}
            <A4Lines title="Checked / found" count={4} />
            <A4Lines title="Work done" count={4} />
            <A4Lines title="Parts needed" count={3} />
            <div style={{ display: "flex", gap: 24 }}>
                {["Cost", "Engineer's name", "Date"].map((title) => (
                    <div key={title} style={{ flex: 1 }}><A4Lines title={title} count={1} /></div>
                ))}
            </div>
        </>
    );
}

// Two layouts on purpose — never stretch the thermal strip onto A4.
export function EngineerCopyBody({ data, thermal = false }: { data: EngineerCopyData; thermal?: boolean }) {
    return thermal ? <ThermalEngineerCopy data={data} /> : <A4EngineerCopy data={data} />;
}
