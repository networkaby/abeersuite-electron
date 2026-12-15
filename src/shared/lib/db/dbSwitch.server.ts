/**
 * Switching DB1 / DB2 — the LOCK step, plus the nightly copy's bookkeeping.
 *
 * A switch is two steps (owner, 2026-11-18: "simplify", rare switches, easy to trust):
 *   1. "Lock and copy" here (owner, 2026-12-15: "freeze the source, then copy"). The
 *      primary goes READ-ONLY first, then a fresh copy runs into the standby (backup.yml,
 *      ~10 min). A lock that only compared against the last nightly copy could never
 *      pass: jobs and sign-ins write all day. When the copy reports back
 *      (/api/cron/db-copied) every table is compared by row checksum: a match leaves the
 *      primary locked and "ready"; a failure or a difference unlocks it again. A copy
 *      that never reports back unlocks it after SWITCH_COPY_STALE_MS.
 *   2. Change NEXT_PUBLIC_DB_PRIMARY on Vercel and redeploy. The deploy's migrate step
 *      (scripts/migrate-primary.mjs) makes the new primary writable before migrating.
 *
 * "Unlock" cancels step 1 at any point before the redeploy.
 *
 * When the primary is DEAD there is nothing to lock or compare: change the setting and
 * redeploy. The loss is whatever happened since the last copy.
 */
import "server-only";
import type { PoolClient } from "pg";
import { projectRefFromDbUrl } from "@/shared/lib/backup/dbUrl";
import { dbTarget, isDualDb, otherDb, type DbId } from "./dbTargets";
import { currentPrimary, DB_READ_ONLY_SQL, readSwitchRow, SWITCH_TABLE_SQL, withDb, type SwitchRow } from "./dbPrimary";

/** A copy that has not reported back within this long is treated as dead. */
const COPY_STALE_MS = 2 * 60 * 60 * 1000;
/** A frozen primary waits this long for its copy to report back, then unlocks itself. */
const SWITCH_COPY_STALE_MS = 30 * 60 * 1000;

/** Runs `fn` in a transaction that may write even on a read-only database. */
async function writeTx<T>(id: DbId, fn: (c: PoolClient) => Promise<T>): Promise<T> {
    return withDb(id, async (c) => {
        await c.query("BEGIN READ WRITE");
        try {
            const out = await fn(c);
            await c.query("COMMIT");
            return out;
        } catch (e) {
            await c.query("ROLLBACK").catch(() => {});
            throw e;
        }
    });
}

const setReadOnlySql = (on: boolean) =>
    `DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET default_transaction_read_only = ${on ? "on" : "off"}', current_database()); END $$`;

/**
 * `ALTER DATABASE … SET default_transaction_read_only` reaches only NEW server sessions,
 * and Supabase's pooler keeps old ones: a lock left pooled sessions WRITABLE (a sale
 * could land after the compare) and an unlock left them READ-ONLY (saves kept failing).
 * So after the change, end this role's other sessions; the pooler and the app's pools
 * reconnect with the new setting. A request mid-query at that moment fails once.
 */
const END_OTHER_SESSIONS_SQL = `SELECT count(pg_terminate_backend(pid))::int AS n FROM pg_stat_activity
    WHERE datname = current_database() AND pid <> pg_backend_pid()
      AND usename = current_user AND backend_type = 'client backend'`;

async function setReadOnly(id: DbId, on: boolean): Promise<void> {
    await writeTx(id, (c) => c.query(setReadOnlySql(on)));
    await withDb(id, (c) => c.query(END_OTHER_SESSIONS_SQL));
}

async function ensureRow(c: PoolClient, primary: DbId): Promise<void> {
    await c.query(SWITCH_TABLE_SQL);
    await c.query(
        `INSERT INTO "_db_switch" (only_row, primary_db, switched_at) VALUES (true, $1, 'epoch') ON CONFLICT (only_row) DO NOTHING`,
        [primary],
    );
}

// ── Status ──────────────────────────────────────────────────────────────────

export interface DbInfo {
    id: DbId;
    role: "primary" | "staging";
    projectRef: string;
    reachable: boolean;
    readOnly: boolean | null;
}

