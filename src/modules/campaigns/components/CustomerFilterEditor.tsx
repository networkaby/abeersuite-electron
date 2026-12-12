"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NumericInput } from "@/shared/components/NumericInput";
import { SearchableMultiSelect } from "@/shared/components/SearchableMultiSelect";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import {
    CHANNEL_LABELS,
    HELP_OUTCOME_LABELS,
    HELP_OUTCOMES,
    LIFECYCLE_STAGES,
    MENTION_PLACE_LABELS,
    MENTION_PLACES,
    type AudienceRules,
    type FilterKind,
} from "../lib/audience";

type Opt = { id: number; name: string };
export type FilterOptions = {
    segments: { key: string; family: string; label: string }[];
    categories: Opt[];
    groups: Opt[];
    brands: Opt[];
    positions: { id: string; name: string }[];
    tags: string[];
};
export type FilterPreview = { count: number; sample: { id: number; name: string; phones: { phone: string }[] }[] };

/** What the editor opens on: a new or saved segment / audience. */
export type FilterDraft = { kind: FilterKind; id: number | null; name: string; rules: AudienceRules };

const list = (s: string) => s.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
const num = (s: string) => (s.trim() === "" ? null : Number(s));
const str = (n: number | null | undefined) => (n == null ? "" : String(n));
/** Mentioned words split on commas only, so "ink tank" stays one phrase. */
const wordList = (s: string) => [...new Set(s.split(",").map((x) => x.trim().toLowerCase()).filter((x) => x.length >= 2).map((x) => x.slice(0, 40)))].slice(0, 10);
const STRICTNESS = ["STRICT", "NORMAL", "LOOSE"] as const;
const STRICTNESS_LABELS = { STRICT: "Exact spelling", NORMAL: "Small typos", LOOSE: "Rough spelling" };
const CHANNELS = Object.keys(CHANNEL_LABELS) as (keyof typeof CHANNEL_LABELS)[];

