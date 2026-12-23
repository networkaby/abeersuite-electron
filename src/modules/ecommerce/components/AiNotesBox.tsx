"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { cloudinaryThumb } from "@/shared/lib/cloudinaryImage";
import { formatDate, formatDateTime } from "@/shared/lib/format/formatDate";
import { extractApiError } from "@/shared/lib/api";
import { SHOP_STATUS_LABEL } from "@/modules/ecommerce/lib/shopStageMoves";
import { problemText, type ClosedProblem, type PrepProblem, type PrepRun, type StaffNote, type NextAct, type NextStep } from "@/modules/ecommerce/lib/productAdmin";

/** One place for every AI note on a product: the runs, the one open-problem list, the manual note and the history. */
export type AiNotesBoxProps = {
    /** The runs and the one problem list. */
    prep?: {
        productId: number; runs: PrepRun[]; problems: PrepProblem[]; staffNote?: StaffNote | null; closed?: ClosedProblem[]; onChanged: () => void;
        /** The last line (owner, 2026-11-22): where to go from here; `onAct` makes the move when staff press it. */
        next?: NextStep | null; onAct?: (act: NextAct) => void; acting?: boolean;
        /** Puts a photo an AI run removed back into the gallery. */
        onPutBack?: (url: string) => void; gallery?: string[];
        /** Swaps an AI-edited photo back to its original in the gallery (owner, 2026-11-29). */
        onRestore?: (edited: string, original: string) => void;
    } | null;
};

/** Stage names as staff see them (UNPUBLISHED is New) — one table, shopStageMoves.ts. */
const STAGE: Record<string, string> = SHOP_STATUS_LABEL;

/** One short history line (owner, 2026-11-20: "simple"): when (date + time, owner 2026-11-30), which part, stage, found / fixed. */
function runLine(r: PrepRun) {
    const counts = [r.found ? `found ${r.found}` : "", r.fixed ? `fixed ${r.fixed}` : ""].filter(Boolean).join(", ");
    if (r.skill === "staff") return `staff ${r.part} · ${formatDateTime(r.at)} · ${STAGE[r.from] ?? r.from} → ${STAGE[r.to] ?? r.to}`;
    const asked = r.then ? ` · asked to leave at "${r.then.to}": ${r.then.why ?? "no reason, ignored"}` : "";
    return `${r.skill} part ${r.part} · ${formatDateTime(r.at)} · ${STAGE[r.from] ?? r.from} → ${STAGE[r.to] ?? r.to}${counts ? ` · ${counts}` : ""}${asked}`;
}

/**
 * The manual note (owner, 2026-11-20): one box staff edit directly, Markdown
 * bullets allowed. Text in {…} is for the AI and joins the open problems; the
 * rest is for people. Add note → Update note; cleared → Remove note.
 */
function ManualNote({ productId, staffNote, onChanged }: NonNullable<AiNotesBoxProps["prep"]>) {
    const saved = staffNote?.text ?? "";
    const [text, setText] = useState(saved);
    const [busy, setBusy] = useState(false);
    const [base, setBase] = useState(saved);
    if (saved !== base) {
        setBase(saved);
        setText(saved);
    }
    const changed = text.trim() !== saved.trim();
    const label = !saved ? "Add note" : text.trim() ? "Update note" : "Remove note";
    const save = async () => {
        setBusy(true);
        try {
            await axios.post(`/api/ecommerce/products/${productId}/staff-notes`, { text });
            onChanged();
        } catch (e) {
            toast.error(extractApiError(e, "Could not save the note"));
        } finally {
            setBusy(false);
        }
    };
    return (
        <div>
            <p className="font-medium">Manual note</p>
            <textarea
                value={text}
                maxLength={4000}
                rows={Math.min(10, Math.max(3, text.split("\n").length + 1))}
                onChange={(e) => setText(e.target.value)}
                placeholder={"- Box is torn on the left, do not show it\n- {Add one more photo of the side ports}"}
                className="mt-1 w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs placeholder:text-muted-foreground/40"
            />
            <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                    Text in {"{ }"} goes to the AI as an open problem; the rest is for people.
                    {staffNote && ` ${staffNote.by} · ${formatDate(staffNote.at)}`}
                </span>
                <button type="button" onClick={() => void save()} disabled={busy || !changed} className="h-7 shrink-0 rounded border border-border px-2 text-xs disabled:opacity-50">{label}</button>
            </div>
        </div>
    );
}

type PhotoEditRow = { url: string; original: string; edit: string; at: string };

/**
 * Photos edited by AI (owner, 2026-11-29): each edit beside its original with a
 * Restore original button, so staff can undo a cut-out that ate part of the product.
 */
