import "server-only";
import { prisma } from "@/shared/lib/prisma/prismaClient";

// ── Run log for scheduled jobs (JobRun) ───────────────────────────────────────
// Every job in SCHEDULED_JOBS writes one line per run, so Administration →
// Scheduled can say when it last ran and whether it worked. Logging must never
// break the job: a failed write is only printed.

const KEEP_DAYS = 30;

/** A result in one short line: an `error` wins, else the result itself. */
function shortNote(v: unknown): string | null {
    if (v === undefined || v === null) return null;
    const s = typeof v === "string" ? v : JSON.stringify(v);
    return s.length > 300 ? `${s.slice(0, 297)}...` : s;
}

/** True when a job returned `{ error }` instead of throwing. */
function returnedError(v: unknown): boolean {
    return !!v && typeof v === "object" && "error" in v && !!(v as { error?: unknown }).error;
}

/** Write one JobRun line; now and then drop lines past KEEP_DAYS. */
export async function logJobRun(job: string, startedAt: Date, ok: boolean, result: unknown): Promise<void> {
    try {
        await prisma.jobRun.create({
            data: { job, startedAt, ms: Date.now() - startedAt.getTime(), ok, note: shortNote(result) },
        });
        if (Math.random() < 0.05) {
            await prisma.jobRun.deleteMany({ where: { startedAt: { lt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } } });
        }
    } catch (e) {
        console.error(`[jobRuns] could not log ${job}:`, e);
    }
}

/** Run a job and log it. Returns what the job returns; a throw is logged and re-thrown. */
export async function recordJobRun<T>(job: string, run: () => Promise<T>): Promise<T> {
    const startedAt = new Date();
    try {
        const out = await run();
        await logJobRun(job, startedAt, !returnedError(out), out);
        return out;
    } catch (e) {
        await logJobRun(job, startedAt, false, { error: (e as Error)?.message ?? String(e) });
        throw e;
    }
}

export type LastJobRun = { startedAt: Date; ms: number; ok: boolean; note: string | null };

/** Latest run of each job, plus its last failure when the latest one worked. */
export async function lastJobRuns(keys: string[]): Promise<Record<string, { last: LastJobRun; lastFail: LastJobRun | null; runs7d: number }>> {
    const since = new Date(Date.now() - 7 * 86_400_000);
    const [latest, fails, counts] = await Promise.all([
        prisma.jobRun.findMany({
            where: { job: { in: keys } },
            distinct: ["job"],
            orderBy: [{ job: "asc" }, { startedAt: "desc" }],
            select: { job: true, startedAt: true, ms: true, ok: true, note: true },
        }),
        prisma.jobRun.findMany({
            where: { job: { in: keys }, ok: false, startedAt: { gte: since } },
            distinct: ["job"],
            orderBy: [{ job: "asc" }, { startedAt: "desc" }],
            select: { job: true, startedAt: true, ms: true, ok: true, note: true },
        }),
        prisma.jobRun.groupBy({ by: ["job"], where: { job: { in: keys }, startedAt: { gte: since } }, _count: true }),
    ]);
    const out: Record<string, { last: LastJobRun; lastFail: LastJobRun | null; runs7d: number }> = {};
    for (const { job, ...last } of latest) {
        const f = fails.find((x) => x.job === job);
        out[job] = {
            last,
            lastFail: f && f.startedAt.getTime() !== last.startedAt.getTime() ? { startedAt: f.startedAt, ms: f.ms, ok: f.ok, note: f.note } : null,
            runs7d: counts.find((c) => c.job === job)?._count ?? 0,
        };
    }
    return out;
}

/** For a cron route whose result is its HTTP response: run it, log ok = 2xx and
 *  the body as the note. The response goes back untouched. */
export async function recordJobResponse(job: string, run: () => Promise<Response>): Promise<Response> {
    const startedAt = new Date();
    try {
        const res = await run();
        const body = await res.clone().text().catch(() => "");
        // The other Vercel project skips the nightly backup; its "skipped" must not hide the real run.
        if (/"skipped":\s*true/.test(body)) return res;
        await logJobRun(job, startedAt, res.ok, body || `HTTP ${res.status}`);
        return res;
    } catch (e) {
        await logJobRun(job, startedAt, false, { error: (e as Error)?.message ?? String(e) });
        throw e;
    }
}
