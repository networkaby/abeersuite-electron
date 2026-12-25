/**
 * The settings Vercel (and GitHub) need for DB1 / DB2 / DB3, as a red / amber / green list for
 * Settings → Backup & Restore (owner, 2026-11-17: "list the env we need … with red green
 * light so i know its set or need to set"). Names and set / not set only — never a value.
 *
 * Grouped DB1 / DB2 / DB3 / Vercel cron / GitHub / Dropbox (owner, same day). GitHub secrets
 * cannot be read without a Secrets-read token, so a recent nightly copy stands as proof
 * instead (owner: "nightly backup running so we can say git and drop box is ok"):
 *   copy started  → Vercel cron reached the app and the app reached GitHub;
 *   copy reported → GitHub ran, the Dropbox upload passed (the copy step runs only after
 *                   it), and APP_BASE_URL + CRON_SECRET reached the app.
 */
import "server-only";
import { listActionSecretNames } from "@/shared/lib/backup/githubDispatch";
import { DB_IDS, isDbId, type DbId } from "./dbTargets";
import type { DbSwitchStatus } from "./dbSwitch.server";

export type EnvLight = "green" | "amber" | "red" | "grey";
export type EnvGroup = DbId | "Vercel cron" | "GitHub" | "Dropbox";

export interface EnvRow {
    group: EnvGroup;
    key: string;
    what: string;
    neededFor: string;
    where: "Vercel" | "GitHub";
    /** null = could not check from here. */
    set: boolean | null;
    /** What the Status column says. */
    note: string;
    light: EnvLight;
}

/** A nightly run older than this proves nothing about tonight. */
const PROOF_MS = 26 * 3600_000;

const has = (k: string) => !!process.env[k]?.trim();

type Need = "required" | "recommended" | "optional";

function light(set: boolean | null, need: Need): EnvLight {
    if (set === null) return "grey";
    if (set) return "green";
    if (need === "required") return "red";
    return need === "optional" ? "grey" : "amber";
}

const fmt = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

