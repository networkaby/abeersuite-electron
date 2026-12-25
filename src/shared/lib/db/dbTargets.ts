/**
 * The Supabase databases DB1 / DB2 / DB3, as `.env` names them.
 *
 * Any one can be PRIMARY (everyone works on it): the setting NEXT_PUBLIC_DB_PRIMARY
 * (`dbPrimary.ts`). Every other configured one is a STANDBY, copied from the primary
 * every night and kept read-only.
 *
 *   DATABASE_URL_1 / DIRECT_URL_1   — DB1.
 *   DATABASE_URL_2 / DIRECT_URL_2   — DB2. Optional.
 *   DATABASE_URL_3 / DIRECT_URL_3   — DB3. Optional. Only one database set = no switch,
 *                                      no nightly copy, and nothing below costs a thing.
 *
 * A fourth is one more entry in DB_IDS plus the places that cannot loop: the literal
 * NEXT_PUBLIC_ names (supabaseClient.ts, next.config.ts), prisma.config.ts,
 * migrate-primary.mjs, make-shop-env.mjs and the two GitHub workflows' secrets.
 *
 * No fallback to the old DATABASE_URL / DIRECT_URL on the office (owner, 2026-11-17: "next
 * deploy directly read new env, old gone"). The DESKTOP APP is the one exception: it is
 * handed the primary's pooled URL as DATABASE_URL by `/api/counter/config`, exactly as
 * before (owner: "no changes in counter"), so there DB1 = DATABASE_URL and DB2 is absent.
 * See `usesOfficeHandedDb()` for why that is not the same test as "is a counter".
 *
 * Pure (no Prisma, no Next) so scripts can read it too.
 */

import { usesOfficeHandedDb } from "@/shared/lib/appModeCore";

export const DB_IDS = ["DB1", "DB2", "DB3"] as const;

export type DbId = (typeof DB_IDS)[number];

export interface DbTarget {
    id: DbId;
    /** Pooled URL (pgbouncer, 6543) — what Prisma and the counters use. */
    pooled: string;
    /** Direct / session URL (5432) — pg_dump, pg_restore, switch. Falls back to pooled. */
    direct: string;
}

const clean = (v: string | undefined) => v?.trim() || undefined;

/** The `.env` names for one database: DB1 → DATABASE_URL_1 / DIRECT_URL_1. */
export function dbEnvKeys(id: DbId): { pooled: string; direct: string } {
    const n = id.slice(2);
    return { pooled: `DATABASE_URL_${n}`, direct: `DIRECT_URL_${n}` };
}

function read(id: DbId): DbTarget | null {
    if (usesOfficeHandedDb()) {
        // Desktop app: the one URL the office handed over — always the primary's.
        // Replica or not: a till whose local database failed still needs it.
        const pooled = id === "DB1" ? clean(process.env.DATABASE_URL) : undefined;
        return pooled ? { id, pooled, direct: pooled } : null;
    }
    const keys = dbEnvKeys(id);
    const pooled = clean(process.env[keys.pooled]);
    if (!pooled) return null;
    const direct = clean(process.env[keys.direct]) ?? pooled;
    return { id, pooled, direct };
}

/** Every configured database, DB1 first. Empty only when no URL is set at all. */
export function dbTargets(): DbTarget[] {
    return DB_IDS.map(read).filter((t): t is DbTarget => t !== null);
}

export function dbTarget(id: DbId): DbTarget | null {
    return read(id);
}

/** Every configured database except the primary. Empty with one database: no switch, no copy. */
export function standbysOf(primary: DbId): DbTarget[] {
    return dbTargets().filter((t) => t.id !== primary);
}

/**
 * The primary as `.env` names it: NEXT_PUBLIC_DB_PRIMARY = DB2 / DB3 (and its URL set), else DB1.
 * The one rule — `currentPrimary()`, `scripts/migrate-primary.mjs` and `prisma.config.ts`
 * all agree with it.
 */
export function namedPrimary(): DbId {
    const named = process.env.NEXT_PUBLIC_DB_PRIMARY?.trim().toUpperCase();
    if (!isDbId(named)) return "DB1";
    const k = dbEnvKeys(named);
    return clean(process.env[k.pooled]) || clean(process.env[k.direct]) ? named : "DB1";
}

/**
 * Scripts and seeds: the PRIMARY's direct URL, `sslmode` stripped (they set ssl themselves).
 * Until 2026-11-23 they all read DIRECT_URL_1, so with DB2 primary they checked — or
 * wrote to — the wrong database. Prints which one, so a run always says where it went.
 */
export function scriptDbUrl(): string {
    const id = namedPrimary();
    const k = dbEnvKeys(id);
    const url = (clean(process.env[k.direct]) ?? clean(process.env[k.pooled]) ?? "").replace(/[?&]sslmode=[^&]*/g, "").replace(/[?&]$/, "");
    if (url) console.log(`[db] using ${id} (primary)`);
    return url;
}

export function isDbId(v: unknown): v is DbId {
    return (DB_IDS as readonly unknown[]).includes(v);
}
