// One-time: give the system ledgers their `*` names (shared/lib/accountancy/systemLedgers.ts).
//
// Posting finds a system ledger by NAME or TAG and has no fallback since the
// Account.tag change, so the ledgers called "Purchase A/c", "Round Off" … must
// become "Purchase A/c*", "Round Off*" … — or carry that tag — before the new
// build posts anything. This renames each one found under its old exact name.
//
// RUN ORDER (live): only AFTER every counter runs the build that knows the `*`
// names. An older counter still looks for "Purchase A/c" and would find nothing.
//
// Safe to re-run: a purpose already held (by name or tag) is skipped. A purpose
// with no ledger at all is only reported — create one or tag one by hand.
//
// Plain `pg`, not the app's Prisma client (that one is wired for counter mode).
// The database is the one you name, never guessed:
//   DB_URL="postgresql://…" npx tsx src/scripts/rename-system-ledgers.ts           # report only
//   DB_URL="postgresql://…" npx tsx src/scripts/rename-system-ledgers.ts --apply   # rename

import { Client } from "pg";
import { SYSTEM_LEDGER, type SystemLedgerKey } from "@/shared/lib/accountancy/systemLedgers";

const APPLY = process.argv.includes("--apply");

async function main(): Promise<void> {
    const raw = process.env.DB_URL;
    if (!raw) throw new Error("Set DB_URL to the database to work on.");
    const url = raw.replace(/[?&]sslmode=[^&]*/g, "");
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    const db = new Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
    await db.connect();
    try {
        const { rows } = await db.query<{ id: number; name: string; tag: string | null }>(
            `SELECT id, name, tag FROM "Account"
              WHERE "personId" IS NULL AND "companyId" IS NULL AND "isActive" = true
              ORDER BY id`,
        );
        const lower = (s: string | null) => (s ?? "").trim().toLowerCase();
        const plan: { id: number; from: string; to: string }[] = [];
        console.log(`${APPLY ? "APPLY" : "REPORT ONLY"} — system ledgers\n`);
        for (const key of Object.keys(SYSTEM_LEDGER) as SystemLedgerKey[]) {
            const sys = SYSTEM_LEDGER[key];
            const old = sys.replace(/\*$/, "");
            const holder = rows.find((r) => lower(r.tag) === lower(sys)) ?? rows.find((r) => lower(r.name) === lower(sys));
            if (holder) { console.log(`  ok       ${sys.padEnd(20)} held by #${holder.id} "${holder.name}"${holder.tag ? ` (tag)` : ""}`); continue; }
            const same = rows.filter((r) => lower(r.name) === lower(old));
            if (same.length === 0) { console.log(`  MISSING  ${sys.padEnd(20)} no ledger — create "${sys}" or tag one`); continue; }
            if (same.length > 1) console.log(`  note     ${old}: ${same.length} ledgers share this name — renaming the oldest #${same[0].id}`);
            plan.push({ id: same[0].id, from: same[0].name, to: sys });
            console.log(`  rename   #${same[0].id} "${same[0].name}" → "${sys}"`);
        }
        if (!APPLY) { console.log(`\n${plan.length} to rename. Re-run with --apply to write.`); return; }
        await db.query("BEGIN");
        for (const p of plan) await db.query(`UPDATE "Account" SET name = $1 WHERE id = $2`, [p.to, p.id]);
        await db.query("COMMIT");
        console.log(`\nRenamed ${plan.length}.`);
    } catch (e) {
        await db.query("ROLLBACK").catch(() => {});
        throw e;
    } finally {
        await db.end();
    }
}

main().catch((e) => { console.error(e); process.exit(1); });
