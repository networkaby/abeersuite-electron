// One-time: purchase bills posted BEFORE the system-ledger change (2026-12-12)
// folded the bill's Shipping into Purchase A/c*, because posting only knew the
// names "Freight Charges" / "Carriage Inward" / "Inward Freight". The shipping
// therefore never reached Pricing Strategy → Costing.
//
// This moves exactly the shipping (shippingAmt − shippingTaxAmt) out of the
// bill's Purchase A/c* line into a new SHIPPING line on the Freight Charges*
// ledger (by name or tag) — the line the GL builder writes today. Nothing else
// changes: no item, tax, total, party or round-off figure; the entry stays
// level because one debit is split into two debits of the same sum. The bill is
// NOT re-saved through the form (a re-save re-derives amounts from the rounded
// inclusive price and can move the total by a rupee).
//
// The voucher's updatedAt is bumped so the counters' replica pulls the new
// lines (VoucherGlLine syncs as a child of UniversalVoucher).
//
// Plain `pg`, not the app's Prisma client (that one is wired for counter mode).
// The database is the one you name, never guessed:
//   DB_URL="postgresql://…" npx tsx src/scripts/move-purchase-shipping-to-freight.ts           # report only
//   DB_URL="postgresql://…" npx tsx src/scripts/move-purchase-shipping-to-freight.ts --apply   # write
// Safe to re-run: a bill that already has a line on the freight ledger is skipped.

import { Client } from "pg";
import { SYSTEM_LEDGER } from "@/shared/lib/accountancy/systemLedgers";

const APPLY = process.argv.includes("--apply");

type Line = { id: number; role: string | null; seq: number | null; type: string; amount: string; accountId: number; description: string | null };

const rs = (n: number) => `₹${n.toFixed(2)}`;

