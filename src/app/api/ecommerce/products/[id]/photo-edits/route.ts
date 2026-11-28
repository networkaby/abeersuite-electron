import { NextResponse } from "next/server";
import { z } from "zod";
import { requireModuleAccess } from "@/shared/lib/auth/permissions";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { AgentCopyError } from "@/modules/ecommerce/lib/agentProductCopy";
import { forgetPhotoEdit, photoEditsOf } from "@/modules/ecommerce/lib/agentProductPrep";

// GET  /api/ecommerce/products/[id]/photo-edits — the AI's photo edits and their originals.
// POST /api/ecommerce/products/[id]/photo-edits { url } — staff restored the original of
// that edited photo (owner, 2026-11-29): drop the record, mark the original treated.
// The product screen swaps the photo in its own (autosaved) gallery.

async function productId(ctx: { params: Promise<{ id: string }> }) {
    const id = Number((await ctx.params).id);
    return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
    const mod = await requireModuleAccess("e-commerce");
    if (mod.response) return mod.response;
    const id = await productId(ctx);
    if (!id) return NextResponse.json({ error: "Bad product id" }, { status: 400 });
    try {
        return NextResponse.json({ edits: await photoEditsOf(id) }, { headers: { "Cache-Control": "private, max-age=30" } });
    } catch (e) {
        return handleApiError(e, "Could not read the photo edits");
    }
}

const schema = z.object({ url: z.string().url().max(2000) });

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
    const mod = await requireModuleAccess("e-commerce");
    if (mod.response) return mod.response;
    const id = await productId(ctx);
    if (!id) return NextResponse.json({ error: "Bad product id" }, { status: 400 });
    const { data, error } = await validateRequest(req, schema);
    if (error) return error;
    try {
        return NextResponse.json(await forgetPhotoEdit(id, data.url));
    } catch (e) {
        if (e instanceof AgentCopyError) return NextResponse.json({ error: e.message }, { status: 409 });
        return handleApiError(e, "Could not restore the original");
    }
}
