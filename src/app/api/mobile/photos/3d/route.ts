import { NextResponse } from "next/server";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { requirePermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { handleApiError } from "@/shared/lib/api";

// GET /api/mobile/photos/3d — ids of the products still short of a 3D photo, video or
// size. Ids only: the phone already holds the catalogue (names, photos).
export async function GET() {
    const { response } = await requirePermission(PERMISSIONS.MOBILE_PHOTOS_EDIT);
    if (response) return response;
    try {
        const rows = await prisma.productThreeD.findMany({ where: { status: "MEDIA_NEEDED", product: { isActive: true } }, select: { productId: true } });
        return NextResponse.json({ ids: rows.map((r) => r.productId) });
    } catch (e) {
        return handleApiError(e, "Could not load the 3D list");
    }
}