export interface DbSwitchStatus {
    dual: boolean;
    primary: DbId;
    staging: DbId | null;
    dbs: DbInfo[];
    copy: {
        startedAt: string | null;
        copiedAt: string | null;
        failedAt: string | null;
        into: string | null;
        file: string | null;
    };
    /** The primary is read-only: locked, waiting for the setting change + redeploy. */
    locked: boolean;
    /** The lock-then-copy switch: copying (frozen, copy running), ready (copy matched), or none. */
    switchState: "copying" | "ready" | null;
    /** Why the last switch attempt was undone, shown until the next one. */
    switchNote: string | null;
    /** Why "Lock and copy" would refuse right now, or null when it may be tried. */
    lockBlocked: string | null;
    /** Why "Copy into standby now" would be refused (or fail in backup.yml), or null. */
    copyBlocked: string | null;
}

/** Why a copy into the standby cannot start now, or null. Pure apart from `now`. */
export function copyStartProblem(row: SwitchRow | null, standby: DbInfo | undefined, now = new Date()): string | null {
    if (!standby) return "Only one database is set up (no DATABASE_URL_2).";
    if (!standby.reachable) return `${standby.id} is not answering.`;
    // backup.yml refuses to copy into a writable database (it may be in use) - say so
    // here instead of letting the run fail with a bare "Copy failed".
    if (standby.readOnly !== true) {
        return `${standby.id} is writable, so the copy refuses to overwrite it. In ${standby.id}'s Supabase SQL Editor run: ALTER DATABASE postgres SET default_transaction_read_only = on;`;
    }
    const startedAt = row?.copy_started_at ? new Date(row.copy_started_at) : null;
    const endedAt = Math.max(
        row?.copied_at ? new Date(row.copied_at).getTime() : 0,
        row?.copy_failed_at ? new Date(row.copy_failed_at).getTime() : 0,
    );
    if (startedAt && startedAt.getTime() > endedAt && now.getTime() - startedAt.getTime() < COPY_STALE_MS) {
        return "A copy into the standby is running right now. Wait for it to finish.";
    }
    return null;
}

async function probe(id: DbId): Promise<{ reachable: boolean; readOnly: boolean | null }> {
    try {
        const ro = await withDb(id, (c) => c.query<{ ro: boolean }>(DB_READ_ONLY_SQL));
        return { reachable: true, readOnly: ro.rows[0]?.ro === true };
    } catch {
        return { reachable: false, readOnly: null };
    }
}

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

export async function dbSwitchStatus(): Promise<DbSwitchStatus> {
    const primary = currentPrimary();
    const dual = isDualDb();
    const staging = dual ? otherDb(primary) : null;
    const ids: DbId[] = dual ? ["DB1", "DB2"] : ["DB1"];

    const [infos, firstRow] = await Promise.all([
        Promise.all(ids.map(async (id): Promise<DbInfo> => ({
            id,
            role: id === primary ? "primary" : "staging",
            projectRef: projectRefFromDbUrl(dbTarget(id)?.direct),
            ...(dual ? await probe(id) : { reachable: true, readOnly: null }),
        }))),
        dual ? readSwitchRow(primary).catch(() => null) : Promise.resolve(null),
    ]);
    let row = firstRow;
    let locked = infos.find((d) => d.id === primary)?.readOnly === true;
    let switchState = locked && staging ? switchStateOf(row, staging) : null;

    // Safety net: a frozen primary whose copy never reported back (GitHub stuck, run
    // cancelled before its report) must not stay read-only - the shop cannot bill.
    if (switchState === "copying" && Date.now() - new Date(row!.switch_lock_at!).getTime() > SWITCH_COPY_STALE_MS) {
        await unlockWithNote(`The copy into ${staging} did not report back within 30 minutes, so ${primary} was unlocked again.`);
        row = await readSwitchRow(primary).catch(() => null);
        locked = false;
        switchState = null;
        for (const d of infos) if (d.id === primary) d.readOnly = false;
    }

    return {
        dual,
        primary,
        staging,
        dbs: infos,
        copy: {
            startedAt: iso(row?.copy_started_at),
            copiedAt: iso(row?.copied_at),
            failedAt: iso(row?.copy_failed_at),
            into: row?.copy_into ?? null,
            file: row?.copy_file ?? null,
        },
        locked,
        switchState,
        switchNote: row?.switch_note ?? null,
        lockBlocked: !dual
            ? "Only one database is set up (no DATABASE_URL_2)."
            : locked
              ? null
              : copyStartProblem(row, infos.find((d) => d.id === staging)),
        copyBlocked: copyStartProblem(row, infos.find((d) => d.id === staging)),
    };
}

// ── Same data on both? ──────────────────────────────────────────────────────

