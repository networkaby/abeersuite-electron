"use client";

import { useState, type ReactNode } from "react";
import axios from "axios";
import { toast } from "sonner";
import { AlertTriangle, Eye, EyeOff, Hourglass, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { extractApiError } from "@/shared/lib/api";
import { MOVE_TITLE, MOVE_TONE, moveLabel, type MoveResult, type MoveSlot, type ShopMove, type StageKind } from "@/modules/ecommerce/lib/shopStageMoves";

// The stage buttons (owner, 2026-11-30) — one row for the product page and the
// list's bulk bar, in the order shopStageMoves.ts gives: back moves, the stage's
// own slot (Save, or a gap), forward moves, Flag. Each wears the colour of the
// stage it sends the product to.

const ICON: Partial<Record<ShopMove, ReactNode>> = {
    start: <Hourglass className="size-4" />,
    touchup: <Wand2 className="size-4" />,
    hide: <EyeOff className="size-4" />,
    unhide: <Eye className="size-4" />,
    flag: <AlertTriangle className="size-4" />,
};

export function StageMoveButtons({ slots, kind, slot, disabled, onMove }: {
    slots: MoveSlot[];
    /** The stage pressed from — "Mark ready" from New. Absent on mixed tabs. */
    kind?: StageKind;
    /** What fills the stage's own place: Save on the product page; a gap when absent. */
    slot?: ReactNode;
    disabled?: boolean;
    onMove: (move: ShopMove) => void;
}) {
    return (
        <>
            {slots.map((m) =>
                m === "slot" ? (
                    slot ? <span key="slot" className="contents">{slot}</span> : <span key="slot" aria-hidden className="w-6" />
                ) : (
                    <Button key={m} type="button" size="sm" variant="ghost" className={MOVE_TONE[m]} disabled={disabled} title={MOVE_TITLE[m]} onClick={() => onMove(m)}>
                        {ICON[m]} {moveLabel(m, kind)}
                    </Button>
                ),
            )}
        </>
    );
}

const DONE: Record<Exclude<ShopMove, "flag">, (r: MoveResult) => string> = {
    new: (r) => `${r.moved} back to New`,
    start: (r) => `${r.moved} sent to Start — the next AI run picks them up`,
    touchup: (r) => `${r.moved} sent to Touchup — Part 5 will fix the photos`,
    draft: (r) => `${r.moved} moved to Draft`,
    ready: (r) => `${r.moved} moved to Ready — publish when the time is right`,
    publish: (r) => `${r.published ?? 0} live${r.pending ? ` · ${r.pending} pending (live once Shop readiness is met)` : ""}`,
    hide: (r) => `${r.moved} hidden — off the shop, shown as Pending`,
    unhide: (r) => `${r.published ?? 0} back live${r.pending ? ` · ${r.pending} still pending` : ""}`,
};

/** One move for these products — POST /api/ecommerce/products/bulk; toasts what happened. */
export async function postShopMove(ids: number[], move: Exclude<ShopMove, "flag">, reason?: string): Promise<MoveResult | null> {
    try {
        const { data } = await axios.post<MoveResult>("/api/ecommerce/products/bulk", { ids, action: move, reason });
        if (data.moved) toast.success(DONE[move](data));
        if (data.skipped.length) {
            const names = data.skipped.slice(0, 3).map((s) => `${s.name} (${s.stage})`).join(", ");
            toast.info(`${data.skipped.length} skipped — ${moveLabel(move)} does not apply from their stage: ${names}${data.skipped.length > 3 ? ", …" : ""}`);
        }
        return data;
    } catch (e: unknown) {
        toast.error(extractApiError(e, "Could not move the products"));
        return null;
    }
}

/** Hide from the shop, with an optional reason — the product page and the bulk bar. */
export function HideDialog({ ids, onClose, onDone }: {
    /** Products to hide; null = closed. */
    ids: number[] | null;
    onClose: () => void;
    onDone: () => void;
}) {
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const save = async () => {
        if (!ids) return;
        setBusy(true);
        const r = await postShopMove(ids, "hide", reason.trim());
        setBusy(false);
        if (r?.moved) {
            setReason("");
            onDone();
            onClose();
        }
    };
    return (
        <Dialog open={!!ids} onOpenChange={(o) => { if (!o) onClose(); }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Hide from the shop{ids && ids.length > 1 ? ` — ${ids.length} products` : ""}</DialogTitle>
                    <DialogDescription>
                        It stays Published but leaves the shop, the app and the product feeds, and shows as Pending until someone presses Unhide. The reason is optional.
                    </DialogDescription>
                </DialogHeader>
                <Textarea
                    autoFocus
                    rows={2}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason (optional) — e.g. Out of stock till Diwali"
                />
                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>Cancel</Button>
                    <Button disabled={busy} onClick={() => void save()}>
                        {busy ? "Hiding…" : "Hide"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
