/**
 * Switching DB1 / DB2 — the LOCK step, plus the nightly copy's bookkeeping.
 *
 * A switch is two steps (owner, 2026-11-18: "simplify", rare switches, easy to trust):
 *   1. "Lock for switch" here: the primary goes READ-ONLY first, then every table is
 *      compared with the standby (row checksums). The lock STAYS either way (owner,
 *      2026-12-16): on a match the switch may go ahead; on a difference the owner presses
 *      "Copy into standby now" - the copy is taken from the frozen primary, so it can
 *      only come out equal - and then "Check match" again.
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
    /** Why "Lock for switch" would refuse right now, or null when it may be tried. */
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

    const [infos, row] = await Promise.all([
        Promise.all(ids.map(async (id): Promise<DbInfo> => ({
            id,
            role: id === primary ? "primary" : "staging",
            projectRef: projectRefFromDbUrl(dbTarget(id)?.direct),
            ...(dual ? await probe(id) : { reachable: true, readOnly: null }),
        }))),
        dual ? readSwitchRow(primary).catch(() => null) : Promise.resolve(null),
    ]);
    const locked = infos.find((d) => d.id === primary)?.readOnly === true;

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
        lockBlocked: !dual ? "Only one database is set up (no DATABASE_URL_2)." : null,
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

export interface MatchResult {
    match: boolean;
    /** Up to five differing tables, readable ("Voucher (812 vs 811 rows)"). */
    diffs: string[];
    more: number;
}

/** Compare the primary with the standby, every table, by row checksum. */
export async function checkMatch(): Promise<MatchResult> {
    if (!isDualDb()) throw new SwitchRefused("Only one database is set up.");
    const from = currentPrimary();
    const to = otherDb(from);
    let diffs: string[];
    try {
        diffs = await differences(from, to);
    } catch (e) {
        throw new SwitchRefused(`Could not compare the two databases: ${(e as Error).message}`);
    }
    return { match: diffs.length === 0, diffs: diffs.slice(0, 5), more: Math.max(0, diffs.length - 5) };
}

/**
 * Step 1 of a switch: the primary goes read-only (setReadOnly also ends every open
 * session, so nothing half-written survives), then the compare. The lock stays whatever
 * the compare says; "Unlock" undoes it.
 */
export async function lockForSwitch(): Promise<MatchResult> {
    if (!isDualDb()) throw new SwitchRefused("Only one database is set up.");
    const from = currentPrimary();
    const to = otherDb(from);
    for (const id of [from, to]) {
        const ok = await withDb(id, (c) => c.query("SELECT 1")).then(() => true, () => false);
        if (!ok) throw new SwitchRefused(`${id} (${id === from ? "primary" : "standby"}) is not answering.`);
    }
    await setReadOnly(from, true);
    console.info(`[dbSwitch] ${from} locked for a switch to ${to}`);
    return checkMatch();
}

/** Undo the lock: the primary is writable again. */
export async function unlockPrimary(): Promise<DbId> {
    const id = currentPrimary();
    await setReadOnly(id, false);
    console.info(`[dbSwitch] ${id} unlocked`);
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
    await writeTx(primary, async (c) => {
        await ensureRow(c, primary);
        await c.query(
            ok
                ? `UPDATE "_db_switch" SET copied_at = now() WHERE only_row AND copy_into = $1`
                : `UPDATE "_db_switch" SET copy_failed_at = now() WHERE only_row AND copy_into = $1`,
            [into],
        );
    });
    return { recorded: true };
}