function EditedPhotos({ productId, runs, gallery, onRestore }: NonNullable<AiNotesBoxProps["prep"]>) {
    const [edits, setEdits] = useState<PhotoEditRow[]>([]);
    const [busy, setBusy] = useState<string | null>(null);
    // Read again only when a run lands (a run is what makes edits).
    useEffect(() => {
        let live = true;
        axios.get<{ edits: PhotoEditRow[] }>(`/api/ecommerce/products/${productId}/photo-edits`)
            .then((r) => { if (live) setEdits(r.data.edits); })
            .catch(() => { /* optional list — the rest of the box still works */ });
        return () => { live = false; };
    }, [productId, runs.length]);
    const shown = edits.filter((e) => gallery?.includes(e.url));
    if (!shown.length || !onRestore) return null;
    const restore = async (e: PhotoEditRow) => {
        setBusy(e.url);
        try {
            await axios.post(`/api/ecommerce/products/${productId}/photo-edits`, { url: e.url });
            onRestore(e.url, e.original);
            setEdits((list) => list.filter((x) => x.url !== e.url));
        } catch (err) {
            toast.error(extractApiError(err, "Could not restore the original"));
        } finally {
            setBusy(null);
        }
    };
    return (
        <details>
            <summary className="cursor-pointer text-muted-foreground">Photos edited by AI ({shown.length})</summary>
            <ul className="mt-1 space-y-1">
                {shown.map((e) => (
                    <li key={e.url} className="flex items-center gap-2">
                        {/* eslint-disable-next-line @next/next/no-img-element -- small Cloudinary thumb */}
                        <img src={cloudinaryThumb(e.url, 96, "square")} alt="" title="Now" className="size-10 shrink-0 rounded border border-border object-cover" />
                        <span className="text-muted-foreground">←</span>
                        {/* eslint-disable-next-line @next/next/no-img-element -- small Cloudinary thumb */}
                        <a href={e.original} target="_blank" rel="noreferrer"><img src={cloudinaryThumb(e.original, 96, "square")} alt="" title="Original" className="size-10 shrink-0 rounded border border-border object-cover" /></a>
                        <span className="flex-1 text-muted-foreground">Photo {gallery!.indexOf(e.url) + 1}: {e.edit} · {formatDate(e.at)}</span>
                        <button type="button" disabled={busy === e.url} onClick={() => void restore(e)} className="h-7 shrink-0 rounded border border-border px-2 disabled:opacity-50">Restore original</button>
                    </li>
                ))}
            </ul>
        </details>
    );
}

/**
 * The latest run, the one shared open list, the manual note and the short history
 * (owner, 2026-11-20).
 */