/**
 * The one filter screen for both a segment and an audience (owner, 2026-12-08:
 * "same shared filter"). Folded into Buying / Profile / Service / Talking so it
 * stays short; a section shows how many of its filters are on. An audience may
 * also pick segments; a segment may not. Shows the live count; `onPreview`
 * hands the count + sample to the page.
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
    const [name, setName] = useState(draft.name);
    const [r, setR] = useState<AudienceRules>(draft.rules);
    // Typed lists stay as text until saved, so a comma being typed is not lost.
    const [skus, setSkus] = useState(draft.rules.bought?.skus.join(", ") ?? "");
    const [pins, setPins] = useState(draft.rules.pincodes.join(", "));
    const [words, setWords] = useState(draft.rules.mentioned?.words.join(", ") ?? "");
    // The count belongs to the rules it was taken for; any change shows "…" until the next one lands.
    const [counted, setCounted] = useState<{ key: string; count: number } | null>(null);
    const [busy, setBusy] = useState(false);
    const set = (patch: Partial<AudienceRules>) => setR((x) => ({ ...x, ...patch }));
    const word = draft.kind === "SEGMENT" ? "segment" : "audience";

    const rules: AudienceRules = {
        ...r,
        segments: draft.kind === "AUDIENCE" ? r.segments : [],
        bought: r.bought ? { ...r.bought, skus: list(skus) } : null,
        pincodes: list(pins),
        // No word typed yet = the rule is not on.
        mentioned: r.mentioned && wordList(words).length ? { ...r.mentioned, words: wordList(words) } : null,
    };

    // Live count while building: waits a moment after each change.
    const rulesKey = JSON.stringify(rules);
    useEffect(() => {
        onPreview(null);
        const t = setTimeout(() => {
            axios
                .post<FilterPreview>("/api/campaigns/audiences/preview", JSON.parse(rulesKey))
                .then((res) => {
                    setCounted({ key: rulesKey, count: res.data.count });
                    onPreview(res.data);
                })
                .catch((e) => toast.error(extractApiError(e, "Could not count")));
        }, 500);
        return () => clearTimeout(t);
    }, [rulesKey, onPreview]);
    const count = counted?.key === rulesKey ? counted.count : null;

    async function save() {
        setBusy(true);
        try {
            const body = { kind: draft.kind, name, rules };
            if (draft.id) await axios.patch(`/api/campaigns/audiences/${draft.id}`, body);
            else await axios.post("/api/campaigns/audiences", body);
            toast.success(`Saved "${name}"`);
            onSaved();
        } catch (e) {
            toast.error(extractApiError(e, `Could not save the ${word}`));
        } finally {
            setBusy(false);
        }
    }

    const opts = <V extends string | number>(xs: { value: V; label: string }[]) => xs;
    const segOpts = opts(options.segments.map((s) => ({ value: s.key, label: `${s.family}: ${s.label}` })));
    const catOpts = opts(options.categories.map((c) => ({ value: c.id, label: c.name })));
    const brandOpts = opts(options.brands.map((b) => ({ value: b.id, label: b.name })));
    const groupOpts = opts(options.groups.map((g) => ({ value: g.id, label: g.name })));
    const posOpts = opts(options.positions.map((p) => ({ value: p.id, label: p.name })));
    const tagOpts = opts(options.tags.map((t) => ({ value: t, label: t })));

    // How many filters each section has on — shown on the folded header.
    const on = (...xs: unknown[]) => xs.filter((x) => (Array.isArray(x) ? x.length > 0 : x != null && x !== false && x !== "")).length;
    const nBuying = on(r.bought, r.notBought, r.spent, r.bills, r.firstBoughtDays, r.warrantyEndsDays, r.dueMin, r.pointsMin, r.coupon, r.giftCard, r.cartWaiting);
    const nProfile = on(r.customerGroupIds, pins.trim() ? 1 : null, r.lifecycle, r.tags, r.ownerPositionIds, r.noDiscount, r.partyType, r.atCompany, r.addedDays, r.missing.phone || r.missing.email || r.missing.address);
    const nService = on(r.repair, r.deal, r.help, r.hasDevice, r.followUp);
    const nMentioned = on(rules.mentioned);
    const nTalking = on(r.reach.push || r.reach.pushApp || r.reach.pushWeb || r.reach.phone || r.reach.email, r.whatsapp, r.openChat, r.called, r.appAccount, r.pushTapped);

    return (
        <div className="space-y-3 rounded-lg border p-3">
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
                value={name}
                onChange={(e) => setName(e.target.value)}
            />

            {draft.kind === "AUDIENCE" && (
                <Field label="In all of these segments">
                    <SearchableMultiSelect value={r.segments} options={segOpts} onChange={(v) => set({ segments: v })} placeholder="Pick segments (optional)" />
                </Field>
            )}

            <Section title="Buying" count={nBuying} defaultOpen>
                <Rule label="Bought" on={r.bought != null} onToggle={(v) => set({ bought: v ? { days: null, skus: [], categoryIds: [], brandIds: [], channels: [] } : null })}>
                    {r.bought && (
                        <>
                            <DaysBox value={r.bought.days} onChange={(d) => set({ bought: { ...r.bought!, days: d } })} />
                            <Input placeholder="SKUs (comma separated) — blank = anything" value={skus} onChange={(e) => setSkus(e.target.value)} />
                            <SearchableMultiSelect value={r.bought.categoryIds} options={catOpts} onChange={(v) => set({ bought: { ...r.bought!, categoryIds: v } })} placeholder="…or these categories" />
                            <SearchableMultiSelect value={r.bought.brandIds} options={brandOpts} onChange={(v) => set({ bought: { ...r.bought!, brandIds: v } })} placeholder="…or these brands" />
                            <Chips
                                values={CHANNELS}
                                label={(c) => CHANNEL_LABELS[c]}
                                picked={r.bought.channels}
                                onChange={(v) => set({ bought: { ...r.bought!, channels: v } })}
                                hint="Where — none ticked = anywhere"
                            />
                        </>
                    )}
                </Rule>
                <Rule label="Bought nothing" on={r.notBought != null} onToggle={(v) => set({ notBought: v ? { days: null } : null })}>
                    {r.notBought && <DaysBox value={r.notBought.days} blank="never bought" onChange={(d) => set({ notBought: { days: d } })} />}
                </Rule>
                <Rule label="Total spent" on={r.spent != null} onToggle={(v) => set({ spent: v ? { days: null, min: null, max: null } : null })}>
                    {r.spent && (
                        <>
                            <DaysBox value={r.spent.days} onChange={(d) => set({ spent: { ...r.spent!, days: d } })} />
                            <MinMax mode="decimal" min={r.spent.min} max={r.spent.max} unit="₹" onChange={(min, max) => set({ spent: { ...r.spent!, min, max } })} />
                            <p className="text-xs text-muted-foreground">Bill totals of counter, office and online sales; returns are not taken off.</p>
                        </>
                    )}
                </Rule>
                <Rule label="Number of bills" on={r.bills != null} onToggle={(v) => set({ bills: v ? { days: null, min: null, max: null } : null })}>
                    {r.bills && (
                        <>
                            <DaysBox value={r.bills.days} onChange={(d) => set({ bills: { ...r.bills!, days: d } })} />
                            <MinMax mode="digits" min={r.bills.min} max={r.bills.max} unit="bills" onChange={(min, max) => set({ bills: { ...r.bills!, min, max } })} />
                        </>
                    )}
                </Rule>
                <DaysRule label="First purchase (new customer)" value={r.firstBoughtDays} onChange={(d) => set({ firstBoughtDays: d })} />
                <DaysRule label="Warranty ends in the next" prefix="" value={r.warrantyEndsDays} onChange={(d) => set({ warrantyEndsDays: d })} />
                <AmountRule label="Has amount due, at least ₹" value={r.dueMin} mode="decimal" onChange={(v) => set({ dueMin: v })} />
                <AmountRule label="Loyalty points, at least" value={r.pointsMin} mode="digits" onChange={(v) => set({ pointsMin: v })} />
                <Rule label="Used a coupon" on={r.coupon != null} onToggle={(v) => set({ coupon: v ? { days: null } : null })}>
                    {r.coupon && <DaysBox value={r.coupon.days} onChange={(d) => set({ coupon: { days: d } })} />}
                </Rule>
                <Tick label="Owns a gift card" checked={r.giftCard} onChange={(v) => set({ giftCard: v })} />
                <Tick label="Items waiting in the shop cart" checked={r.cartWaiting} onChange={(v) => set({ cartWaiting: v })} />
            </Section>

            <Section title="Profile" count={nProfile}>
                <Field label="Customer group">
                    <SearchableMultiSelect value={r.customerGroupIds} options={groupOpts} onChange={(v) => set({ customerGroupIds: v })} placeholder="Any group" />
                </Field>
                <Field label="Pin code (saved address)">
                    <Input inputMode="numeric" placeholder="e.g. 783384, 783385 — blank = anywhere" value={pins} onChange={(e) => setPins(e.target.value)} />
                </Field>
                <Chips values={[...LIFECYCLE_STAGES]} label={(s) => s.charAt(0) + s.slice(1).toLowerCase()} picked={r.lifecycle} onChange={(v) => set({ lifecycle: v })} hint="CRM stage" />
                <Field label="CRM tags (any)">
                    <SearchableMultiSelect value={r.tags} options={tagOpts} onChange={(v) => set({ tags: v })} placeholder={options.tags.length ? "Any tag" : "No tags in use yet"} />
                </Field>
                <Field label="Owner (staff seat)">
                    <SearchableMultiSelect value={r.ownerPositionIds} options={posOpts} onChange={(v) => set({ ownerPositionIds: v })} placeholder="Anyone" />
                </Field>
                <Chips
                    values={["BUSINESS", "INDIVIDUAL"] as const}
                    label={(t) => (t === "BUSINESS" ? "Business (GSTIN)" : "Individual")}
                    picked={r.partyType ? [r.partyType] : []}
                    onChange={(v) => set({ partyType: v.at(-1) ?? null })}
                    hint="Type"
                />
                <Tick label="Works at a company" checked={r.atCompany} onChange={(v) => set({ atCompany: v })} />
                <Tick label='"No discount" flag on' checked={r.noDiscount} onChange={(v) => set({ noDiscount: v })} />
                <DaysRule label="Added as a contact" value={r.addedDays} onChange={(d) => set({ addedDays: d })} />
                <div className="space-y-1">
                    <div className="text-xs text-muted-foreground">Data gaps</div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                        <Tick label="No phone" checked={r.missing.phone} onChange={(v) => set({ missing: { ...r.missing, phone: v } })} />
                        <Tick label="No email" checked={r.missing.email} onChange={(v) => set({ missing: { ...r.missing, email: v } })} />
                        <Tick label="No address" checked={r.missing.address} onChange={(v) => set({ missing: { ...r.missing, address: v } })} />
                    </div>
                </div>
            </Section>

            <Section title="Service" count={nService}>
                <Rule label="Repair" on={r.repair != null} onToggle={(v) => set({ repair: v ? { open: false, days: null } : null })}>
                    {r.repair && (
                        <>
                            <DaysBox value={r.repair.days} onChange={(d) => set({ repair: { ...r.repair!, days: d } })} />
                            <Tick label="Still open (device in the shop)" checked={r.repair.open} onChange={(v) => set({ repair: { ...r.repair!, open: v } })} />
                        </>
                    )}
                </Rule>
                <Rule label="CRM deal" on={r.deal != null} onToggle={(v) => set({ deal: v ? { state: "ANY", days: null } : null })}>
                    {r.deal && (
                        <>
                            <DaysBox value={r.deal.days} onChange={(d) => set({ deal: { ...r.deal!, days: d } })} />
                            <Chips
                                values={["OPEN", "WON", "LOST"] as const}
                                label={(s) => s.charAt(0) + s.slice(1).toLowerCase()}
                                picked={r.deal.state === "ANY" ? [] : [r.deal.state]}
                                onChange={(v) => set({ deal: { ...r.deal!, state: v.at(-1) ?? "ANY" } })}
                                hint="None ticked = any deal"
                            />
                        </>
                    )}
                </Rule>
                <Rule label="Help-desk request" on={r.help != null} onToggle={(v) => set({ help: v ? { outcomes: [], days: null } : null })}>
                    {r.help && (
                        <>
                            <DaysBox value={r.help.days} onChange={(d) => set({ help: { ...r.help!, days: d } })} />
                            <Chips values={[...HELP_OUTCOMES]} label={(o) => HELP_OUTCOME_LABELS[o]} picked={r.help.outcomes} onChange={(v) => set({ help: { ...r.help!, outcomes: v } })} hint="Outcome — none ticked = any" />
                        </>
                    )}
                </Rule>
                <Tick label="Has a device registered with us" checked={r.hasDevice} onChange={(v) => set({ hasDevice: v })} />
                <Tick label="Has an open follow-up / task" checked={r.followUp} onChange={(v) => set({ followUp: v })} />
            </Section>

            <Section title="Talking to us" count={nTalking}>
                <div className="space-y-1">
                    <div className="text-xs text-muted-foreground">Can be reached by</div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                        <Tick label="Notifications on (app or browser)" checked={r.reach.push} onChange={(v) => set({ reach: { ...r.reach, push: v } })} />
                        <Tick label="App notifications" checked={r.reach.pushApp} onChange={(v) => set({ reach: { ...r.reach, pushApp: v } })} />
                        <Tick label="Browser notifications" checked={r.reach.pushWeb} onChange={(v) => set({ reach: { ...r.reach, pushWeb: v } })} />
                        <Tick label="Phone" checked={r.reach.phone} onChange={(v) => set({ reach: { ...r.reach, phone: v } })} />
                        <Tick label="Email" checked={r.reach.email} onChange={(v) => set({ reach: { ...r.reach, email: v } })} />
                    </div>
                </div>
                <Rule label="WhatsApp messages" on={r.whatsapp != null} onToggle={(v) => set({ whatsapp: v ? { direction: "ANY", days: null } : null })}>
                    {r.whatsapp && (
                        <>
                            <DaysBox value={r.whatsapp.days} onChange={(d) => set({ whatsapp: { ...r.whatsapp!, days: d } })} />
                            <Chips
                                values={["IN", "OUT"] as const}
                                label={(d) => (d === "IN" ? "They wrote to us" : "We wrote to them")}
                                picked={r.whatsapp.direction === "ANY" ? [] : [r.whatsapp.direction]}
                                onChange={(v) => set({ whatsapp: { ...r.whatsapp!, direction: v.at(-1) ?? "ANY" } })}
                                hint="None ticked = either way"
                            />
                        </>
                    )}
                </Rule>
                <Tick label="Has an open WhatsApp chat" checked={r.openChat} onChange={(v) => set({ openChat: v })} />
                <Rule label="Called us" on={r.called != null} onToggle={(v) => set({ called: v ? { days: null } : null })}>
                    {r.called && <DaysBox value={r.called.days} onChange={(d) => set({ called: { days: d } })} />}
                </Rule>
                <Tick label="Has an app / website account" checked={r.appAccount} onChange={(v) => set({ appAccount: v })} />
                <Rule label="Tapped an app notification" on={r.pushTapped != null} onToggle={(v) => set({ pushTapped: v ? { days: null } : null })}>
                    {r.pushTapped && <DaysBox value={r.pushTapped.days} onChange={(d) => set({ pushTapped: { days: d } })} />}
                </Rule>
            </Section>

            <Section title="Mentioned" count={nMentioned}>
                <Rule label="Said or wrote any of these words" on={r.mentioned != null} onToggle={(v) => set({ mentioned: v ? { words: [], places: [], strictness: "NORMAL", days: null } : null })}>
                    {r.mentioned && (
                        <>
                            <Input placeholder="Words, comma separated, e.g. printer, ink, cartridge" value={words} onChange={(e) => setWords(e.target.value)} />
                            <Chips
                                values={MENTION_PLACES}
                                label={(p) => MENTION_PLACE_LABELS[p]}
                                picked={r.mentioned.places}
                                onChange={(v) => set({ mentioned: { ...r.mentioned!, places: v } })}
                                hint="Look in (none ticked = everywhere)"
                            />
                            <Chips
                                values={STRICTNESS}
                                label={(x) => STRICTNESS_LABELS[x]}
                                picked={[r.mentioned.strictness]}
                                onChange={(v) => set({ mentioned: { ...r.mentioned!, strictness: v.at(-1) ?? r.mentioned!.strictness } })}
                                hint="Spelling"
                            />
                            <DaysBox value={r.mentioned.days} onChange={(d) => set({ mentioned: { ...r.mentioned!, days: d } })} />
                            <div className="text-xs text-muted-foreground">Devices and staff comments carry no date, so the days do not narrow them.</div>
                        </>
                    )}
                </Rule>
            </Section>

            <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={onCancel}>
                    Cancel
                </Button>
                <Button onClick={save} disabled={busy || !name.trim()}>
                    Save
                </Button>
            </div>
        </div>
    );
}

function Section({ title, count, defaultOpen, children }: { title: string; count: number; defaultOpen?: boolean; children: React.ReactNode }) {
    const [open, setOpen] = useState(defaultOpen || count > 0);
    return (
        <div className="rounded-md border">
            <button type="button" className="flex w-full items-center justify-between px-3 py-2 text-sm font-semibold" onClick={() => setOpen((o) => !o)}>
                <span>
                    {title}
                    {count > 0 && <span className="ml-2 rounded bg-primary/15 px-1.5 text-xs text-primary">{count} on</span>}
                </span>
                <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
            {open && <div className="space-y-2 border-t p-3">{children}</div>}
        </div>
    );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="space-y-1">
            <div className="text-xs text-muted-foreground">{label}</div>
            {children}
        </div>
    );
}

function Rule({ label, on, onToggle, children }: { label: string; on: boolean; onToggle: (v: boolean) => void; children: React.ReactNode }) {
    return (
        <div className={on ? "space-y-2 rounded-md bg-muted/40 p-2" : ""}>
            <Tick label={label} checked={on} onChange={onToggle} />
            {on && <div className="space-y-2 pl-6">{children}</div>}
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

function Chips<V extends string>({ values, label, picked, onChange, hint }: { values: readonly V[]; label: (v: V) => string; picked: V[]; onChange: (v: V[]) => void; hint: string }) {
    return (
        <div className="space-y-1">
            <div className="text-xs text-muted-foreground">{hint}</div>
            <div className="flex flex-wrap gap-1">
                {values.map((v) => {
                    const on = picked.includes(v);
                    return (
                        <button
                            key={v}
                            type="button"
                            className={`rounded-md border px-2 py-0.5 text-xs ${on ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}
                            onClick={() => onChange(on ? picked.filter((x) => x !== v) : [...picked, v])}
                        >
                            {label(v)}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

function DaysBox({ value, onChange, blank = "ever" }: { value: number | null; onChange: (v: number | null) => void; blank?: string }) {
    return (
        <div className="flex items-center gap-2 text-sm">
            In the last
            <NumericInput className="h-8 w-20" min={1} max={3650} placeholder="any" value={str(value)} onValueChange={(v) => onChange(num(v))} />
            days (blank = {blank})
        </div>
    );
}

/** A tick that turns on a "within N days" rule; the box shows only when ticked. */
function DaysRule({ label, value, onChange, prefix = "in the last" }: { label: string; value: number | null; onChange: (v: number | null) => void; prefix?: string }) {
    const [on, setOn] = useState(value != null);
    return (
        <div className="flex min-h-8 flex-wrap items-center gap-2 text-sm">
            <Tick label={label} checked={on} onChange={(v) => { setOn(v); onChange(v ? 30 : null); }} />
            {on && (
                <>
                    {prefix}
                    <NumericInput className="h-8 w-20" min={1} max={3650} value={str(value)} onValueChange={(v) => onChange(num(v) ?? 30)} />
                    days
                </>
            )}
        </div>
    );
}

function AmountRule({ label, value, mode, onChange }: { label: string; value: number | null; mode: "digits" | "decimal"; onChange: (v: number | null) => void }) {
    const [on, setOn] = useState(value != null);
    return (
        <div className="flex min-h-8 flex-wrap items-center gap-2 text-sm">
            <Tick label={label} checked={on} onChange={(v) => { setOn(v); onChange(v ? 0 : null); }} />
            {on && <NumericInput mode={mode} className="h-8 w-28" placeholder="0" value={value ? String(value) : ""} onValueChange={(v) => onChange(num(v) ?? 0)} />}
        </div>
    );
}

function MinMax({ mode, min, max, unit, onChange }: { mode: "digits" | "decimal"; min: number | null; max: number | null; unit: string; onChange: (min: number | null, max: number | null) => void }) {
    return (
        <div className="flex gap-2">
            <NumericInput className="h-8" mode={mode} placeholder={`At least ${unit}`} value={str(min)} onValueChange={(v) => onChange(num(v), max)} />
            <NumericInput className="h-8" mode={mode} placeholder={`At most ${unit}`} value={str(max)} onValueChange={(v) => onChange(min, num(v))} />
        </div>
    );
}
