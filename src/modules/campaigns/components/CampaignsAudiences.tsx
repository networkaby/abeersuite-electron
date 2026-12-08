"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Plus, Trash2, UsersRound } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NumericInput } from "@/shared/components/NumericInput";
import { SearchableMultiSelect } from "@/shared/components/SearchableMultiSelect";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import { confirmAction } from "@/shared/lib/ui/confirmStore";
import { EMPTY_RULES, type AudienceRules } from "../lib/audience";
import CampaignsHeader from "./CampaignsHeader";

type Opt = { id: number; name: string };
type SegOpt = { key: string; family: string; label: string };
type Segment = SegOpt & { hint: string; count: number };
type Aud = { id: number; name: string; rules: AudienceRules; summary: string; count: number };
type Data = { audiences: Aud[]; segments: SegOpt[]; categories: Opt[]; groups: Opt[]; canEdit: boolean };
type Preview = { count: number; sample: { id: number; name: string; phones: { phone: string }[] }[] };

/** Form state: numbers and lists as typed text, turned into rules on save / preview. */
type Form = {
    id: number | null;
    name: string;
    segments: string[];
    boughtOn: boolean;
    boughtDays: string;
    skus: string;
    categoryIds: number[];
    spentOn: boolean;
    spentDays: string;
    spentMin: string;
    spentMax: string;
    pincodes: string;
    push: boolean;
    phone: boolean;
    email: boolean;
    /** Rules the form has no box for (an old group / not-bought rule): kept as they are. */
    keep: Pick<AudienceRules, "customerGroupIds" | "notBought">;
};

const list = (s: string) => s.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
const num = (s: string) => (s.trim() === "" ? null : Number(s));

function toForm(id: number | null, name: string, r: AudienceRules): Form {
    return {
        id,
        name,
        segments: r.segments,
        boughtOn: r.bought != null,
        boughtDays: r.bought?.days?.toString() ?? "",
        skus: r.bought?.skus.join(", ") ?? "",
        categoryIds: r.bought?.categoryIds ?? [],
        spentOn: r.spent != null,
        spentDays: r.spent?.days?.toString() ?? "",
        spentMin: r.spent?.min?.toString() ?? "",
        spentMax: r.spent?.max?.toString() ?? "",
        pincodes: r.pincodes.join(", "),
        push: r.reach.push,
        phone: r.reach.phone,
        email: r.reach.email,
        keep: { customerGroupIds: r.customerGroupIds, notBought: r.notBought },
    };
}

function toRules(f: Form): AudienceRules {
    return {
        ...f.keep,
        segments: f.segments,
        bought: f.boughtOn ? { days: num(f.boughtDays), skus: list(f.skus), categoryIds: f.categoryIds } : null,
        spent: f.spentOn ? { days: num(f.spentDays), min: num(f.spentMin), max: num(f.spentMax) } : null,
        pincodes: list(f.pincodes),
        reach: { push: f.push, phone: f.phone, email: f.email },
    };
}

/**
 * Campaigns → Audiences. Segments tab: the fixed customer segments with live
 * counts. Audiences tab: saved audiences, and the filter screen that builds one
 * from segments plus filters. Broadcast picks an audience.
 */
