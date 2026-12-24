import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, parseIdParam, validateRequest } from "@/shared/lib/api";
import { isR2Configured } from "@/shared/lib/storage/r2";
import type { requirePermission } from "@/shared/lib/auth/permissions";
import { staffName } from "@/modules/ecommerce/lib/shopStaffMoves";
import { ThreeDError, changeThreeD, loadThreeD, threeDOpSchema, threeDUploadUrl } from "@/modules/ecommerce/lib/productMedia";
import { THREE_D_VIEW_KEYS, type ThreeDView } from "@/modules/ecommerce/lib/threeDReady";

/**
 * A product's 3D side over HTTP — the same three calls for the office product page
 * (/api/ecommerce/products/[id]/3d) and the phone's Photos screen
 * (/api/mobile/photos/product/[id]/3d). Each route only adds its own gate.
 *
 *   GET   what is there and what is missing (ThreeDInfo)
 *   PATCH one change (threeDOpSchema)
 *   POST  { view, type, size } → { key, putUrl }: a signed upload; then PATCH { add: key, view }
 */
type Gate = () => ReturnType<typeof requirePermission>;
type Ctx = { params: Promise<{ id: string }> };

const uploadSchema = z.object({
    view: z.enum(THREE_D_VIEW_KEYS as [ThreeDView, ...ThreeDView[]]),
    type: z.string().max(100),
    size: z.number().int().positive(),
});

const failed = (e: unknown, what: string) =>
    e instanceof ThreeDError ? NextResponse.json({ error: e.message }, { status: e.message === "Product not found" ? 404 : 422 }) : handleApiError(e, what);

export function threeDRoutes(gate: Gate) {
    return {
        async GET(_req: Request, { params }: Ctx) {
            const { response } = await gate();
            if (response) return response;
            const { id, error } = await parseIdParam(params);
            if (error) return error;
            try {
                const info = await loadThreeD(id);
                return info ? NextResponse.json(info) : NextResponse.json({ error: "Product not found" }, { status: 404 });
            } catch (e) {
                return failed(e, "Could not load the 3D details");
            }
        },
        async PATCH(req: Request, { params }: Ctx) {
            const { response, user } = await gate();
            if (response) return response;
            const { id, error } = await parseIdParam(params);
            if (error) return error;
            const { data, error: bad } = await validateRequest(req, threeDOpSchema);
            if (bad) return bad;
            try {
                return NextResponse.json(await changeThreeD(id, data, await staffName(user.id)));
            } catch (e) {
                return failed(e, "Could not save the 3D details");
            }
        },
        async POST(req: Request, { params }: Ctx) {
            const { response } = await gate();
            if (response) return response;
            const { id, error } = await parseIdParam(params);
            if (error) return error;
            const { data, error: bad } = await validateRequest(req, uploadSchema);
            if (bad) return bad;
            if (!isR2Configured()) return NextResponse.json({ error: "File storage (R2) is not set up on this server." }, { status: 503 });
            try {
                return NextResponse.json(threeDUploadUrl(id, data.view, data.type, data.size));
            } catch (e) {
                return failed(e, "Could not prepare the upload");
            }
        },
    };
}
