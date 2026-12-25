#!/usr/bin/env node
/**
 * `prisma migrate deploy` on the PRIMARY — run by `vercel-build`.
 *
 * The primary is the Vercel setting NEXT_PUBLIC_DB_PRIMARY (DB1 | DB2 | DB3, unset = DB1);
 * see src/shared/lib/db/dbPrimary.ts.
 *   DBn = DIRECT_URL_n / DATABASE_URL_n.
 * Any other value stops the build: this step makes the named database WRITABLE, so
 * guessing "DB1" for a typo could leave two databases taking saves at once.
 *
 * Step 2 of a switch is "change the setting, redeploy", so this is also where the new
 * primary is OPENED: the standby is kept read-only, and the database named here is made
 * writable before migrating. The old primary was locked read-only by step 1 ("Lock for
 * switch") and stays so — it is the standby now.
 *
 * Plain .mjs on purpose: it runs before the build, with only node_modules to lean on.
 */
import { spawnSync } from "node:child_process";
import pg from "pg";

try {
    const dotenv = await import("dotenv");
    dotenv.config({ path: ".env.local" });
    dotenv.config({ path: ".env" });
} catch {
    /* Vercel: the environment is already set */
}

const clean = (v) => (v && v.trim()) || undefined;
const id = clean(process.env.NEXT_PUBLIC_DB_PRIMARY)?.toUpperCase() ?? "DB1";
if (!["DB1", "DB2", "DB3"].includes(id)) {
    console.error(`[migrate-primary] NEXT_PUBLIC_DB_PRIMARY is "${id}" - it must be DB1, DB2 or DB3. Nothing changed.`);
    process.exit(1);
}
const n = id.slice(2);
const direct = clean(process.env[`DIRECT_URL_${n}`]) ?? clean(process.env[`DATABASE_URL_${n}`]);
// The app itself needs the pooled URL; without it the site would quietly run on DB1.
if (!direct || !clean(process.env[`DATABASE_URL_${n}`])) {
    console.error(`[migrate-primary] NEXT_PUBLIC_DB_PRIMARY is ${id} but DATABASE_URL_${n} is not set. Nothing changed.`);
    process.exit(1);
}

// Open the primary (a no-op when it is already writable).
{
    const url = direct.replace(/[?&](sslmode|pgbouncer)=[^&]*/g, "").replace(/[?&]$/, "");
    const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
    const client = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false }, connectionTimeoutMillis: 10_000 });
    await client.connect();
    try {
        // The database's saved setting (what a lock / the standby sets), not the session's.
        const ro = await client.query(
            "SELECT EXISTS (SELECT 1 FROM pg_db_role_setting s JOIN pg_database d ON d.oid = s.setdatabase WHERE d.datname = current_database() AND s.setrole = 0 AND 'default_transaction_read_only=on' = ANY (s.setconfig)) AS ro",
        );
        if (ro.rows[0]?.ro === true) {
            await client.query("BEGIN READ WRITE");
            await client.query(
                "DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET default_transaction_read_only = off', current_database()); END $$",
            );
            await client.query("COMMIT");
            console.log(`[migrate-primary] ${id} was read-only (locked or standby) — made writable as the primary.`);
        }
    } finally {
        await client.end().catch(() => {});
    }
}

const migrate = () =>
    spawnSync("npx", ["prisma", "migrate", "deploy"], {
        stdio: ["inherit", "pipe", "pipe"],
        shell: true,
        env: { ...process.env, PRISMA_MIGRATE_URL: direct },
    });

/**
 * "Writable" reaches only NEW server sessions, and Supabase's pooler hands out old ones
 * still read-only: on the 2026-12-16 switch the office and shop builds ran together, one
 * opened DB1, and the other's migrate failed with "cannot execute INSERT in a read-only
 * transaction". On exactly that error: end this role's other sessions (the pooler and the
 * app reconnect with the new setting) and migrate once more. A normal deploy never
 * touches anyone's session.
 */
async function endStaleSessions() {
    const url = direct.replace(/[?&](sslmode|pgbouncer)=[^&]*/g, "").replace(/[?&]$/, "");
    const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
    const c = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false }, connectionTimeoutMillis: 10_000 });
    await c.connect();
    try {
        const r = await c.query(
            "SELECT count(pg_terminate_backend(pid))::int AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND usename = current_user AND backend_type = 'client backend'",
        );
        console.log(`[migrate-primary] ended ${r.rows[0]?.n ?? 0} read-only pooled session(s) on ${id}; migrating again`);
    } finally {
        await c.end().catch(() => {});
    }
}

console.log(`[migrate-primary] migrating ${id} (primary)`);
// Prisma's error may land on either stream: keep both, show both.
const output = (r) => {
    process.stdout.write(r.stdout?.toString() ?? "");
    process.stderr.write(r.stderr?.toString() ?? "");
    return `${r.stdout ?? ""}${r.stderr ?? ""}`;
};
let run = migrate();
let err = output(run);
if (run.status !== 0 && /read-only transaction/i.test(err)) {
    await endStaleSessions();
    await new Promise((r) => setTimeout(r, 2000));
    run = migrate();
    err = output(run);
}
process.exit(run.status ?? 1);
