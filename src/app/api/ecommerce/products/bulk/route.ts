import { NextResponse } from "next/server";
import { z } from "zod";
import { requireModuleAccess } from "@/shared/lib/auth/permissions";
import { validateRequest, handleApiError } from "@/shared/lib/api";
import { moveProducts } from "@/modules/ecommerce/lib/shopMoves";
import { recordStaffMoves, staffName, stagesNow } from "@/modules/ecommerce/lib/shopStaffMoves";

// POST /api/ecommerce/products/bulk { ids, action, reason? } — one stage move for
// one product (the product page) or many (the list's bulk bar). Which moves each
// stage allows: shopStageMoves.ts (owner, 2026-11-30); the rest are skipped and
// named back. new = off the Start list; start = to Start for the AI run; draft /
// ready; publish = live, or Pending until the publish rules are met; hide = off
// the shop for a while (stays Published, shows as Pending; `reason` optional);
// unhide = back live once the rules are met. Flag: /api/ecommerce/products/attention.

const schema = z.object({
    ids: z.array(z.coerce.number().int().positive()).min(1).max(5000),
    action: z.enum(["new", "start", "touchup", "draft", "ready", "publish", "hide", "unhide"]),
    reason: z.string().trim().max(500).optional(),
});

export async function POST(req: Request) {
    const mod = await requireModuleAccess("e-commerce");
    if (mod.response) return mod.response;
    const { data, error } = await validateRequest(req, schema);
    if (error) return error;
    try {
        const by = await staffName(mod.user.id);
        const before = await stagesNow(data.ids);
        const res = await moveProducts(data.ids, data.action, by, data.reason);
        // Each stage move joins the product's run list (owner, 2026-11-22).
        await recordStaffMoves(before, by);
        return NextResponse.json(res);
    } catch (e) {
        return handleApiError(e, "Could not move the products");
    }
}