const qi = (name: string) => `"${name.replace(/"/g, '""')}"`;

/**
 * Tables compared by ROW COUNT only. IncomingApi stamps lastUsedAt whenever a cron /
 * webhook key is used - the copy's own report to /api/cron/db-copied does that - so a
 * full compare could never pass (2026-11-20). Losing a "last used" time in a switch is
 * harmless; the keys themselves change only from Settings.
 */
const COUNT_ONLY_TABLES = new Set(["IncomingApi"]);

/**
 * Every public table's row count and an order-free checksum of all its rows, in one
 * round trip. A count + latest-updatedAt check missed an edit in a table without
 * updatedAt and a delete paired with an insert. Text output is pinned (time zone,
 * date style, float digits) so the same row prints the same on both databases.
 */
async function fingerprint(id: DbId): Promise<Map<string, string>> {
    return withDb(id, async (c) => {
        await c.query("BEGIN READ ONLY");
        try {
            await c.query(
                "SET LOCAL TimeZone = 'UTC'; SET LOCAL DateStyle = 'ISO, MDY'; SET LOCAL IntervalStyle = 'postgres'; SET LOCAL extra_float_digits = 1; SET LOCAL statement_timeout = '240s'",
            );
            const tables = await c.query<{ table_name: string }>(`
                SELECT table_name FROM information_schema.tables
                WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_db_switch'
                ORDER BY table_name`);
            const out = new Map<string, string>();
            if (tables.rows.length > 0) {
                const cols = tables.rows.map(({ table_name: t }, i) =>
                    COUNT_ONLY_TABLES.has(t)
                        ? `(SELECT count(*)::text FROM ${qi(t)}) AS c${i}`
                        : `(SELECT count(*)::text || '|' || coalesce(md5(string_agg(h, '' ORDER BY h)), '-') FROM (SELECT md5(x::text) AS h FROM ${qi(t)} x) s) AS c${i}`,
                );
                const r = await c.query<Record<string, string>>(`SELECT ${cols.join(", ")}`);
                tables.rows.forEach((t, i) => out.set(t.table_name, r.rows[0][`c${i}`]));
            }
            await c.query("COMMIT");
            return out;
        } catch (e) {
            await c.query("ROLLBACK").catch(() => {});
            throw e;
        }
    });
}

async function differences(a: DbId, b: DbId): Promise<string[]> {
    const [x, y] = await Promise.all([fingerprint(a), fingerprint(b)]);
    const diffs: string[] = [];
    for (const name of new Set([...x.keys(), ...y.keys()])) {
        const [a1, b1] = [x.get(name), y.get(name)];
        if (a1 === b1) continue;
        // Counts tell the owner something; checksums do not.
        const count = (v: string | undefined) => v?.split("|")[0] ?? "missing";
        diffs.push(count(a1) === count(b1) ? `${name} (same ${count(a1)} rows, contents differ)` : `${name} (${count(a1)} vs ${count(b1)} rows)`);
    }
    return diffs;
}

// ── Lock / unlock ───────────────────────────────────────────────────────────

export class SwitchRefused extends Error {}

function switchStateOf(row: SwitchRow | null, standby: DbId): "copying" | "ready" | null {
    if (row?.copy_into !== standby) return null;
    if (row.switch_lock_at) return "copying";
    if (row.switch_ready_at) return "ready";
    return null;
}

async function setSwitchState(id: DbId, state: { lockAt: boolean; ready: boolean; note: string | null }): Promise<void> {
    await writeTx(id, async (c) => {
        await ensureRow(c, id);
        await c.query(
            `UPDATE "_db_switch" SET switch_lock_at = ${state.lockAt ? "now()" : "NULL"},
                                     switch_ready_at = ${state.ready ? "now()" : "NULL"},
                                     switch_note = $1 WHERE only_row`,
            [state.note],
        );
    });
}

/** Unlock the primary and say why, for the card. */
async function unlockWithNote(note: string): Promise<void> {
    const id = currentPrimary();
    await setReadOnly(id, false);
    await setSwitchState(id, { lockAt: false, ready: false, note }).catch((e) =>
        console.error("[dbSwitch] unlocked, but could not save the note:", e),
    );
    console.info(`[dbSwitch] ${id} unlocked: ${note}`);
}

/**
 * Step 1 of a switch: freeze the primary, then start a fresh copy into the standby.
 * `startCopy` dispatches the backup run (standbyCopy.server.ts - passed in so this file
 * does not import it back). The compare happens when the copy reports in.
 */
