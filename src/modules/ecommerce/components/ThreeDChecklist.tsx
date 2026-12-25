"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { Camera, Check, Images, Loader2, Play, Trash2, Video, X } from "lucide-react";
import { NumericInput } from "@/shared/components/NumericInput";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import { useRealtimeTopics } from "@/shared/hooks/useRealtimeTopics";
import { shrinkImage } from "@/shared/lib/browser/shrinkImage";
import { cloudinaryThumb } from "@/shared/lib/cloudinaryImage";
import { putToSignedUrl } from "@/shared/lib/storage/signedUpload";
import { BOX_TYPES, type BoxType } from "@/modules/ecommerce/lib/photoChecklist";
import {
    SIDE_REASONS, THREE_D_FORMS, THREE_D_STATUS_LABEL, threeDFileProblem, threeDView,
    type ThreeDInfo, type ThreeDMedia, type ThreeDRow, type ThreeDSizes, type ThreeDView,
} from "@/modules/ecommerce/lib/threeDReady";
import type { ProductThreeDStatus } from "@/generated/prisma/enums";

const TONE: Record<ProductThreeDStatus, string> = {
    MEDIA_NEEDED: "text-amber-600 dark:text-amber-400",
    TO_CHECK: "text-blue-600 dark:text-blue-400",
    MEDIA_COMPLETE: "text-emerald-600 dark:text-emerald-400",
    READY: "text-emerald-600 dark:text-emerald-400",
};
const BTN = "inline-flex min-h-8 items-center gap-1 rounded-md border px-2 text-xs hover:bg-muted disabled:opacity-40";
const SELECT = "h-9 w-full rounded-md border bg-background px-2 text-sm";

/** A video goes as it is; a photo stays large, so small print and scale marks can be read. */
const fitForUpload = (view: ThreeDView, file: File) => (threeDView(view).type === "VIDEO" ? file : shrinkImage(file, { maxSide: 3000, quality: 0.92 }));

/**
 * What a product still needs for the 3D shop: each side of the pack and the product,
 * real sizes and one turning video. One component for the office product page and the
 * phone's Photos screen — `api` is that screen's own route (threeDRoutes.ts).
 * Files added here are private; only shop photos can be reused, never the reverse.
 */
