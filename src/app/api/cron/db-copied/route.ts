import { requireIncomingKey } from "@/modules/incoming/lib/incomingApi";
import { isDbId } from "@/shared/lib/db/dbTargets";
import { markCopyFinished } from "@/shared/lib/db/dbSwitch.server";
import { recordJobResponse } from "@/modules/administration/lib/jobRuns";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** A "Lock and copy" compares both databases inside this call (checksums of every table). */
export const maxDuration = 300;

/**
 * POST /api/cron/db-copied — backup.yml reports the nightly copy into staging.
 * Body { into: "DB1" | "DB2", ok: boolean }. Same key as /api/cron/backup (CRON_SECRET or
 * the Incoming API cron key).
 *
 * When a "Lock and copy" is waiting on this copy, the compare runs here: a match keeps
 * the primary locked for the switch, anything else unlocks it. A false "ok" cannot make
 * a switch go wrong on its own - the compare refuses on any difference.
 */
export async function POST(req: Request) {
    if (!(await requireIncomingKey(req, "CRON"))) {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    return recordJobResponse("dbCopy", async () => {
        const body = (await req.json().catch(() => null)) as { into?: unknown; ok?: unknown } | null;
        if (!isDbId(body?.into) || typeof body?.ok !== "boolean") {
            return Response.json({ error: "Body must be { into: 'DB1' | 'DB2', ok: boolean }." }, { status: 400 });
        }
        try {
            return Response.json(await markCopyFinished(body.into, body.ok));
        } catch (e) {
            console.error("[cron/db-copied] could not record the copy:", e);
            return Response.json({ error: (e as Error).message }, { status: 500 });
        }
    });
}
