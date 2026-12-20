import { NextResponse } from "next/server";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { requireIncomingKey } from "@/modules/incoming/lib/incomingApi";
import { AgentCopyError } from "@/modules/ecommerce/lib/agentProductCopy";
import { barcodeOnlySchema, saveBarcodeOnly } from "@/modules/ecommerce/lib/agentProductPrep";
import { publishChangeServer } from "@/shared/lib/realtime/serverPublish";

// POST /api/agent/products/[id]/barcode { value, source: "label" | <page url>, labelWebsite?, check? }
// — the maker's EAN / UPC, nothing else on the product changes (no stage, text or photo).
// check: true = judge only, save nothing. Answer: { result: "saved" | "would-save" | "already" | "not-saved", reason? }.

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
    if (!(await requireIncomingKey(req, "PRODUCT_COPY"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const id = Number((await ctx.params).id);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Bad product id" }, { status: 400 });
    const { data, error } = await validateRequest(req, barcodeOnlySchema);
    if (error) return error;
    try {
        const out = await saveBarcodeOnly(id, data);
        if (out.result === "saved") void publishChangeServer(["catalogue"]);
        return NextResponse.json(out);
    } catch (e) {
        if (e instanceof AgentCopyError) return NextResponse.json({ error: e.message }, { status: 404 });
        return handleApiError(e, "Failed to save the barcode");
    }
}
