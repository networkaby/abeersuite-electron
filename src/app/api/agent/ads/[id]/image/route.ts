import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/shared/lib/api";
import { requireIncomingKey } from "@/modules/incoming/lib/incomingApi";
import { AdsChangedError } from "@/shared/lib/shop/shopAdsStore";
import { AD_IMAGE_MAX_BYTES, AgentAdError, fetchAdImage, setAgentAdImage, zodMessage } from "@/modules/ecommerce/lib/agentAds";

/**
 * POST /api/agent/ads/:id/image — the artwork of one of Claude's own STATIC ads.
 * Multipart form-data `file` (+ `alt`), or JSON { url, alt? } — an https link the
 * server reads once. JPG / PNG / WebP, up to 5 MB, the shape of the ad's size and
 * at least its pixels (at most twice them). Stored in our Cloudinary (shop/ads).
 * Answer: { mode, note, picture, ad }.
 */

const json = z.object({ url: z.string().url().startsWith("https://").max(2000), alt: z.string().trim().max(160).optional() }).strict();

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
    if (!(await requireIncomingKey(req, "SHOP_ADS"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const { id } = await ctx.params;
    try {
        let bytes: Buffer;
        let alt: string | undefined;
        if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
            const form = await req.formData();
            const file = form.get("file");
            if (!(file instanceof Blob)) return NextResponse.json({ error: "Send the picture as the `file` field" }, { status: 400 });
            if (file.size > AD_IMAGE_MAX_BYTES) return NextResponse.json({ error: "file: the picture is over 5 MB" }, { status: 400 });
            bytes = Buffer.from(await file.arrayBuffer());
            const a = form.get("alt");
            alt = typeof a === "string" && a.trim() ? a.trim().slice(0, 160) : undefined;
        } else {
            const parsed = json.safeParse(await req.json().catch(() => null));
            if (!parsed.success) return NextResponse.json({ error: zodMessage(parsed.error) }, { status: 400 });
            bytes = await fetchAdImage(parsed.data.url);
            alt = parsed.data.alt;
        }
        return NextResponse.json(await setAgentAdImage(id, bytes, alt));
    } catch (e) {
        if (e instanceof AgentAdError) return NextResponse.json({ error: e.message }, { status: e.status });
        if (e instanceof AdsChangedError) return NextResponse.json({ error: "The ad list is busy — try again in a moment" }, { status: 409 });
        return handleApiError(e, "Failed to save the picture");
    }
}