export default function CampaignsAudiences() {
    const [tab, setTab] = useState<"audiences" | "segments">("audiences");
    const [data, setData] = useState<Data | null>(null);
    const [segments, setSegments] = useState<Segment[] | null>(null);
    const [reload, setReload] = useState(0);
    const [form, setForm] = useState<Form | null>(null);
    const [preview, setPreview] = useState<Preview | null>(null);
    const [busy, setBusy] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    useEffect(() => {
        axios
            .get<Data>("/api/campaigns/audiences")
            .then((r) => {
                setData(r.data);
                setLoadError(null);
            })
            .catch((e) => setLoadError(extractApiError(e, "Could not load audiences")));
    }, [reload]);

    // Segment counts are the slow part: asked only when the tab is opened.
    useEffect(() => {
        if (tab !== "segments" || segments) return;
        axios
            .get<{ segments: Segment[] }>("/api/campaigns/segments")
            .then((r) => setSegments(r.data.segments))
            .catch((e) => toast.error(extractApiError(e, "Could not load segments")));
    }, [tab, segments]);

    // Live count while building: waits a moment after each change.
    const rulesKey = form ? JSON.stringify(toRules(form)) : null;
    useEffect(() => {
        if (!rulesKey) return;
        setPreview(null);
        const t = setTimeout(() => {
            axios
                .post<Preview>("/api/campaigns/audiences/preview", JSON.parse(rulesKey))
                .then((r) => setPreview(r.data))
                .catch((e) => toast.error(extractApiError(e, "Could not count")));
        }, 500);
        return () => clearTimeout(t);
    }, [rulesKey]);

    const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

    function startFrom(seg?: SegOpt) {
        setTab("audiences");
        setForm(toForm(null, seg ? seg.label : "", seg ? { ...EMPTY_RULES, segments: [seg.key] } : EMPTY_RULES));
    }

    async function save() {
        if (!form) return;
        setBusy(true);
        try {
            const body = { name: form.name, rules: toRules(form) };
            if (form.id) await axios.patch(`/api/campaigns/audiences/${form.id}`, body);
            else await axios.post("/api/campaigns/audiences", body);
            toast.success(`Saved "${form.name}"`);
            setForm(null);
            setReload((n) => n + 1);
        } catch (e) {
            toast.error(extractApiError(e, "Could not save the audience"));
        } finally {
            setBusy(false);
        }
    }

    async function remove(a: Aud) {
        const ok = await confirmAction({ title: `Delete "${a.name}"?`, body: "Only the saved filters go; no customer is changed.", confirmLabel: "Delete" });
        if (!ok) return;
        try {
            await axios.delete(`/api/campaigns/audiences/${a.id}`);
            toast.success("Audience deleted");
            if (form?.id === a.id) setForm(null);
            setReload((n) => n + 1);
        } catch (e) {
            toast.error(extractApiError(e, "Could not delete the audience"));
        }
    }

    const segOpts = (data?.segments ?? []).map((s) => ({ value: s.key, label: `${s.family}: ${s.label}`, leaf: s.label }));
    const catOpts = (data?.categories ?? []).map((c) => ({ value: c.id, label: c.name }));
    const families = [...new Set((segments ?? []).map((s) => s.family))];

    return (
        <div className="space-y-4 p-4">
            <CampaignsHeader
                icon={UsersRound}
                title="Audiences"
                description="Segments sort every customer automatically. Build an audience from segments and filters when you need to send; Broadcast picks one. People who said no on a channel are left out when sending."
                actions={
                    data?.canEdit && (
                        <Button onClick={() => startFrom()}>
                            <Plus className="size-4" /> New audience
                        </Button>
                    )
                }
            />

            <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
                <TabsList>
                    <TabsTrigger value="audiences">Audiences</TabsTrigger>
                    <TabsTrigger value="segments">Segments</TabsTrigger>
                </TabsList>
            </Tabs>

            {tab === "segments" ? (
                !segments ? (
                    <p className="text-sm text-muted-foreground">Counting customers…</p>
                ) : (
                    <div className="space-y-4">
                        {families.map((fam) => (
                            <div key={fam} className="space-y-2">
                                <h2 className="text-sm font-semibold text-muted-foreground">{fam}</h2>
                                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                                    {segments
                                        .filter((s) => s.family === fam)
                                        .map((s) => (
                                            <div key={s.key} className="flex flex-col gap-1 rounded-lg border p-3">
                                                <div className="flex items-baseline justify-between gap-2">
                                                    <span className="font-medium">{s.label}</span>
                                                    <span className="tabular-nums text-lg font-semibold">{s.count.toLocaleString("en-IN")}</span>
                                                </div>
                                                <span className="text-xs text-muted-foreground">{s.hint}</span>
                                                {data?.canEdit && (
                                                    <Button variant="link" size="sm" className="h-auto self-start p-0" onClick={() => startFrom(s)}>
                                                        Make an audience from this
                                                    </Button>
                                                )}
                                            </div>
                                        ))}
                                </div>
                            </div>
                        ))}
                    </div>
                )
            ) : (
                <div className="grid gap-4 lg:grid-cols-[1fr_30rem]">
                    <div className="space-y-4">
                        <div className="rounded-lg border">
                            {loadError && !data ? (
                                <p className="p-4 text-sm text-destructive">{loadError}</p>
                            ) : !data ? (
                                <p className="p-4 text-sm text-muted-foreground">Loading…</p>
                            ) : data.audiences.length === 0 ? (
                                <p className="p-4 text-sm text-muted-foreground">No audiences yet. Press New audience, or start from a segment.</p>
                            ) : (
                                <ul className="divide-y">
                                    {data.audiences.map((a) => (
                                        <li key={a.id} className={`flex items-center gap-3 p-3 ${form?.id === a.id ? "bg-muted/50" : ""}`}>
                                            <button
                                                type="button"
                                                className="min-w-0 flex-1 text-left"
                                                disabled={!data.canEdit}
                                                onClick={() => setForm(toForm(a.id, a.name, a.rules))}
                                            >
                                                <div className="font-medium">{a.name}</div>
                                                <div className="truncate text-xs text-muted-foreground">{a.summary}</div>
                                            </button>
                                            <span className="shrink-0 tabular-nums text-sm font-semibold">{a.count.toLocaleString("en-IN")}</span>
                                            {data.canEdit && (
                                                <Button variant="ghost" size="icon" aria-label={`Delete ${a.name}`} onClick={() => remove(a)}>
                                                    <Trash2 className="size-4" />
                                                </Button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        {form && preview && preview.sample.length > 0 && (
                            <div className="rounded-lg border">
                                <div className="border-b px-3 py-2 text-sm font-medium">
                                    Who is in it — latest {preview.sample.length} of {preview.count.toLocaleString("en-IN")}
                                </div>
                                <ul className="divide-y text-sm">
                                    {preview.sample.map((p) => (
                                        <li key={p.id} className="flex justify-between gap-2 px-3 py-1.5">
                                            <span className="truncate">{p.name}</span>
                                            <span className="tabular-nums text-muted-foreground">{p.phones[0]?.phone ?? ""}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>

                    {form && (
                        <div className="space-y-4 rounded-lg border p-4">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="font-semibold">{form.id ? "Edit audience" : "New audience"}</h2>
                                <span className="text-sm">
                                    <span className="font-semibold tabular-nums">{preview == null ? "…" : preview.count.toLocaleString("en-IN")}</span> customers
                                </span>
                            </div>
                            <Input placeholder="Name, e.g. Laptop buyers, last 12 months" value={form.name} onChange={(e) => set({ name: e.target.value })} />

                            <div className="space-y-1">
                                <div className="text-sm font-medium">In all of these segments</div>
                                <SearchableMultiSelect value={form.segments} options={segOpts} onChange={(v) => set({ segments: v })} placeholder="Pick segments (optional)" />
                            </div>

                            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">And these filters</div>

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
            )}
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
