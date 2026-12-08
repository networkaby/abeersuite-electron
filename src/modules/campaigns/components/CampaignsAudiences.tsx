"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Blend, Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NumericInput } from "@/shared/components/NumericInput";
import { SearchableMultiSelect } from "@/shared/components/SearchableMultiSelect";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import { confirmAction } from "@/shared/lib/ui/confirmStore";
import { EMPTY_RULES, type SegmentRules } from "../lib/segment";
import CampaignsHeader from "./CampaignsHeader";

type Opt = { id: number; name: string };
type Seg = { id: number; name: string; rules: SegmentRules; summary: string; count: number };
type Data = { segments: Seg[]; categories: Opt[]; groups: Opt[]; canEdit: boolean };

/** Form state: numbers and lists as typed text, turned into rules on save / preview. */
type Form = {
    id: number | null;
    name: string;
    boughtOn: boolean;
    boughtDays: string;
    skus: string;
    categoryIds: number[];
    spentOn: boolean;
    spentDays: string;
    spentMin: string;
    spentMax: string;
    groupIds: number[];
    pincodes: string;
    push: boolean;
    phone: boolean;
    email: boolean;
};

const list = (s: string) => s.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
const num = (s: string) => (s.trim() === "" ? null : Number(s));

function toForm(id: number | null, name: string, r: SegmentRules): Form {
    return {
        id,
        name,
        boughtOn: r.bought != null,
        boughtDays: r.bought?.days?.toString() ?? "",
        skus: r.bought?.skus.join(", ") ?? "",
        categoryIds: r.bought?.categoryIds ?? [],
        spentOn: r.spent != null,
        spentDays: r.spent?.days?.toString() ?? "",
        spentMin: r.spent?.min?.toString() ?? "",
        spentMax: r.spent?.max?.toString() ?? "",
        groupIds: r.customerGroupIds,
        pincodes: r.pincodes.join(", "),
        push: r.reach.push,
        phone: r.reach.phone,
        email: r.reach.email,
    };
}

function toRules(f: Form): SegmentRules {
    return {
        bought: f.boughtOn ? { days: num(f.boughtDays), skus: list(f.skus), categoryIds: f.categoryIds } : null,
        spent: f.spentOn ? { days: num(f.spentDays), min: num(f.spentMin), max: num(f.spentMax) } : null,
        customerGroupIds: f.groupIds,
        pincodes: list(f.pincodes),
        reach: { push: f.push, phone: f.phone, email: f.email },
    };
}

