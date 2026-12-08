"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NumericInput } from "@/shared/components/NumericInput";
import { SearchableMultiSelect } from "@/shared/components/SearchableMultiSelect";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import type { AudienceRules, FilterKind } from "../lib/audience";

export type FilterOptions = {
    segments: { key: string; family: string; label: string }[];
    categories: { id: number; name: string }[];
    groups: { id: number; name: string }[];
};
export type FilterPreview = { count: number; sample: { id: number; name: string; phones: { phone: string }[] }[] };

/** What the editor opens on: a new or saved segment / audience. */
export type FilterDraft = { kind: FilterKind; id: number | null; name: string; rules: AudienceRules };

/** Form state: numbers and lists as typed text, turned into rules on save / preview. */
type Form = {
    name: string;
    segments: string[];
    boughtOn: boolean;
    boughtDays: string;
    skus: string;
    categoryIds: number[];
    notBoughtOn: boolean;
    notBoughtDays: string;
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

function toForm(d: FilterDraft): Form {
    const r = d.rules;
    return {
        name: d.name,
        segments: r.segments,
        boughtOn: r.bought != null,
        boughtDays: r.bought?.days?.toString() ?? "",
        skus: r.bought?.skus.join(", ") ?? "",
        categoryIds: r.bought?.categoryIds ?? [],
        notBoughtOn: r.notBought != null,
        notBoughtDays: r.notBought?.days?.toString() ?? "",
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

function toRules(f: Form, kind: FilterKind): AudienceRules {
    return {
        segments: kind === "AUDIENCE" ? f.segments : [],
        bought: f.boughtOn ? { days: num(f.boughtDays), skus: list(f.skus), categoryIds: f.categoryIds } : null,
        notBought: f.notBoughtOn ? { days: num(f.notBoughtDays) } : null,
        spent: f.spentOn ? { days: num(f.spentDays), min: num(f.spentMin), max: num(f.spentMax) } : null,
        customerGroupIds: f.groupIds,
        pincodes: list(f.pincodes),
        reach: { push: f.push, phone: f.phone, email: f.email },
    };
}

/**
 * The one filter screen for both a segment and an audience (owner, 2026-12-08:
 * "same shared filter"). An audience may also pick segments; a segment may not.
 * Shows the live count; `onPreview` hands the count + sample to the page.
 */
export default function CustomerFilterEditor({
    draft,
    options,
    onPreview,
    onSaved,
    onCancel,
}: {
    draft: FilterDraft;
    options: FilterOptions;
    onPreview: (p: FilterPreview | null) => void;
    onSaved: () => void;
    onCancel: () => void;
}) {
    const [form, setForm] = useState<Form>(() => toForm(draft));
    const [count, setCount] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
    const word = draft.kind === "SEGMENT" ? "segment" : "audience";

    // Live count while building: waits a moment after each change.
    const rulesKey = JSON.stringify(toRules(form, draft.kind));
    useEffect(() => {
        setCount(null);
        onPreview(null);
        const t = setTimeout(() => {
            axios
                .post<FilterPreview>("/api/campaigns/audiences/preview", JSON.parse(rulesKey))
                .then((r) => {
                    setCount(r.data.count);
                    onPreview(r.data);
                })
                .catch((e) => toast.error(extractApiError(e, "Could not count")));
        }, 500);
        return () => clearTimeout(t);
    }, [rulesKey, onPreview]);

    async function save() {
        setBusy(true);
        try {
            const body = { kind: draft.kind, name: form.name, rules: toRules(form, draft.kind) };
            if (draft.id) await axios.patch(`/api/campaigns/audiences/${draft.id}`, body);
            else await axios.post("/api/campaigns/audiences", body);
            toast.success(`Saved "${form.name}"`);
            onSaved();
        } catch (e) {
            toast.error(extractApiError(e, `Could not save the ${word}`));
        } finally {
            setBusy(false);
        }
    }

    // An audience picks from every segment; never its own kind.
    const segOpts = options.segments.map((s) => ({ value: s.key, label: `${s.family}: ${s.label}`, leaf: s.label }));
    const catOpts = options.categories.map((c) => ({ value: c.id, label: c.name }));
    const groupOpts = options.groups.map((g) => ({ value: g.id, label: g.name }));

    return (
        <div className="space-y-4 rounded-lg border p-4">
            <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">
                    {draft.id ? "Edit" : "New"} {word}
                </h2>
                <span className="text-sm">
                    <span className="font-semibold tabular-nums">{count == null ? "…" : count.toLocaleString("en-IN")}</span> customers
                </span>
            </div>
            <Input
                placeholder={draft.kind === "SEGMENT" ? "Segment name, e.g. CCTV buyers" : "Audience name, e.g. Diwali offer — CCTV buyers"}
                value={form.name}
                onChange={(e) => set({ name: e.target.value })}
            />

            {draft.kind === "AUDIENCE" && (
                <>
                    <div className="space-y-1">
                        <div className="text-sm font-medium">In all of these segments</div>
                        <SearchableMultiSelect value={form.segments} options={segOpts} onChange={(v) => set({ segments: v })} placeholder="Pick segments (optional)" />
                    </div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">And these filters</div>
                </>
            )}

            <Rule label="Bought" on={form.boughtOn} onToggle={(v) => set({ boughtOn: v })}>
                <DaysBox value={form.boughtDays} onChange={(v) => set({ boughtDays: v })} />
                <Input placeholder="SKUs (comma separated) — blank = anything" value={form.skus} onChange={(e) => set({ skus: e.target.value })} />
                <SearchableMultiSelect value={form.categoryIds} options={catOpts} onChange={(v) => set({ categoryIds: v })} placeholder="…or any product in these categories" />
            </Rule>

            <Rule label="Bought nothing" on={form.notBoughtOn} onToggle={(v) => set({ notBoughtOn: v })}>
                <DaysBox value={form.notBoughtDays} onChange={(v) => set({ notBoughtDays: v })} blank="never bought" />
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
                <Button variant="outline" onClick={onCancel}>
                    Cancel
                </Button>
                <Button onClick={save} disabled={busy || !form.name.trim()}>
                    Save
                </Button>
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

function DaysBox({ value, onChange, blank = "ever" }: { value: string; onChange: (v: string) => void; blank?: string }) {
    return (
        <div className="flex items-center gap-2 text-sm">
            In the last
            <NumericInput className="w-20" min={1} max={3650} placeholder="any" value={value} onValueChange={onChange} />
            days (blank = {blank})
        </div>
    );
}
