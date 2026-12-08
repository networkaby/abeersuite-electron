import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { CUSTOMER_SALE_VOUCHER_TYPES } from "@/shared/lib/constants/accounting";
import type { AudienceRules } from "./audience";
import { personsOfAccounts, personsOfPhones, personsOfTickets } from "./audienceSources";

// The audience "Mentioned" filter (owner, 2026-12-08: "customer mentioned
// printer, or we had conversation about printer, or note contain printer —
// fuzzy spelling"). Looks for any of the words in every text we hold about a
// customer: WhatsApp / app chat, call notes, tickets + timeline notes + help /
// deal fields, devices, staff comments (quality log), products bought.
//
// Fuzzy = a word matches when the text contains it, OR a word in the text is a
// letter or two away (fuzzystrmatch `levenshtein`), OR the trigram word
// similarity is high (pg_trgm `word_similarity`). Both extensions come with the
// 20261208150000 migration; where they are missing (a counter's own database)
// the filter falls back to plain "contains". Tuned on real samples:
// NORMAL catches priter / printr / prnter / printar / Printers, and also
// pointer / painter (one letter away) — the name preview is there to check.

type Mentioned = NonNullable<AudienceRules["mentioned"]>;

/** Per strictness: trigram cut, letters allowed off for a 5–7 and an 8+ letter word. */
const TUNING = {
    STRICT: { trigram: 0.85, edits5: 0, edits8: 0 },
    NORMAL: { trigram: 0.7, edits5: 1, edits8: 2 },
    LOOSE: { trigram: 0.5, edits5: 2, edits8: 3 },
} as const;

