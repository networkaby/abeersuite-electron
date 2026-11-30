import { NextResponse } from "next/server";
import { requireModuleAccess } from "@/shared/lib/auth/permissions";
import { handleApiError } from "@/shared/lib/api";
import { runTaskRecurrences } from "@/modules/administration/lib/runTaskRecurrences";

// POST /api/admin-task-recurrences/run
// Admin-triggered sweep ("Generate now" on the Recurring Tasks page). The same
// sweep also runs from /api/cron/communications every 30 min and on every board
// read, so this is a convenience, not the only path. `failed` names any recurring
// task that could not be created, so the button says so instead of "Nothing due".
export async function POST() {
    const { response } = await requireModuleAccess("administration");
    if (response) return response;
    try {
        const { generated, failed } = await runTaskRecurrences();
        return NextResponse.json({ ok: true, generated, failed });
    } catch (e) {
        return handleApiError(e, "Failed to generate tasks");
    }
}
