import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/shared/lib/auth/permissions";
import { validateRequest } from "@/shared/lib/api";
import { normalizeMobile10 } from "@/shared/lib/auth/portalIdentifier";
import { WA_BILL_LINK_BASE, hasCopyCodeButton, hasImageHeader, isWaKind, sampleValuesFor } from "@/shared/lib/whatsapp/billTemplates";
import { SAMPLE_CARD_URL } from "@/modules/coupons/lib/couponCard";
import { encodeUpiPayCode } from "@/modules/pos/lib/upiPayLink";
import { listWaTemplates } from "@/shared/lib/whatsapp/waTemplateStore";
import { billWabaId, isBillSendConfigured, sendBillTemplate } from "@/shared/lib/whatsapp/metaTemplates";
import { listWaNumbers } from "@/shared/lib/whatsapp/waNumbers";
import { wabaParam } from "@/shared/lib/whatsapp/wabaParam";

type RouteCtx = { params: Promise<{ kind: string }> };

const schema = z.object({ mobile: z.string() });

// POST /api/settings/whatsapp-templates/[kind]/test — send the APPROVED copy,
// filled with sample values, to one number. Works while switched off, so a
// template can be checked before bills start using it.
export async function POST(req: Request, { params }: RouteCtx) {
    const { response } = await requirePermission("settings:manage");
    if (response) return response;

    const { kind } = await params;
    if (!isWaKind(kind)) {
        return NextResponse.json({ error: "Unknown template kind" }, { status: 404 });
    }
    const { data, error } = await validateRequest(req, schema);
    if (error) return error;

    const mobile10 = normalizeMobile10(data.mobile);
    if (!mobile10) return NextResponse.json({ error: "Enter a 10-digit mobile number." }, { status: 422 });
    if (!(await isBillSendConfigured())) return NextResponse.json({ error: "WhatsApp sending is not set up on this server." }, { status: 422 });

    const t = (await listWaTemplates(wabaParam(req))).find((x) => x.kind === kind);
    if (!t?.approved) return NextResponse.json({ error: "Nothing approved yet — a test can only use an approved template." }, { status: 422 });

    // A template only sends from a number in its own account: the bills number
    // for the bills account, else one of that account's numbers.
    let fromNumberId: string | null = null;
    if (t.wabaId !== (await billWabaId())) {
        fromNumberId = (await listWaNumbers()).find((n) => n.wabaId === t.wabaId)?.phoneNumberId ?? null;
        if (!fromNumberId) return NextResponse.json({ error: "No number of ours is in that account to test from." }, { status: 422 });
    }

    // A photo-header kind needs a real photo: a sample QR, or the sample coupon card.
    const payCode = hasImageHeader(kind) && kind !== "COUPON" ? encodeUpiPayCode({ vpa: "shop@upi", amount: 1250, note: "" }) : null;
    try {
        await sendBillTemplate({
            mobile10,
            name: t.approved.name,
            approved: t.approved,
            values: sampleValuesFor(kind),
            linkCode: payCode ?? "0",
            copyCode: hasCopyCodeButton(kind) ? sampleValuesFor(kind).code : undefined,
            headerImage: kind === "COUPON" ? SAMPLE_CARD_URL : payCode ? `${WA_BILL_LINK_BASE}${payCode}/qr` : undefined,
            fromNumberId,
        });
        return NextResponse.json({ ok: true });
    } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : "Send failed" }, { status: 502 });
    }
}