export async function envChecklist({ primary, standbys }: Pick<DbSwitchStatus, "primary" | "standbys">): Promise<EnvRow[]> {
    const hasStandby = standbys.length > 0;
    // A database half set up is a mistake (red); one not set up at all is a choice.
    const needOf = (id: DbId): Need => {
        const n = id.slice(2);
        const begun = [`DATABASE_URL_${n}`, `DIRECT_URL_${n}`, `NEXT_PUBLIC_SUPABASE_URL_${n}`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_${n}`].some(has);
        return id === "DB1" || begun ? "required" : id === "DB2" ? "recommended" : "optional";
    };
    const rows: EnvRow[] = [];
    const add = (group: EnvGroup, key: string, what: string, neededFor: string, need: Need, set: boolean | null, where: EnvRow["where"] = "Vercel", note?: string) =>
        rows.push({
            group, key, what, neededFor, where, set,
            note: note ?? (set === null ? "Cannot check here" : set ? "Set" : "Not set"),
            light: light(set, need),
        });

    const named = process.env.NEXT_PUBLIC_DB_PRIMARY?.trim().toUpperCase();
    rows.push({
        group: "DB1",
        key: "NEXT_PUBLIC_DB_PRIMARY",
        what: "Which database is primary: DB1, DB2 or DB3 (office AND shop, same value)",
        neededFor: "Every save — change it + redeploy to switch",
        where: "Vercel",
        set: !!named,
        note: isDbId(named) ? `Set — ${named}` : named ? `"${named}" is not DB1 / DB2 / DB3 — using DB1` : "Not set — using DB1",
        light: isDbId(named) ? "green" : named ? "red" : hasStandby ? "amber" : "green",
    });

    for (const g of DB_IDS) {
        const n = g.slice(2);
        const need = needOf(g);
        const why = g === "DB1" ? "Required" : "Switch + nightly copy";
        const rt = g === "DB1" ? "Required — live updates" : `Live updates when ${g} is primary`;
        add(g, `DATABASE_URL_${n}`, `${g} pooled connection (6543)`, why, need, has(`DATABASE_URL_${n}`));
        add(g, `DIRECT_URL_${n}`, `${g} direct connection (5432)`, g === "DB1" ? "Required — backups, migrations" : why, need, has(`DIRECT_URL_${n}`));
        add(g, `NEXT_PUBLIC_SUPABASE_URL_${n}`, `${g} realtime project URL`, rt, need, has(`NEXT_PUBLIC_SUPABASE_URL_${n}`));
        add(g, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_${n}`, `${g} realtime publishable key`, rt, need, has(`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_${n}`));
    }

    // ── Proof from the nightly run ──
    const now = Date.now();
    const recent = (iso: string | null | undefined) => (iso && now - new Date(iso).getTime() < PROOF_MS ? new Date(iso) : null);
    const latest = (ds: (Date | null)[]) => ds.reduce<Date | null>((a, b) => (b && (!a || b > a) ? b : a), null);
    const started = latest(standbys.map((s) => recent(s.copy.startedAt)));
    // A copy report only counts for the run that was started last.
    const ranInto = new Map(standbys.map((s) => {
        const [start, done] = [recent(s.copy.startedAt), recent(s.copy.copiedAt)];
        return [s.id, done && (!start || done >= start) ? done : null] as const;
    }));
    const ran = latest([...ranInto.values()]);
    const ranNote = ran ? `Working — nightly copy ${fmt(ran)}` : undefined;

    const cronSet = has("CRON_SECRET");
    add("Vercel cron", "CRON_SECRET", "Key for the backup / copy-done calls", "Recommended — else those calls need the Incoming API cron key", "recommended", cronSet);
    rows.push({
        group: "Vercel cron",
        key: "Nightly cron (vercel.json)",
        what: "Starts the backup every night",
        neededFor: "Every nightly backup + copy",
        where: "Vercel",
        set: started ? true : hasStandby ? false : null,
        note: started ? `Ran ${fmt(started)}` : hasStandby ? "No run in the last 26 hours" : "Cannot check here",
        light: started ? "green" : hasStandby ? "red" : "grey",
    });

    // GitHub Actions secrets the workflows read. Names if the token may list them, else
    // the nightly copy vouches for the ones it used.
    const secrets = await listActionSecretNames();
    const gh = (group: EnvGroup, key: string, what: string, neededFor: string, need: Need, provenByRun: boolean) => {
        if (secrets) return add(group, key, what, neededFor, need, secrets.has(key), "GitHub");
        if (provenByRun && ran) return add(group, key, what, neededFor, need, true, "GitHub", ranNote);
        add(group, key, what, neededFor, need, null, "GitHub");
    };
    gh("GitHub", "APP_BASE_URL", "Office address, e.g. https://office…", "Hourly gate + copy-done report", "required", true);
    gh("GitHub", "CRON_SECRET", "Same value as on Vercel", "Hourly gate + copy-done report", "recommended", true);
    // Database addresses live only here; the app sends labels (owner, 2026-11-17).
    // A good copy vouches for the primary's address and for the standby it went into.
    for (const id of DB_IDS) {
        gh("GitHub", `DIRECT_DATABASE_URL_${id.slice(2)}`, `${id} direct connection (5432)`, `Every backup, copy and restore of ${id}`, needOf(id), id === primary || !!ranInto.get(id));
    }
    gh("Dropbox", "DROPBOX_APP_KEY", "Dropbox app key", "Every backup", "required", true);
    gh("Dropbox", "DROPBOX_APP_SECRET", "Dropbox app secret", "Every backup", "required", true);
    gh("Dropbox", "DROPBOX_REFRESH_TOKEN", "Dropbox refresh token", "Every backup", "required", true);

    return rows;
}