async function main(): Promise<void> {
    const raw = process.env.DB_URL;
    if (!raw) throw new Error("Set DB_URL to the database to work on.");
    const url = raw.replace(/[?&]sslmode=[^&]*/g, "");
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    const db = new Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
    await db.connect();
    try {
        const ledger = async (sys: string) => {
            const { rows } = await db.query<{ id: number; name: string; tag: string | null }>(
                `SELECT id, name, tag FROM "Account"
                  WHERE "personId" IS NULL AND "companyId" IS NULL AND "isActive" = true
                    AND (lower(tag) = lower($1) OR lower(name) = lower($1))
                  ORDER BY (lower(coalesce(tag,'')) = lower($1)) DESC, id`, [sys]);
            if (!rows[0]) throw new Error(`No ledger named or tagged "${sys}".`);
            return rows[0];
        };
        const freight = await ledger(SYSTEM_LEDGER.FREIGHT_INWARD);
        const purchase = await ledger(SYSTEM_LEDGER.PURCHASE);

        const { rows: bills } = await db.query<{ id: number; voucherNo: string | null; date: Date; shippingAmt: string; shippingTaxAmt: string }>(
            `SELECT u.id, u."voucherNo", u.date, d."shippingAmt", d."shippingTaxAmt"
               FROM "VoucherDetail" d JOIN "UniversalVoucher" u ON u.id = d."universalVoucherId"
              WHERE u.type = 'PURCHASE' AND u.status = 'POSTED' AND d."shippingAmt" > 0
                AND NOT EXISTS (SELECT 1 FROM "VoucherGlLine" g WHERE g."universalVoucherId" = u.id AND g."accountId" = $1)
              ORDER BY u.date, u.id`, [freight.id]);

        console.log(`${APPLY ? "APPLY" : "REPORT ONLY"} — bill shipping from "${purchase.name}" (#${purchase.id}) to "${freight.name}" (#${freight.id})\n`);
        const plan: { voucherId: number; bodyId: number; newBody: number; net: number; seq: number }[] = [];
        let total = 0;
        for (const b of bills) {
            const net = Math.round((Number(b.shippingAmt) - Number(b.shippingTaxAmt)) * 100) / 100;
            const { rows: lines } = await db.query<Line>(
                `SELECT id, role, seq, type, amount, "accountId", description FROM "VoucherGlLine" WHERE "universalVoucherId" = $1 ORDER BY seq NULLS LAST, id`, [b.id]);
            const label = `${b.voucherNo ?? `UV-${b.id}`}  ${b.date.toLocaleDateString("en-CA")}`;   // a DATE column comes back as local midnight — toISOString would show the day before in IST
            const bodies = lines.filter((l) => l.role === "BODY" && l.accountId === purchase.id && l.type === "DEBIT");
            if (bodies.length !== 1 || Number(bodies[0].amount) < net) {
                console.log(`  SKIP  ${label} — expected one Purchase A/c* debit of at least ${rs(net)}, found ${bodies.length}; look at it by hand\n`);
                continue;
            }
            const body = bodies[0];
            const newBody = Math.round((Number(body.amount) - net) * 100) / 100;
            const seq = Math.max(0, ...lines.map((l) => l.seq ?? 0)) + 1;
            const dr = lines.filter((l) => l.type === "DEBIT").reduce((s, l) => s + Number(l.amount), 0);
            const cr = lines.filter((l) => l.type === "CREDIT").reduce((s, l) => s + Number(l.amount), 0);
            console.log(`  ${label}   shipping ${rs(net)}${Number(b.shippingTaxAmt) > 0 ? ` (+ GST ${rs(Number(b.shippingTaxAmt))} already on tax lines)` : ""}`);
            console.log(`    BEFORE`);
            for (const l of lines) console.log(`      ${(l.role ?? "-").padEnd(9)} ${l.type.padEnd(6)} ${Number(l.amount).toFixed(2).padStart(10)}  ${l.description ?? ""}`);
            console.log(`      Dr ${dr.toFixed(2)} = Cr ${cr.toFixed(2)}`);
            console.log(`    AFTER`);
            for (const l of lines) {
                const amt = l.id === body.id ? newBody : Number(l.amount);
                console.log(`      ${(l.role ?? "-").padEnd(9)} ${l.type.padEnd(6)} ${amt.toFixed(2).padStart(10)}  ${l.description ?? ""}${l.id === body.id ? `   (was ${Number(l.amount).toFixed(2)})` : ""}`);
            }
            console.log(`      SHIPPING  DEBIT  ${net.toFixed(2).padStart(10)}  ${freight.name}   (new)`);
            console.log(`      Dr ${(dr - Number(body.amount) + newBody + net).toFixed(2)} = Cr ${cr.toFixed(2)}\n`);
            plan.push({ voucherId: b.id, bodyId: body.id, newBody, net, seq });
            total += net;
        }
        console.log(`${plan.length} bill(s), ${rs(total)} moves to "${freight.name}" and will wait on Costing.`);
        if (!APPLY) { console.log(`Nothing written. Re-run with --apply to write.`); return; }

        await db.query("BEGIN");
        for (const p of plan) {
            await db.query(`UPDATE "VoucherGlLine" SET amount = $1 WHERE id = $2`, [p.newBody, p.bodyId]);
            await db.query(
                `INSERT INTO "VoucherGlLine" ("universalVoucherId", "accountId", type, amount, description, role, seq)
                 VALUES ($1, $2, 'DEBIT', $3, $4, 'SHIPPING', $5)`,
                [p.voucherId, freight.id, p.net, freight.name, p.seq]);
            await db.query(`UPDATE "UniversalVoucher" SET "updatedAt" = now() WHERE id = $1`, [p.voucherId]);
        }
        await db.query("COMMIT");
        console.log(`Written: ${plan.length} bill(s).`);
    } catch (e) {
        await db.query("ROLLBACK").catch(() => {});
        throw e;
    } finally {
        await db.end();
    }
}

main().catch((e) => { console.error(e); process.exit(1); });