export async function lockAndCopy(startCopy: () => Promise<unknown>): Promise<{ locked: DbId; next: DbId }> {
    if (!isDualDb()) throw new SwitchRefused("Only one database is set up.");
    const from = currentPrimary();
    const to = otherDb(from);

    for (const id of [from, to]) {
        const ok = await withDb(id, (c) => c.query("SELECT 1")).then(() => true, () => false);
        if (!ok) throw new SwitchRefused(`${id} (${id === from ? "primary" : "standby"}) is not answering.`);
    }
    const problem = copyStartProblem(await readSwitchRow(from), { id: to, ...(await probe(to)), role: "staging", projectRef: "" });
    if (problem) throw new SwitchRefused(problem);

    // Freeze FIRST (setReadOnly also ends every open session, so nothing half-written
    // survives), then mark the switch, then copy what is now fixed.
    await setReadOnly(from, true);
    try {
        await setSwitchState(from, { lockAt: true, ready: false, note: null });
        await startCopy();
    } catch (e) {
        await unlockWithNote(`Could not start the copy, so ${from} was unlocked again: ${(e as Error).message}`).catch(() => {});
        throw new SwitchRefused(`Could not start the copy, so ${from} stays unlocked: ${(e as Error).message}`);
    }
    console.info(`[dbSwitch] ${from} locked; copying into ${to}`);
    return { locked: from, next: to };
}

/** The copy that a "Lock and copy" started has reported: compare, then keep or undo the lock. */
async function finishSwitchCopy(from: DbId, to: DbId, ok: boolean): Promise<void> {
    if (!ok) return unlockWithNote(`The copy into ${to} failed, so ${from} was unlocked again.`);
    let diffs: string[];
    try {
        diffs = await differences(from, to);
    } catch (e) {
        return unlockWithNote(`Could not compare the two databases, so ${from} was unlocked again: ${(e as Error).message}`);
    }
    if (diffs.length > 0) {
        const shown = diffs.slice(0, 5).join("; ");
        return unlockWithNote(
            `After the copy the two databases still differ, so ${from} was unlocked again. ${shown}${diffs.length > 5 ? ` and ${diffs.length - 5} more` : ""}.`,
        );
    }
    await setSwitchState(from, { lockAt: false, ready: true, note: null });
    console.info(`[dbSwitch] ${from} and ${to} match; ready to switch`);
}

/** Undo the lock: the primary is writable again. */
export async function unlockPrimary(): Promise<DbId> {
    const id = currentPrimary();
    await unlockWithNote(`Unlocked by hand; ${id} is writable again.`);
    return id;
}

// ── Nightly copy bookkeeping (kept on the primary's row) ────────────────────

/** Called just before the backup run that will copy into the standby is dispatched. */
export async function markCopyStarted(into: DbId, file: string): Promise<void> {
    const primary = currentPrimary();
    if (into === primary) throw new Error(`Refusing to copy into ${into}: it is the primary.`);
    await writeTx(primary, async (c) => {
        await ensureRow(c, primary);
        await c.query(
            `UPDATE "_db_switch" SET copy_started_at = now(), copy_into = $1, copy_file = $2 WHERE only_row`,
            [into, file],
        );
    });
}

/** The backup run reports back after pg_restore into the standby. */
export async function markCopyFinished(into: DbId, ok: boolean): Promise<{ recorded: boolean; reason?: string }> {
    const primary = currentPrimary();
    if (into === primary) {
        console.error(`[dbSwitch] copy reported into ${into}, which is the PRIMARY.`);
        return { recorded: false, reason: `${into} is the primary` };
    }
    const row = await writeTx(primary, async (c) => {
        await ensureRow(c, primary);
        const r = await c.query<SwitchRow>(
            ok
                ? `UPDATE "_db_switch" SET copied_at = now() WHERE only_row AND copy_into = $1 RETURNING *`
                : `UPDATE "_db_switch" SET copy_failed_at = now() WHERE only_row AND copy_into = $1 RETURNING *`,
            [into],
        );
        return r.rows[0] ?? null;
    });
    // A "Lock and copy" waits on this report. Still read-only? (Unlocked by hand
    // meanwhile = nothing to finish.)
    if (row?.switch_lock_at && (await probe(primary)).readOnly === true) {
        await finishSwitchCopy(primary, into, ok);
    }
    return { recorded: true };
}
