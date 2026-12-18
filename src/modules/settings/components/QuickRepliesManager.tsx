"use client";

// Settings → Quick Replies — the team's saved chat replies. Staff type "/" in a
// customer chat (CRM → Messages, the phone app's Inbox, the new-message popup)
// and pick one; `{name}` becomes the customer's first name. Edits save when the
// box is left, like Settings → Services; drag a row (or ↑ ↓) to change the order
// the "/" list shows.

import { useCallback, useEffect, useRef, useState } from "react";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import axios from "axios";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { extractApiError } from "@/shared/lib/api";
import { confirmAction } from "@/shared/lib/ui/confirmStore";
import { useRealtimeTopics } from "@/shared/hooks/useRealtimeTopics";
import { cn } from "@/shared/lib/format/utils";
import { QUICK_REPLY_BODY_MAX, normaliseShortcut } from "@/modules/message/lib/quickReplyText";
import { refreshQuickReplies } from "@/modules/message/lib/quickReplyStore";

type Row = {
    id: number;
    shortcut: string;
    body: string;
    sortOrder: number;
    active: boolean;
    updatedBy: string | null;
    updatedAt: string;
};

const API = "/api/settings/quick-replies";

export function QuickRepliesManager() {
    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [draftShortcut, setDraftShortcut] = useState("");
    const [draftBody, setDraftBody] = useState("");
    const dragId = useRef<number | null>(null);
    const [dragOver, setDragOver] = useState<number | null>(null);
    // Only the grip starts a drag — a draggable row would steal text selection in its boxes.
    const [grab, setGrab] = useState<number | null>(null);

    const load = useCallback((silent = false) => {
        axios.get<Row[]>(API)
            .then(({ data }) => setRows(data))
            .catch((e) => { if (!silent) toast.error(extractApiError(e, "Could not load quick replies")); })
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => { load(); }, [load]);
    // Another staff member's save shows here too. The add form above is separate state.
    useRealtimeTopics(["settings"], () => load(true), true, ["QuickReply"]);

    const saved = () => refreshQuickReplies();

    const add = async () => {
        if (!normaliseShortcut(draftShortcut)) { toast.error("Give the reply a shortcut"); return; }
        if (!draftBody.trim()) { toast.error("Write the reply text"); return; }
        setSaving(true);
        try {
            const { data } = await axios.post<Row>(API, { shortcut: draftShortcut, body: draftBody });
            setRows((p) => [...p, data]);
            setDraftShortcut("");
            setDraftBody("");
            saved();
            toast.success(`Quick reply /${data.shortcut} added`);
        } catch (e) {
            toast.error(extractApiError(e, "Could not add the quick reply"));
        } finally {
            setSaving(false);
        }
    };

    /** Optimistic: the row changes at once and goes back if the save is refused. */
    const patch = async (row: Row, change: Partial<Pick<Row, "shortcut" | "body" | "active">>) => {
        setRows((p) => p.map((r) => (r.id === row.id ? { ...r, ...change } : r)));
        try {
            const { data } = await axios.patch<Row>(`${API}/${row.id}`, change);
            setRows((p) => p.map((r) => (r.id === row.id ? data : r)));
            saved();
        } catch (e) {
            setRows((p) => p.map((r) => (r.id === row.id ? row : r)));
            toast.error(extractApiError(e, "Could not save the quick reply"));
        }
    };

    const remove = async (row: Row) => {
        if (!(await confirmAction({ title: `Delete /${row.shortcut}?`, body: "Messages already sent are not affected.", confirmLabel: "Delete" }))) return;
        const before = rows;
        setRows((p) => p.filter((r) => r.id !== row.id));
        try {
            await axios.delete(`${API}/${row.id}`);
            saved();
        } catch (e) {
            setRows(before);
            toast.error(extractApiError(e, "Could not delete the quick reply"));
        }
    };

    const reorder = async (next: Row[]) => {
        const before = rows;
        setRows(next);
        try {
            await axios.put(`${API}/order`, { ids: next.map((r) => r.id) });
            saved();
        } catch (e) {
            setRows(before);
            toast.error(extractApiError(e, "Could not save the order"));
        }
    };

    const move = (from: number, to: number) => {
        if (from === to || to < 0 || to >= rows.length) return;
        const next = [...rows];
        const [row] = next.splice(from, 1);
        next.splice(to, 0, row);
        void reorder(next);
    };

    if (loading) return <p className="text-sm text-muted-foreground">Loading…</p>;

    return (
        <div className="space-y-4">
            <div className="rounded-lg border border-border">
                <div className="grid grid-cols-[28px_180px_1fr_70px_96px] items-center gap-2 border-b border-border bg-muted/50 px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    <span />
                    <span>Shortcut</span>
                    <span>Message</span>
                    <span>Active</span>
                    <span />
                </div>
                {rows.length === 0 && (
                    <p className="px-3 py-4 text-sm text-muted-foreground">No quick replies yet — add the first one below.</p>
                )}
                {rows.map((row, i) => (
                    <div
                        key={row.id}
                        draggable={grab === row.id}
                        onDragStart={(e) => { dragId.current = row.id; e.dataTransfer.effectAllowed = "move"; }}
                        onDragOver={(e) => { if (dragId.current != null) { e.preventDefault(); setDragOver(row.id); } }}
                        onDragLeave={() => setDragOver((v) => (v === row.id ? null : v))}
                        onDrop={(e) => {
                            e.preventDefault();
                            const from = rows.findIndex((r) => r.id === dragId.current);
                            dragId.current = null;
                            setDragOver(null);
                            if (from >= 0) move(from, i);
                        }}
                        onDragEnd={() => { dragId.current = null; setDragOver(null); setGrab(null); }}
                        className={cn(
                            "grid grid-cols-[28px_180px_1fr_70px_96px] items-start gap-2 border-b border-border px-3 py-2 last:border-b-0",
                            dragOver === row.id && "bg-primary/5",
                            !row.active && "opacity-60",
                        )}
                    >
                        <GripVertical
                            className="mt-2 size-4 cursor-grab text-muted-foreground"
                            aria-label="Drag to reorder"
                            onMouseDown={() => setGrab(row.id)}
                            onMouseUp={() => setGrab(null)}
                        />
                        <div className="flex items-center">
                            <span className="mr-0.5 text-sm text-muted-foreground">/</span>
                            <Input
                                key={`${row.id}:${row.shortcut}`}
                                defaultValue={row.shortcut}
                                spellCheck={false}
                                onBlur={(e) => {
                                    const v = normaliseShortcut(e.target.value);
                                    if (!v) { e.target.value = row.shortcut; return; }
                                    if (v !== row.shortcut) void patch(row, { shortcut: v });
                                }}
                                className="h-8 text-sm"
                            />
                        </div>
                        <div>
                            <Textarea
                                key={`${row.id}:${row.body}`}
                                defaultValue={row.body}
                                rows={2}
                                maxLength={QUICK_REPLY_BODY_MAX}
                                onBlur={(e) => {
                                    const v = e.target.value.trim();
                                    if (!v) { e.target.value = row.body; return; }
                                    if (v !== row.body) void patch(row, { body: v });
                                }}
                                className="min-h-9 text-sm"
                            />
                            {row.updatedBy && (
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                    Last saved by {row.updatedBy}, {new Date(row.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                                </p>
                            )}
                        </div>
                        <Switch className="mt-2" checked={row.active} onCheckedChange={(v) => void patch(row, { active: v })} />
                        <div className="flex items-center gap-0.5">
                            <Button variant="ghost" size="icon-sm" disabled={i === 0} onClick={() => move(i, i - 1)} title="Move up">
                                <ArrowUp size={14} />
                            </Button>
                            <Button variant="ghost" size="icon-sm" disabled={i === rows.length - 1} onClick={() => move(i, i + 1)} title="Move down">
                                <ArrowDown size={14} />
                            </Button>
                            <Button variant="ghost" size="icon-sm" onClick={() => void remove(row)} title="Delete">
                                <Trash2 size={14} className="text-destructive" />
                            </Button>
                        </div>
                    </div>
                ))}
            </div>

            <div className="space-y-2 rounded-lg border border-dashed border-border p-3">
                <p className="text-sm font-medium">Add quick reply</p>
                <div className="grid grid-cols-[180px_1fr] gap-2">
                    <div className="flex items-center">
                        <span className="mr-0.5 text-sm text-muted-foreground">/</span>
                        <Input
                            value={draftShortcut}
                            onChange={(e) => setDraftShortcut(e.target.value)}
                            placeholder="timing"
                            spellCheck={false}
                            className="h-8 text-sm"
                        />
                    </div>
                    <Textarea
                        value={draftBody}
                        onChange={(e) => setDraftBody(e.target.value)}
                        placeholder={`Hi {name}, our shop is open ${COMPANY_DETAILS.hours}.`}
                        rows={2}
                        maxLength={QUICK_REPLY_BODY_MAX}
                        className="min-h-9 text-sm"
                    />
                </div>
                <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-muted-foreground">
                        Shortcut: small letters, numbers, - or _. Type <code>{"{name}"}</code> for the customer&apos;s first name.
                    </p>
                    <Button size="sm" onClick={() => void add()} disabled={saving}>
                        <Plus className="mr-1 size-4" /> Add
                    </Button>
                </div>
            </div>
        </div>
    );
}