function PrepNotes(props: NonNullable<AiNotesBoxProps["prep"]>) {
    const { productId, runs, problems, onChanged } = props;
    const [busy, setBusy] = useState<string | null>(null);
    const tick = async (p: PrepProblem, aside: boolean) => {
        setBusy(p.text);
        try {
            await axios.post(`/api/ecommerce/products/${productId}/problems`, { text: p.text, aside });
            onChanged();
        } catch (e) {
            toast.error(extractApiError(e, "Could not save the tick"));
        } finally {
            setBusy(null);
        }
    };
    // One line per part — its most recent run, newest first (owner, 2026-11-20).
    const partOf = (label: string) => label.split(/ \(| · /)[0];
    // Staff stage moves (owner, 2026-11-22): the latest 3, mixed in by date.
    const perPart = new Map<string, PrepRun>();
    for (const r of [...runs].reverse()) if (r.skill !== "staff" && !perPart.has(partOf(r.part))) perPart.set(partOf(r.part), r);
    const shown = [...perPart.values(), ...runs.filter((r) => r.skill === "staff").slice(-3)].sort((a, b) => b.at.localeCompare(a.at));
    const recent = shown.map((r, i) => ({ key: `${r.at}-${i}`, line: runLine(r) }));
    const removed = [...new Map(runs.flatMap((r) => r.removed ?? []).map((x) => [x.url, x])).values()].filter((x) => !props.gallery?.includes(x.url));
    // History = the closed problems (owner, 2026-11-20): what left the open list, who closed it, when.
    const closed = [...(props.closed ?? [])].reverse();
    return (
        <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3 text-xs">
            <p className="text-sm font-medium">AI notes</p>
            {recent.length ? (
                <ul className="space-y-0.5 text-muted-foreground">{recent.map((l) => <li key={l.key}>{l.line}</li>)}</ul>
            ) : (
                <p className="text-muted-foreground">No AI run recorded yet</p>
            )}
            {problems.length > 0 && (
                <div>
                    <p className="font-medium">Open problems</p>
                    <ol className="mt-1 space-y-1">
                        {problems.map((p, i) => {
                            const aside = !!p.asideAt;
                            const staff = p.source === "staff";
                            const tone = aside ? "text-muted-foreground" : staff ? "text-blue-700 dark:text-blue-400" : p.level === "stop" ? "text-red-700 dark:text-red-400" : p.level === "tip" ? "text-cyan-700 dark:text-cyan-400" : "text-amber-700 dark:text-amber-400";
                            const dot = aside ? "bg-muted-foreground/50" : staff ? "bg-blue-600" : p.level === "stop" ? "bg-red-600" : p.level === "tip" ? "bg-cyan-500" : "bg-amber-500";
                            return (
                                <li key={p.text} className="flex items-start justify-between gap-3">
                                    <span className={tone}>
                                        <span className={`mr-1.5 inline-block size-2 rounded-full ${dot}`} />
                                        {i + 1}. {problemText(p.text)}
                                        <span className="ml-1 text-muted-foreground">
                                            · {staff ? (p.by ?? "staff") : !(p.parts ?? [p.part]).some(Boolean) ? (p.by ?? "AI") : `AI part ${(p.parts ?? [p.part]).join(", ")}`}
                                            {aside && ` · temporary pass${p.asideBy ? ` (${p.asideBy}, ${formatDate(p.asideAt!)})` : ""} — not blocking, stays until fixed`}
                                        </span>
                                    </span>
                                    {/* A tip never blocks, so there is nothing to pass. */}
                                    {p.level === "tip" ? (
                                        <span className="shrink-0 whitespace-nowrap text-muted-foreground">tip · not blocking</span>
                                    ) : (
                                        <label className="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap text-muted-foreground">
                                            <input type="checkbox" checked={aside} disabled={busy === p.text} onChange={(e) => void tick(p, e.target.checked)} />
                                            temporary pass
                                        </label>
                                    )}
                                </li>
                            );
                        })}
                    </ol>
                </div>
            )}
            {removed.length > 0 && props.onPutBack && (
                <details>
                    <summary className="cursor-pointer text-muted-foreground">Photos removed by AI ({removed.length})</summary>
                    <ul className="mt-1 space-y-1">
                        {removed.map((x) => (
                            <li key={x.url} className="flex items-center gap-2">
                                {/* eslint-disable-next-line @next/next/no-img-element -- small Cloudinary thumb */}
                                <img src={cloudinaryThumb(x.url, 96, "square")} alt="" className="size-10 shrink-0 rounded border border-border object-cover" />
                                <span className="flex-1 text-muted-foreground">{x.why}</span>
                                <button type="button" onClick={() => props.onPutBack!(x.url)} className="h-7 shrink-0 rounded border border-border px-2">Put back</button>
                            </li>
                        ))}
                    </ul>
                </details>
            )}
            <EditedPhotos {...props} />
            <ManualNote {...props} />
            {closed.length > 0 && (
                <details>
                    <summary className="cursor-pointer text-muted-foreground">AI history — closed problems ({closed.length})</summary>
                    <ul className="mt-1 space-y-0.5 pl-4 text-muted-foreground">
                        {closed.map((c) => (
                            <li key={`${c.at}-${c.text}`}>
                                <span className="text-green-700 dark:text-green-400">✓</span> {problemText(c.text)}
                                <span className="opacity-80"> · raised by {c.raisedBy} · {c.how === "removed" ? "removed from the note" : "closed"} by {c.by} · {formatDate(c.at)}</span>
                            </li>
                        ))}
                    </ul>
                </details>
            )}
            {props.next?.text ? (
                <div className="flex flex-wrap items-center gap-2 rounded-md bg-sky-100 px-2.5 py-1.5 text-sky-900 dark:bg-sky-950 dark:text-sky-100">
                    <span className="flex-1"><span className="font-medium">Next:</span> {props.next.text}</span>
                    {props.next.act && props.onAct ? (
                        <button type="button" disabled={props.acting} onClick={() => props.onAct!(props.next!.act!)}
                            className="rounded border border-sky-300 bg-white px-2 py-0.5 text-xs font-medium hover:bg-sky-50 disabled:opacity-50 dark:border-sky-700 dark:bg-sky-900">
                            {props.next.actLabel}
                        </button>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}

export function AiNotesBox({ prep }: AiNotesBoxProps) {
    // An unsaved product has no AI run yet.
    return prep ? <PrepNotes {...prep} /> : null;
}
