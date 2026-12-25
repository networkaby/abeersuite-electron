import { requirePermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { IS_COUNTER_PC } from "@/shared/lib/prisma/counterMode";
import { checkMatch, dbSwitchStatus, lockForSwitch, SwitchRefused, unlockPrimary, type MatchResult } from "@/shared/lib/db/dbSwitch.server";
import { isDbId } from "@/shared/lib/db/dbTargets";
import { envChecklist } from "@/shared/lib/db/envChecklist.server";
import { backupAvailability } from "@/shared/lib/backup/availability";
import { dispatchBackupWithCopy } from "@/shared/lib/backup/standbyCopy.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** The compare reads a checksum of every row in every table on both databases. */
export const maxDuration = 300;

/**
 * GET  /api/settings/db-switch — DB1 / DB2 / DB3, which is primary (NEXT_PUBLIC_DB_PRIMARY),
 *      last copy into the standby, and whether the primary is locked. Project ref only —
 *      no URLs or passwords leave.
 * POST /api/settings/db-switch — { action: "lock", confirm: "LOCK" } makes the primary
 *      read-only and compares both databases; the lock stays either way, the answer says
 *      whether they match (step 1 of a switch; step 2 is the Vercel setting and a
 *      redeploy). { action: "check" } compares again, e.g. after a copy.
 *      { action: "unlock" } undoes the lock. { action: "copy" } starts the nightly
 *      backup + copy into the standby now (what Lock needs), refused while the standby
 *      is writable or a copy is running.
 *
 * Office only: a counter holds just the primary's pooled URL (counter/config), so it can
 * neither see a standby nor switch.
 */
async function withChecklist() {
    const status = await dbSwitchStatus();
    return { ...status, checklist: await envChecklist(status) };
}

const domainOf = (req: Request) => (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(":")[0];

async function needBackupKeys(): Promise<void> {
    const { canBackup, missing } = await backupAvailability();
    if (!canBackup) throw new SwitchRefused(`Backup keys missing: ${missing.join(", ")}`);
}

export async function GET() {
    const { response } = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
    if (response) return response;
    if (IS_COUNTER_PC) return Response.json({ error: "Open this on the office site." }, { status: 404 });
    return Response.json(await withChecklist());
}

export async function POST(req: Request) {
    const { response } = await requirePermission(PERMISSIONS.SETTINGS_DB_SWITCH);
    if (response) return response;
    if (IS_COUNTER_PC) return Response.json({ error: "Open this on the office site." }, { status: 404 });

    const body = (await req.json().catch(() => null)) as { action?: string; confirm?: string; target?: string } | null;
    // Lock, check and copy are always about one standby, picked on the card.
    const target = isDbId(body?.target) ? body.target : null;
    if (!target && body?.action !== "unlock") return Response.json({ error: "Pick the standby database." }, { status: 400 });
    let match: MatchResult | null = null;
    try {
        if (body?.action === "check") {
            match = await checkMatch(target!);
        } else if (body?.action === "unlock") {
            await unlockPrimary();
        } else if (body?.action === "lock") {
            if (body.confirm !== "LOCK") return Response.json({ error: "Type LOCK to confirm." }, { status: 400 });
            match = await lockForSwitch(target!);
        } else if (body?.action === "copy") {
            const standby = (await dbSwitchStatus()).standbys.find((s) => s.id === target);
            if (!standby) throw new SwitchRefused(`${target} is not a standby on this site.`);
            if (standby.copyBlocked) throw new SwitchRefused(standby.copyBlocked);
            await needBackupKeys();
            await dispatchBackupWithCopy({ source: "manual", domain: domainOf(req), into: target! });
        } else {
            return Response.json({ error: "Unknown action." }, { status: 400 });
        }
        return Response.json({ ok: true, match, status: await withChecklist() });
    } catch (e) {
        if (e instanceof SwitchRefused) return Response.json({ error: e.message }, { status: 409 });
        console.error("[db-switch] failed:", e);
        return Response.json({ error: (e as Error).message }, { status: 500 });
    }
}