export default function ThreeDChecklist({ api, reloadKey = "", title = true }: {
    api: string;
    /** Changes when the shop gallery was saved, so its photos here follow. */
    reloadKey?: string;
    title?: boolean;
}) {
    const [info, setInfo] = useState<ThreeDInfo | null>(null);
    const [error, setError] = useState<string | null>(null);
    /** The row (or button) at work — one change at a time. */
    const [busy, setBusy] = useState<string | null>(null);
    const [picking, setPicking] = useState<ThreeDView | null>(null);
    const [removing, setRemoving] = useState<string | null>(null);

    const load = useCallback((signal?: AbortSignal) => axios.get<ThreeDInfo>(api, { signal })
        .then(({ data }) => { setInfo(data); setError(null); })
        .catch((e: unknown) => { if (!axios.isCancel(e)) setError(extractApiError(e, "Could not load the 3D list.")); }), [api]);
    useEffect(() => {
        const stop = new AbortController();
        void load(stop.signal);
        return () => stop.abort();
    }, [load, reloadKey]);
    // Prep, or someone on the phone, changed it.
    useRealtimeTopics(["catalogue"], () => void load(), !busy, ["ProductMedia", "ProductThreeD"]);

    const run = useCallback(async (key: string, work: () => Promise<ThreeDInfo>) => {
        setBusy(key);
        setError(null);
        try {
            setInfo(await work());
            setPicking(null);
            setRemoving(null);
        } catch (e) {
            // Our own file checks throw a plain Error whose message is meant for staff.
            setError(e instanceof Error && !axios.isAxiosError(e) ? e.message : extractApiError(e, "Could not save. Try again."));
        } finally {
            setBusy(null);
        }
    }, []);
    const change = (key: string, op: object) => run(key, async () => (await axios.patch<ThreeDInfo>(api, op)).data);
    const upload = (view: ThreeDView, file: File) => run(view, async () => {
        const ready = await fitForUpload(view, file);
        const bad = threeDFileProblem(view, ready.type, ready.size);
        if (bad) throw new Error(bad);
        const { data } = await axios.post<{ key: string; putUrl: string }>(api, { view, type: ready.type, size: ready.size });
        await putToSignedUrl(data.putUrl, ready, ready.type);
        return (await axios.patch<ThreeDInfo>(api, { add: data.key, view })).data;
    });

    if (!info) return error ? <p className="text-sm text-destructive">{error}</p> : <p className="text-sm text-muted-foreground">Loading 3D list…</p>;

    const shop = info.media.filter((m) => m.inShop && m.type === "PHOTO");
    const head = title && (
        <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium">3D readiness</h3>
            <span className={`text-xs font-medium ${info.started ? TONE[info.status] : "text-muted-foreground"}`}>
                {!info.started ? "Not checked" : info.status === "MEDIA_NEEDED" ? `Media needed (${info.missing.length})` : THREE_D_STATUS_LABEL[info.status]}
            </span>
        </div>
    );
    if (!info.started) {
        return (
            <div className="space-y-2">
                {head}
                <p className="text-xs text-muted-foreground">For the 3D shop only. It never stops a product from selling.</p>
                <button type="button" className={BTN} disabled={!!busy} onClick={() => void change("start", { start: true })}>Start 3D list</button>
                {error && <p className="text-sm text-destructive">{error}</p>}
            </div>
        );
    }

    return (
        <div className="space-y-3">
            {head}
            <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-xs text-muted-foreground">Pack
                    <select className={SELECT} value={info.packType ?? ""} disabled={!!busy} onChange={(e) => void change("pack", { packType: e.target.value })}>
                        <option value="" disabled>Choose…</option>
                        {(Object.keys(BOX_TYPES) as BoxType[]).map((k) => <option key={k} value={k}>{BOX_TYPES[k]}</option>)}
                    </select>
                </label>
                <label className="space-y-1 text-xs text-muted-foreground">Product
                    <select className={SELECT} value={info.form} disabled={!!busy} onChange={(e) => void change("form", { form: e.target.value })}>
                        {Object.entries(THREE_D_FORMS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                </label>
            </div>

            <ul className="divide-y rounded-md border">
                {info.rows.map((r) => (
                    <SideRow
                        key={r.view}
                        row={r}
                        media={info.media.filter((m) => m.view === r.view)}
                        busy={busy}
                        removing={removing}
                        canPick={shop.length > 0 && threeDView(r.view).type === "PHOTO"}
                        picking={picking === r.view}
                        onPick={() => setPicking(picking === r.view ? null : r.view)}
                        onFile={(f) => void upload(r.view, f)}
                        onReason={(reason) => void change(r.view, { side: r.view, reason })}
                        onUntag={(id) => void change(r.view, { tag: id, view: null })}
                        onRemove={(id) => (removing === id ? void change(r.view, { remove: id }) : setRemoving(id))}
                    >
                        {picking === r.view && (
                            <ul className="mt-2 grid grid-cols-5 gap-1.5">
                                {shop.map((m, i) => (
                                    <li key={m.id}>
                                        <button type="button" disabled={!!busy} onClick={() => void change(r.view, { tag: m.id, view: r.view })} className="block w-full overflow-hidden rounded border" aria-label={`Use shop photo ${i + 1}`}>
                                            {/* eslint-disable-next-line @next/next/no-img-element -- remote Cloudinary thumb */}
                                            <img src={cloudinaryThumb(m.src, 160)} alt="" loading="lazy" className="aspect-square w-full object-contain" />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </SideRow>
                ))}
            </ul>

            <Sizes key={JSON.stringify([info.packType, info.form, sizesOf(info)])} info={info} busy={!!busy} onSave={(sizes) => void change("sizes", { sizes })} />

            {info.missing.length > 0 && <p className="text-xs text-muted-foreground">Still needed: {info.missing.join(", ")}.</p>}
            {info.status === "TO_CHECK" && (
                <button type="button" className={BTN} disabled={!!busy} onClick={() => void change("checked", { checked: true })}>
                    <Check className="size-3.5" aria-hidden /> I looked at every side, all correct
                </button>
            )}
            {info.checkedBy && <p className="text-xs text-muted-foreground">Checked by {info.checkedBy}.</p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
    );
}

function SideRow({ row, media, busy, removing, canPick, picking, onPick, onFile, onReason, onUntag, onRemove, children }: {
    row: ThreeDRow;
    media: ThreeDMedia[];
    busy: string | null;
    removing: string | null;
    canPick: boolean;
    picking: boolean;
    onPick: () => void;
    onFile: (f: File) => void;
    onReason: (r: keyof typeof SIDE_REASONS | null) => void;
    onUntag: (id: string) => void;
    onRemove: (id: string) => void;
    children?: React.ReactNode;
}) {
    const def = threeDView(row.view);
    const video = def.type === "VIDEO";
    const input = useRef<HTMLInputElement>(null);
    const mine = busy === row.view;
    const missing = row.state === "missing";
    return (
        <li className="px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
                {mine ? <Loader2 className="size-4 animate-spin" aria-label="Saving" /> : missing ? <X className="size-4 text-muted-foreground" aria-hidden /> : <Check className="size-4 text-emerald-600" aria-hidden />}
                <span className={`min-w-32 flex-1 ${missing ? "" : "text-muted-foreground"}`}>
                    {def.label}{row.state !== "have" && !missing && ` (${SIDE_REASONS[row.state as keyof typeof SIDE_REASONS].toLowerCase()})`}
                </span>
                {missing ? (
                    <span className="flex flex-wrap gap-1">
                        <button type="button" className={BTN} disabled={!!busy} onClick={() => input.current?.click()}>
                            {video ? <Video className="size-3.5" aria-hidden /> : <Camera className="size-3.5" aria-hidden />} Add {video ? "video" : "photo"}
                        </button>
                        {canPick && <button type="button" className={BTN} aria-expanded={picking} disabled={!!busy} onClick={onPick}><Images className="size-3.5" aria-hidden /> Shop photo</button>}
                        {def.excuses.map((x) => <button key={x} type="button" className={BTN} disabled={!!busy} onClick={() => onReason(x)}>{SIDE_REASONS[x]}</button>)}
                    </span>
                ) : row.state !== "have" && (
                    <button type="button" className={BTN} disabled={!!busy} onClick={() => onReason(null)}>Undo</button>
                )}
                <input
                    ref={input} type="file" className="hidden" accept={video ? "video/mp4,video/webm,video/quicktime" : "image/jpeg,image/png,image/webp"}
                    aria-label={`${def.label} file`}
                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }}
                />
            </div>
            {missing && def.hint && <p className="mt-1 text-xs text-muted-foreground">{def.hint}</p>}
            {media.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-2">
                    {media.map((m) => (
                        <li key={m.id} className="flex items-center gap-1">
                            <a href={m.src || undefined} target="_blank" rel="noopener noreferrer" className="flex size-12 items-center justify-center overflow-hidden rounded border bg-muted" aria-label={`Open ${def.label}`}>
                                {m.type === "VIDEO" ? <Play className="size-5" aria-hidden /> : (
                                    // eslint-disable-next-line @next/next/no-img-element -- remote thumb or short-lived private link
                                    <img src={m.inShop ? cloudinaryThumb(m.src, 96) : m.src} alt="" loading="lazy" className="size-full object-contain" />
                                )}
                            </a>
                            {m.inShop
                                ? <button type="button" className={BTN} disabled={!!busy} onClick={() => onUntag(m.id)}>Not this side</button>
                                : (
                                    <button type="button" className={`${BTN} text-destructive`} disabled={!!busy} onClick={() => onRemove(m.id)}>
                                        <Trash2 className="size-3.5" aria-hidden /> {removing === m.id ? "Press again to delete" : "Delete"}
                                    </button>
                                )}
                        </li>
                    ))}
                </ul>
            )}
            {children}
        </li>
    );
}

const sizesOf = (i: ThreeDInfo): ThreeDSizes => ({
    packLengthMm: i.packLengthMm, packWidthMm: i.packWidthMm, packHeightMm: i.packHeightMm,
    productLengthMm: i.productLengthMm, productWidthMm: i.productWidthMm, productHeightMm: i.productHeightMm,
});
const SIZE_LABEL = { LengthMm: "Length", WidthMm: "Width", HeightMm: "Height" } as const;
type Part = keyof typeof SIZE_LABEL;

/** Real sizes in millimetres; Save means a person measured or agreed them. */
function Sizes({ info, busy, onSave }: { info: ThreeDInfo; busy: boolean; onSave: (s: Partial<ThreeDSizes>) => void }) {
    const [draft, setDraft] = useState(() => Object.fromEntries(Object.entries(sizesOf(info)).map(([k, v]) => [k, v == null ? "" : String(v)])) as Record<keyof ThreeDSizes, string>);
    const groups: { of: "pack" | "product"; label: string; parts: Part[] }[] = [
        ...(info.packType && info.packType !== "loose" ? [{ of: "pack" as const, label: "Pack size", parts: ["LengthMm", "WidthMm", "HeightMm"] as Part[] }] : []),
        { of: "product", label: info.form === "cable" ? "Cable length" : "Product size", parts: info.form === "cable" ? ["LengthMm"] : ["LengthMm", "WidthMm", "HeightMm"] },
    ];
    const keys = groups.flatMap((g) => g.parts.map((p) => `${g.of}${p}` as keyof ThreeDSizes));
    const full = keys.every((k) => Number(draft[k]) > 0);
    const changed = keys.some((k) => (draft[k] === "" ? null : Number(draft[k])) !== info[k]);
    return (
        <div className="space-y-2 rounded-md border p-3">
            {groups.map((g) => (
                <div key={g.of} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="w-24">{g.label}</span>
                    {g.parts.map((p) => {
                        const k = `${g.of}${p}` as keyof ThreeDSizes;
                        return <NumericInput key={k} value={draft[k]} onValueChange={(v) => setDraft((d) => ({ ...d, [k]: v }))} min={1} max={100_000} placeholder={SIZE_LABEL[p]} aria-label={`${g.label} ${SIZE_LABEL[p]} in mm`} className="h-9 w-20" />;
                    })}
                    <span className="text-xs text-muted-foreground">mm</span>
                </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={BTN} disabled={busy || !full || (!changed && !!info.sizeConfirmedBy)} onClick={() => onSave(Object.fromEntries(keys.map((k) => [k, Number(draft[k])])))}>
                    <Check className="size-3.5" aria-hidden /> Sizes are correct
                </button>
                <span className="text-xs text-muted-foreground">
                    {info.sizeConfirmedBy ? `Confirmed by ${info.sizeConfirmedBy}` : full ? "Filled by AI. Change it if you measure differently." : "1 cm = 10 mm"}
                </span>
            </div>
        </div>
    );
}