let fuzzyReady: Promise<boolean> | null = null;
/** Whether both extensions are installed — asked once per server process. */
function hasFuzzy(): Promise<boolean> {
    fuzzyReady ??= prisma
        .$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM pg_extension WHERE extname IN ('pg_trgm', 'fuzzystrmatch')`)
        .then((r) => r[0]?.n === 2)
        .catch(() => false);
    return fuzzyReady;
}

/**
 * The SQL test "this text mentions one of the words". Parameters: $1 words
 * (text[]), $2 trigram cut, $3 edits for 5–7 letters, $4 edits for 8+.
 */
function cond(text: string, fuzzy: boolean): string {
    const x = `lower(coalesce(${text}, ''))`;
    if (!fuzzy) return `EXISTS (SELECT 1 FROM unnest($1::text[]) t WHERE ${x} LIKE '%' || t || '%')`;
    return `EXISTS (SELECT 1 FROM unnest($1::text[]) t WHERE ${x} LIKE '%' || t || '%'
        OR word_similarity(t, ${x}) >= $2
        OR EXISTS (SELECT 1 FROM regexp_split_to_table(${x}, '[^a-z0-9]+') w
            WHERE length(w) >= 4 AND levenshtein(w, t) <= CASE WHEN length(t) >= 8 THEN $4 WHEN length(t) >= 5 THEN $3 ELSE 0 END))`;
}

export async function mentionedFilter(rule: Mentioned): Promise<Prisma.PersonWhereInput> {
    const fuzzy = await hasFuzzy();
    const t = TUNING[rule.strictness];
    const since = rule.days ? new Date(Date.now() - rule.days * 86_400_000) : null;
    const want = (p: Mentioned["places"][number]) => rule.places.length === 0 || rule.places.includes(p);
    // $1–$4 as cond() expects; $5 = since (null = ever); $6 = sale voucher types.
    const params: unknown[] = [rule.words, t.trigram, t.edits5, t.edits8, since, [...CUSTOMER_SALE_VOUCHER_TYPES]];
    const time = (col: string) => `($5::timestamp IS NULL OR ${col} >= $5::timestamp)`;
    // Every query names every parameter's type once, used or not — Postgres
    // refuses a parameter whose type it cannot tell.
    const typed = `AND ($2::float8 IS NULL OR TRUE) AND ($3::int IS NULL OR TRUE) AND ($4::int IS NULL OR TRUE) AND ($5::timestamp IS NULL OR TRUE) AND ($6::text[] IS NULL OR TRUE)`;
    const q = <T>(sql: string) => prisma.$queryRawUnsafe<T[]>(`${sql} ${typed}`, ...params);

    const [chats, calls, tickets, logs, devices, notes, bought] = await Promise.all([
        want("CHAT")
            ? q<{ phone: string }>(`SELECT DISTINCT phone FROM "Message" WHERE spam = false AND phone IS NOT NULL AND ${time(`"occurredAt"`)} AND ${cond("body", fuzzy)}`)
            : [],
        want("CALLS")
            ? q<{ phone: string }>(`SELECT DISTINCT phone FROM "Call" WHERE spam = false AND phone IS NOT NULL AND note IS NOT NULL AND ${time(`"occurredAt"`)} AND ${cond("note", fuzzy)}`)
            : [],
        want("TICKETS")
            ? // Alias "tk", not "t": cond()'s word list is already called t.
              q<{ id: number }>(`SELECT tk.id FROM "Ticket" tk
                LEFT JOIN "TicketHelp" h ON h."ticketId" = tk.id
                LEFT JOIN "TicketDeal" d ON d."ticketId" = tk.id
                WHERE ${time(`tk."createdAt"`)} AND ${cond(
                    `concat_ws(' ', tk.title, tk.notes, tk.category, h.subject, h."inquiryType", d.source, d."lostReason")`,
                    fuzzy,
                )}`)
            : [],
        want("TICKETS")
            ? q<{ ticketId: number; personId: number | null }>(`SELECT DISTINCT "ticketId", "personId" FROM "TicketLog" WHERE note IS NOT NULL AND ${time(`"createdAt"`)} AND ${cond("note", fuzzy)}`)
            : [],
        want("DEVICES")
            ? // Devices and staff comments carry no date: "in the last N days" does not narrow them.
              q<{ accountId: number }>(`SELECT DISTINCT "accountId" FROM "Device" WHERE "accountId" IS NOT NULL AND ${cond(`concat_ws(' ', type, brand, model, problem)`, fuzzy)}`)
            : [],
        want("NOTES")
            ? q<{ id: number }>(`SELECT p.id FROM "Person" p WHERE jsonb_typeof(p."qualityLog") = 'array' AND jsonb_array_length(p."qualityLog") > 0 AND ${cond(
                  `(SELECT string_agg(e->>'text', ' ') FROM jsonb_array_elements(p."qualityLog") e)`,
                  fuzzy,
              )}`)
            : [],
        want("BOUGHT")
            ? q<{ partyId: number }>(`SELECT DISTINCT vd."partyId" FROM "VoucherInventoryLine" l
                JOIN "InvProduct" pr ON pr.id = l."productId"
                JOIN "UniversalVoucher" u ON u.id = l."universalVoucherId"
                JOIN "VoucherDetail" vd ON vd."universalVoucherId" = u.id
                WHERE vd."partyType" = 'customer' AND vd."partyId" IS NOT NULL AND u.status = 'POSTED'
                  AND u.type = ANY($6::text[]) AND ${time("u.date")} AND ${cond(`concat_ws(' ', pr.name, l.description)`, fuzzy)}`)
            : [],
    ]);

    const ticketIds = [...new Set([...tickets.map((r) => r.id), ...logs.map((r) => r.ticketId)])];
    const ids = await Promise.all([
        personsOfPhones([...chats, ...calls].map((r) => r.phone)),
        ticketIds.length ? personsOfTickets({ id: { in: ticketIds } }) : [],
        personsOfAccounts(devices.map((r) => r.accountId)),
    ]);
    return {
        id: {
            in: [
                ...new Set([
                    ...ids.flat(),
                    ...logs.flatMap((r) => (r.personId != null ? [r.personId] : [])),
                    ...notes.map((r) => r.id),
                    ...bought.map((r) => r.partyId),
                ]),
            ],
        },
    };
}