/** Saved audiences: a name plus rules over customers, counted live. */
export default function CampaignsSegments() {
    const [data, setData] = useState<Data | null>(null);
    const [reload, setReload] = useState(0);
    const [form, setForm] = useState<Form | null>(null);
    const [preview, setPreview] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    useEffect(() => {
        axios
            .get<Data>("/api/campaigns/segments")
            .then((r) => {
                setData(r.data);
                setLoadError(null);
            })
            .catch((e) => setLoadError(extractApiError(e, "Could not load segments")));
    }, [reload]);

    // Live count while building: waits a moment after each change.
    const rulesKey = form ? JSON.stringify(toRules(form)) : null;
    useEffect(() => {
        if (!rulesKey) return;
        setPreview(null);
        const t = setTimeout(() => {
            axios
                .post<{ count: number }>("/api/campaigns/segments/preview", JSON.parse(rulesKey))
                .then((r) => setPreview(r.data.count))
                .catch((e) => toast.error(extractApiError(e, "Could not count")));
        }, 500);
        return () => clearTimeout(t);
    }, [rulesKey]);

    const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

    async function save() {
        if (!form) return;
        setBusy(true);
        try {
            const body = { name: form.name, rules: toRules(form) };
            if (form.id) await axios.patch(`/api/campaigns/segments/${form.id}`, body);
            else await axios.post("/api/campaigns/segments", body);
            toast.success(`Saved "${form.name}"`);
            setForm(null);
            setReload((n) => n + 1);
        } catch (e) {
            toast.error(extractApiError(e, "Could not save the segment"));
        } finally {
            setBusy(false);
        }
    }

    async function remove(s: Seg) {
        const ok = await confirmAction({ title: `Delete "${s.name}"?`, body: "Only the saved rules go; no customer is changed.", confirmLabel: "Delete" });
        if (!ok) return;
        try {
            await axios.delete(`/api/campaigns/segments/${s.id}`);
            toast.success("Segment deleted");
            if (form?.id === s.id) setForm(null);
            setReload((n) => n + 1);
        } catch (e) {
            toast.error(extractApiError(e, "Could not delete the segment"));
        }
    }

    const catOpts = (data?.categories ?? []).map((c) => ({ value: c.id, label: c.name }));
    const groupOpts = (data?.groups ?? []).map((g) => ({ value: g.id, label: g.name }));

    return (
        <div className="space-y-4 p-4">
            <CampaignsHeader
                icon={Blend}
                title="Segments"
                description="Saved groups of customers, counted live. Broadcast picks one as its audience; people who said no on a channel are left out when sending."
                actions={
                    data?.canEdit && (
                        <Button onClick={() => setForm(toForm(null, "", EMPTY_RULES))}>
                            <Plus className="size-4" /> New segment
                        </Button>
                    )
                }
            />

            <div className="grid gap-4 lg:grid-cols-[1fr_28rem]">
                <div className="rounded-lg border">
                    {loadError && !data ? (
                        <p className="p-4 text-sm text-destructive">{loadError}</p>
                    ) : !data ? (
                        <p className="p-4 text-sm text-muted-foreground">Loading…</p>
                    ) : data.segments.length === 0 ? (
                        <p className="p-4 text-sm text-muted-foreground">No segments yet. Press New segment to build one.</p>
                    ) : (
                        <ul className="divide-y">
                            {data.segments.map((s) => (
                                <li key={s.id} className={`flex items-center gap-3 p-3 ${form?.id === s.id ? "bg-muted/50" : ""}`}>
                                    <button
                                        type="button"
                                        className="min-w-0 flex-1 text-left"
                                        disabled={!data.canEdit}
                                        onClick={() => setForm(toForm(s.id, s.name, s.rules))}
                                    >
                                        <div className="font-medium">{s.name}</div>
                                        <div className="truncate text-xs text-muted-foreground">{s.summary}</div>
                                    </button>
                                    <span className="shrink-0 tabular-nums text-sm font-semibold">{s.count.toLocaleString("en-IN")}</span>
                                    {data.canEdit && (
                                        <Button variant="ghost" size="icon" aria-label={`Delete ${s.name}`} onClick={() => remove(s)}>
                                            <Trash2 className="size-4" />
                                        </Button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                {form && (
                    <div className="space-y-4 rounded-lg border p-4">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="font-semibold">{form.id ? "Edit segment" : "New segment"}</h2>
                            <span className="text-sm">
                                <span className="font-semibold tabular-nums">{preview == null ? "…" : preview.toLocaleString("en-IN")}</span> customers
                            </span>
                        </div>
                        <Input placeholder="Name, e.g. Laptop buyers, last 12 months" value={form.name} onChange={(e) => set({ name: e.target.value })} />

                        <Rule label="Bought" on={form.boughtOn} onToggle={(v) => set({ boughtOn: v })}>
                            <DaysBox value={form.boughtDays} onChange={(v) => set({ boughtDays: v })} />
                            <Input placeholder="SKUs (comma separated) — blank = anything" value={form.skus} onChange={(e) => set({ skus: e.target.value })} />
                            <SearchableMultiSelect value={form.categoryIds} options={catOpts} onChange={(v) => set({ categoryIds: v })} placeholder="…or any product in these categories" />
                        </Rule>

                        <Rule label="Total spent" on={form.spentOn} onToggle={(v) => set({ spentOn: v })}>
                            <DaysBox value={form.spentDays} onChange={(v) => set({ spentDays: v })} />
                            <div className="flex gap-2">
                                <NumericInput mode="decimal" placeholder="At least ₹" value={form.spentMin} onValueChange={(v) => set({ spentMin: v })} />
                                <NumericInput mode="decimal" placeholder="At most ₹" value={form.spentMax} onValueChange={(v) => set({ spentMax: v })} />
                            </div>
                            <p className="text-xs text-muted-foreground">Bill totals of counter, office and online sales; returns are not taken off.</p>
                        </Rule>

                        <div className="space-y-1">
                            <div className="text-sm font-medium">Customer group</div>
                            <SearchableMultiSelect value={form.groupIds} options={groupOpts} onChange={(v) => set({ groupIds: v })} placeholder="Any group" />
                        </div>

                        <div className="space-y-1">
                            <div className="text-sm font-medium">Pin code (saved address)</div>
                            <Input inputMode="numeric" placeholder="e.g. 783384, 783385 — blank = anywhere" value={form.pincodes} onChange={(e) => set({ pincodes: e.target.value })} />
                        </div>

                        <div className="space-y-2">
                            <div className="text-sm font-medium">Can be reached by</div>
                            <Tick label="App, notifications on" checked={form.push} onChange={(v) => set({ push: v })} />
                            <Tick label="Phone number (WhatsApp / SMS)" checked={form.phone} onChange={(v) => set({ phone: v })} />
                            <Tick label="Email" checked={form.email} onChange={(v) => set({ email: v })} />
                        </div>

                        <div className="flex justify-end gap-2">
                            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
                            <Button onClick={save} disabled={busy || !form.name.trim()}>Save</Button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

function Rule({ label, on, onToggle, children }: { label: string; on: boolean; onToggle: (v: boolean) => void; children: React.ReactNode }) {
    return (
        <div className="space-y-2 rounded-md border p-3">
            <Tick label={label} checked={on} onChange={onToggle} />
            {on && <div className="space-y-2">{children}</div>}
        </div>
    );
}

function Tick({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
    return (
        <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} />
            {label}
        </label>
    );
}

function DaysBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
    return (
        <div className="flex items-center gap-2 text-sm">
            In the last
            <NumericInput className="w-20" min={1} max={3650} placeholder="any" value={value} onValueChange={onChange} />
            days (blank = ever)
        </div>
    );
}
