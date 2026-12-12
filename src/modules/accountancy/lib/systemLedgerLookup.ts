// Find one system ledger by name OR tag (shared/lib/accountancy/systemLedgers.ts).
// For the few writers outside the trading-voucher GL builder (shift close /
// takeover / close correction). The builder has its own batched loader.
// No fallback: null means "nobody holds this system name".

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { SYSTEM_LEDGER, SYSTEM_LEDGER_NAMES, canonicalSystemLedgerName, type SystemLedgerKey } from "@/shared/lib/accountancy/systemLedgers";

type Db = Prisma.TransactionClient | PrismaClient;

export async function findSystemLedgerId(db: Db, key: SystemLedgerKey): Promise<number | null> {
    const name = SYSTEM_LEDGER[key];
    const rows = await db.account.findMany({
        where: {
            personId: null, companyId: null, isActive: true,
            OR: [
                { tag:  { equals: name, mode: "insensitive" } },
                { name: { equals: name, mode: "insensitive" } },
            ],
        },
        select: { id: true, tag: true },
        orderBy: { id: "asc" },
    });
    // A tag beats a name — same rule as the GL builder.
    const byTag = rows.find((r) => r.tag?.toLowerCase() === name.toLowerCase());
    return (byTag ?? rows[0])?.id ?? null;
}

/**
 * Check a Tag typed on the ledger screen. Blank clears it. Only a system name
 * is accepted (stored in its canonical spelling), and only one ledger may hold
 * it. Returns the value to store, or the message to show.
 */
export async function checkLedgerTag(
    db: Db,
    raw: string | null | undefined,
    selfId: number | null,
): Promise<{ tag: string | null } | { error: string }> {
    const typed = raw?.trim() ?? "";
    if (!typed) return { tag: null };
    const tag = canonicalSystemLedgerName(typed);
    if (!tag) {
        return { error: `"${typed}" is not a system ledger name. Use one of: ${SYSTEM_LEDGER_NAMES.join(", ")}.` };
    }
    const holder = await db.account.findFirst({
        where: { tag: { equals: tag, mode: "insensitive" }, ...(selfId != null ? { id: { not: selfId } } : {}) },
        select: { name: true },
    });
    if (holder) return { error: `Tag "${tag}" is already on ledger "${holder.name}". Remove it there first.` };
    return { tag };
}
