"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Bell, Mail, Plus, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { NumericInput } from "@/shared/components/NumericInput";
import { useRealtimeTopics } from "@/shared/hooks/useRealtimeTopics";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import { confirmAction } from "@/shared/lib/ui/confirmStore";
import {
    AUTOMATION_CHANNELS,
    AUTOMATION_INFO,
    AUTOMATION_MAX_STEPS,
    AUTOMATION_PLANNED,
    afterLabel,
    type AutomationKey,
    type AutomationPreview,
    type AutomationRule,
    type AutomationStep,
    type Festival,
} from "@/modules/campaigns/lib/automation";
import CampaignsHeader from "./CampaignsHeader";

type Data = {
    rules: AutomationRule[];
    preview: AutomationPreview[];
    stats: Record<string, { sent: number; failed: number }>;
    coupons: { id: number; code: string | null; name: string }[];
    templates: { kind: string; name: string; body: string }[];
    emailTemplates: {
        kind: string;
        name: string;
        enabled: boolean;
        subject: string;
        body: string;
    }[];
    audiences: { id: number; name: string }[];
    limits: { from: number; until: number; weeklyCap: number; runLimit: number };
    canEdit: boolean;
};

const selectClass = "h-9 w-full rounded-md border bg-background px-3 text-sm";
const tabClass = (on: boolean) =>
    `flex w-full items-start justify-between gap-2 border-b px-3 py-2 text-left last:border-b-0 hover:bg-muted/60 ${on ? "bg-muted" : ""}`;

/** A short line under a rule's name in the list: its steps' channels. */
const stepsLine = (r: AutomationRule) =>
    r.steps.length ? r.steps.map((s) => AUTOMATION_CHANNELS.find((c) => c.value === s.channel)?.label.split(" (")[0]).join(" → ") : "No steps";

/**
 * Campaigns → Automations (owner, 2026-12-08/09): messages that send by
 * themselves. A list of rules on the left, each opening its own tab: On/Off and
 * steps (several messages per event, like due reminders), each step with its
 * wait, channel and words, and a dry run of the same check the job sends by.
 */
export default function CampaignsAutomations() {
    const [data, setData] = useState<Data | null>(null);
    const [failed, setFailed] = useState<string | null>(null);
    const [tab, setTab] = useState<string>("REVIEW_REQUEST");

    const load = useCallback(() => {
        axios
            .get<Data>("/api/campaigns/automations")
            .then((r) => {
                setData(r.data);
                setFailed(null);
            })
            .catch((e) => {
                const msg = extractApiError(e, "Failed to load automations");
                setFailed(msg);
                toast.error(msg);
            });
    }, []);
    useEffect(load, [load]);
    useRealtimeTopics(["settings"], load);

    const rule = data?.rules.find((r) => r.key === tab);
    const planned = AUTOMATION_PLANNED.find((p) => p.name === tab);

    return (
        <div className="space-y-4">
            <CampaignsHeader icon={Zap} title="Automations" description="Messages that send by themselves when something happens." />
            {data && (
                <p className="text-sm text-muted-foreground">
                    Safety for every rule: each step once per customer per event, offers opt-outs skipped, only between {data.limits.from}:00 and{" "}
                    {data.limits.until}:00, at most {data.limits.weeklyCap} automations per customer in 7 days (steps of one event count once), at most{" "}
                    {data.limits.runLimit} per step in one run.
                </p>
            )}
            {!data ? (
                failed ? (
                    <div className="flex items-center gap-3 text-sm text-destructive">
                        {failed}
                        <Button variant="outline" size="sm" onClick={load}>
                            Try again
                        </Button>
                    </div>
                ) : (
                    <p className="text-sm text-muted-foreground">Loading…</p>
                )
            ) : (
                <div className="grid gap-4 lg:h-[calc(100vh-14rem)] lg:grid-cols-[280px_1fr]">
                    <div className="h-fit max-h-full overflow-y-auto rounded-lg border" role="tablist">
                        <div className="border-b px-3 py-2 text-sm font-semibold">Rules</div>
                        {data.rules.map((r) => (
                            <button key={r.key} role="tab" aria-selected={tab === r.key} className={tabClass(tab === r.key)} onClick={() => setTab(r.key)}>
                                <span>
                                    <span className="block text-sm">{AUTOMATION_INFO[r.key].name}</span>
                                    <span className="block text-xs text-muted-foreground">{stepsLine(r)}</span>
                                </span>
                                <span className={`text-xs ${r.enabled ? "font-medium text-emerald-600" : "text-muted-foreground"}`}>
                                    {r.enabled ? "On" : "Off"}
                                </span>
                            </button>
                        ))}
                        {AUTOMATION_PLANNED.map((p) => (
                            <button key={p.name} role="tab" aria-selected={tab === p.name} className={tabClass(tab === p.name)} onClick={() => setTab(p.name)}>
                                <span>
                                    <span className="block text-sm">{p.name}</span>
                                    <span className="block text-xs text-muted-foreground">{p.when}</span>
                                </span>
                                <span className="text-xs text-muted-foreground">Soon</span>
                            </button>
                        ))}
                    </div>
                    {rule ? (
                        <div className="min-h-0 overflow-y-auto">
                            <RulePanel key={`${rule.key}:${rule.updatedAt ?? ""}`} rule={rule} data={data} onSaved={load} />
                        </div>
                    ) : planned ? (
                        <div className="h-fit rounded-lg border p-4 text-sm">
                            <div className="font-medium">{planned.name}</div>
                            <p className="text-muted-foreground">{planned.when}. Not built yet.</p>
                        </div>
                    ) : null}
                </div>
            )}
        </div>
    );
}

const newStep = (afterHours: number): AutomationStep => ({
    id: null,
    afterHours,
    channel: "PUSH",
    title: "",
    body: "",
    url: null,
    couponId: null,
    waTemplateKind: null,
    emailTemplateKind: null,
});

function RulePanel({ rule, data, onSaved }: { rule: AutomationRule; data: Data; onSaved: () => void }) {
    const info = AUTOMATION_INFO[rule.key];
    const [form, setForm] = useState(rule);
    const [busy, setBusy] = useState(false);
    const [sel, setSel] = useState(0);
    // A never-saved rule counts as changed, so its starting steps can be saved (and dry-run) as they are.
    const dirty = rule.updatedAt == null || JSON.stringify(form) !== JSON.stringify(rule);
    const ro = !data.canEdit || busy;

    const setStep = (i: number, patch: Partial<AutomationStep>) =>
        setForm((f) => ({
            ...f,
            steps: f.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)),
        }));
    const move = (i: number, by: number) =>
        setForm((f) => {
            const steps = [...f.steps];
            [steps[i], steps[i + by]] = [steps[i + by], steps[i]];
            return { ...f, steps };
        });

    const save = async (next: AutomationRule) => {
        if (next.enabled && !rule.enabled) {
            const now = data.preview.filter((p) => p.key === rule.key).reduce((n, p) => n + p.willSend, 0);
            const ok = await confirmAction({
                title: `Switch on "${info.name}"?`,
                body: `It will message customers by itself from the next run — about ${now} right now.`,
                confirmLabel: "Switch on",
                destructive: false,
            });
            if (!ok) return;
        }
        setBusy(true);
        try {
            await axios.put("/api/campaigns/automations", {
                key: next.key,
                enabled: next.enabled,
                audienceId: next.audienceId,
                festivals: next.festivals,
                steps: next.steps,
            });
            toast.success(next.enabled ? `${info.name} is on` : `${info.name} saved`);
            onSaved();
        } catch (e) {
            toast.error(extractApiError(e, "Failed to save"));
        } finally {
            setBusy(false);
        }
    };

    const picked = form.steps[Math.min(sel, form.steps.length - 1)];
    return (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="h-fit space-y-4 rounded-lg border p-4">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <div className="flex items-center gap-2 font-medium">
                            {info.name}
                            <Badge variant={rule.enabled ? "default" : "secondary"}>{rule.enabled ? "On" : "Off"}</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{info.when}</p>
                        <p className="text-xs text-muted-foreground">Each step&apos;s wait counts from {info.from}.</p>
                    </div>
                    <Switch checked={form.enabled} disabled={ro} onCheckedChange={(v) => save({ ...form, enabled: v })} />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                        <Label>Who (optional)</Label>
                        <select
                            className={selectClass}
                            value={form.audienceId ?? ""}
                            disabled={ro}
                            onChange={(e) =>
                                setForm((f) => ({
                                    ...f,
                                    audienceId: e.target.value ? Number(e.target.value) : null,
                                }))
                            }
                        >
                            <option value="">{rule.key === "FESTIVAL" ? "Every customer" : "Every customer the rule finds"}</option>
                            {data.audiences.map((a) => (
                                <option key={a.id} value={a.id}>
                                    Only audience: {a.name}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {rule.key === "FESTIVAL" && <FestivalList list={form.festivals} ro={ro} onChange={(festivals) => setForm((f) => ({ ...f, festivals }))} />}

                {form.steps.map((s, i) => (
                    <StepCard
                        key={s.id ?? `new-${i}`}
                        n={i + 1}
                        step={s}
                        ruleKey={rule.key}
                        data={data}
                        ro={ro}
                        onChange={(patch) => setStep(i, patch)}
                        onUp={i > 0 ? () => move(i, -1) : null}
                        onDown={i < form.steps.length - 1 ? () => move(i, 1) : null}
                        onRemove={() =>
                            setForm((f) => ({
                                ...f,
                                steps: f.steps.filter((_, j) => j !== i),
                            }))
                        }
                        active={picked === s}
                        onPick={() => setSel(i)}
                    />
                ))}
                {!form.steps.length && <p className="text-sm text-muted-foreground">No steps — add one.</p>}

                {dirty && <p className="text-xs text-muted-foreground">The dry runs use the saved rule — save to see your changes counted.</p>}
                {data.canEdit && (
                    <div className="sticky bottom-0 -mx-4 -mb-4 flex flex-wrap items-center justify-between gap-2 rounded-b-lg border-t bg-background px-4 py-3">
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={ro || form.steps.length >= AUTOMATION_MAX_STEPS}
                            onClick={() =>
                                setForm((f) => ({
                                    ...f,
                                    steps: [...f.steps, newStep((f.steps.at(-1)?.afterHours ?? 0) + 24)],
                                }))
                            }
                        >
                            <Plus className="mr-1 h-4 w-4" /> Add step
                        </Button>
                        <div className="flex gap-2">
                            <Button variant="outline" size="sm" disabled={!dirty || busy} onClick={() => setForm(rule)}>
                                Undo
                            </Button>
                            <Button size="sm" disabled={!dirty || busy} onClick={() => save(form)}>
                                Save
                            </Button>
                        </div>
                    </div>
                )}
            </div>
            <aside className="min-w-0 space-y-2 xl:sticky xl:top-0 xl:self-start">
                <p className="text-xs font-medium text-muted-foreground">
                    Preview
                    {picked ? ` · Step ${form.steps.indexOf(picked) + 1} · ${afterLabel(picked.afterHours)}` : ""}
                </p>
                {picked ? <StepPreview step={picked} ruleKey={rule.key} data={data} /> : <p className="text-sm text-muted-foreground">Add a step to see it.</p>}
                <p className="text-xs text-muted-foreground">Click a step to preview it. Sample customer: {SAMPLE.customer}.</p>
            </aside>
        </div>
    );
}

/** The sample words the preview fills in. */
const SAMPLE = {
    customer: "Rahul Sharma",
    item: "HP 805 Ink Cartridge",
    festival: "Diwali",
    shop: "Network Service",
    app: "the app link",
    link: "the shop link",
    cartLink: "the cart link",
};
const fillSample = (text: string) => text.replace(/\{(\w+)\}/g, (w, k: string) => SAMPLE[k as keyof typeof SAMPLE] ?? w);

/** How one step looks on the customer's side: a phone notification, a WhatsApp bubble or an email. */
function StepPreview({ step: s, ruleKey, data }: { step: AutomationStep; ruleKey: AutomationKey; data: Data }) {
    if (s.channel === "PUSH") {
        const coupon = data.coupons.find((c) => c.id === s.couponId)?.code ?? null;
        const body = fillSample(s.body);
        return (
            <div className="rounded-2xl bg-slate-800 p-3 shadow-inner">
                <div className="rounded-xl bg-white p-3 text-slate-900 shadow">
                    <div className="mb-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Bell size={11} /> {SAMPLE.shop} · now
                    </div>
                    <p className="text-sm font-semibold leading-snug">{fillSample(s.title) || "Title"}</p>
                    <p className="whitespace-pre-line text-[13px] leading-snug text-slate-700">
                        {body || "Your message shows here."}
                        {coupon && !body.toUpperCase().includes(coupon.toUpperCase())
                            ? `\nCode: ${coupon}`
                            : ""}
                    </p>
                </div>
                {s.url && <p className="mt-2 truncate text-[11px] text-slate-300">Opens {s.url}</p>}
            </div>
        );
    }
    if (s.channel === "WHATSAPP") {
        const t = data.templates.find((x) => x.kind === s.waTemplateKind);
        return (
            <div className="rounded-2xl bg-[#e5ddd5] p-4 dark:bg-[#0b141a]">
                <div className="max-w-[90%] whitespace-pre-wrap rounded-lg rounded-tl-none bg-white p-3 text-sm shadow-sm dark:bg-[#202c33]">
                    {t ? fillSample(t.body) : <span className="text-muted-foreground">Pick a template to see the message.</span>}
                </div>
            </div>
        );
    }
    const t = data.emailTemplates.find((x) => x.kind === s.emailTemplateKind);
    return (
        <div className="overflow-hidden rounded-xl border bg-white text-slate-900 shadow-sm">
            <div className="flex items-center gap-1.5 border-b bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                <Mail size={11} /> {SAMPLE.shop}
            </div>
            {t ? (
                <div className="space-y-2 p-3">
                    <p className="text-sm font-semibold">{fillSample(t.subject)}</p>
                    <p className="whitespace-pre-wrap text-[13px] leading-snug text-slate-700">
                        {fillSample(ruleKey === "ABANDONED_CART" ? t.body.replace("{items}", "1 × HP 805 Ink Cartridge").replace("{total}", "1,050") : t.body)}
                    </p>
                    {!t.enabled && <p className="text-[11px] text-amber-600">This email template is switched off — nothing goes until it is on.</p>}
                </div>
            ) : (
                <p className="p-3 text-sm text-slate-500">Pick an email template to see it.</p>
            )}
        </div>
    );
}

function StepCard(p: {
    n: number;
    step: AutomationStep;
    ruleKey: AutomationKey;
    data: Data;
    ro: boolean;
    onChange: (patch: Partial<AutomationStep>) => void;
    onUp: (() => void) | null;
    onDown: (() => void) | null;
    onRemove: () => void;
    active: boolean;
    onPick: () => void;
}) {
    const { step: s, data, ro } = p;
    const info = AUTOMATION_INFO[p.ruleKey];
    const preview = s.id != null ? data.preview.find((x) => x.key === p.ruleKey && x.stepId === s.id) : null;
    const stats = s.id != null ? data.stats[s.id] : undefined;
    const sign = s.afterHours < 0 ? -1 : 1;
    const abs = Math.abs(s.afterHours);
    const days = Math.floor(abs / 24);
    const hours = abs % 24;
    const setWait = (d: number, h: number, sg = sign) => p.onChange({ afterHours: sg * (d * 24 + h) });
    const email = data.emailTemplates.find((t) => t.kind === s.emailTemplateKind);

    return (
        <div
            className={`space-y-3 rounded-md border p-3 ${p.active ? "border-primary/60 bg-primary/5" : "bg-muted/20"}`}
            onFocusCapture={p.onPick}
            onClick={p.onPick}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-medium">
                    Step {p.n} · {afterLabel(s.afterHours)}
                </div>
                {!ro && (
                    <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7" disabled={!p.onUp} onClick={() => p.onUp?.()} aria-label="Move up">
                            <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" disabled={!p.onDown} onClick={() => p.onDown?.()} aria-label="Move down">
                            <ArrowDown className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={p.onRemove} aria-label="Remove step">
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </div>
                )}
            </div>

            <div className={`grid gap-3 ${info.before ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
                <div className="space-y-1">
                    <Label>Wait (days)</Label>
                    <NumericInput value={days} disabled={ro} min={0} max={120} onValueChange={(v) => setWait(Number(v) || 0, hours)} />
                </div>
                <div className="space-y-1">
                    <Label>+ hours</Label>
                    <NumericInput value={hours} disabled={ro} min={0} max={23} onValueChange={(v) => setWait(days, Math.min(23, Number(v) || 0))} />
                </div>
                {info.before && (
                    <div className="space-y-1">
                        <Label>When</Label>
                        <select className={selectClass} value={sign} disabled={ro} onChange={(e) => setWait(days, hours, Number(e.target.value))}>
                            <option value={-1}>Before</option>
                            <option value={1}>After</option>
                        </select>
                    </div>
                )}
                <div className="space-y-1">
                    <Label>Channel</Label>
                    <select
                        className={selectClass}
                        value={s.channel}
                        disabled={ro}
                        onChange={(e) =>
                            p.onChange({
                                channel: e.target.value as AutomationStep["channel"],
                            })
                        }
                    >
                        {AUTOMATION_CHANNELS.map((c) => (
                            <option key={c.value} value={c.value}>
                                {c.label}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            {s.channel === "WHATSAPP" && (
                <>
                    <select
                        className={selectClass}
                        value={s.waTemplateKind ?? ""}
                        disabled={ro}
                        onChange={(e) => p.onChange({ waTemplateKind: e.target.value || null })}
                    >
                        <option value="">Pick a WhatsApp marketing template</option>
                        {data.templates.map((t) => (
                            <option key={t.kind} value={t.kind}>
                                {t.name}
                            </option>
                        ))}
                    </select>
                    <p className="whitespace-pre-wrap rounded-md bg-muted p-2 text-xs">
                        {data.templates.find((t) => t.kind === s.waTemplateKind)?.body ??
                            (data.templates.length
                                ? "Pick a template to see its words."
                                : "No approved WhatsApp marketing template yet — make one under WhatsApp templates.")}
                    </p>
                </>
            )}

            {s.channel === "EMAIL" && (
                <>
                    <select
                        className={selectClass}
                        value={s.emailTemplateKind ?? ""}
                        disabled={ro}
                        onChange={(e) => p.onChange({ emailTemplateKind: e.target.value || null })}
                    >
                        <option value="">Pick an email template</option>
                        {data.emailTemplates.map((t) => (
                            <option key={t.kind} value={t.kind}>
                                {t.name}
                                {t.enabled ? "" : " (switched off)"}
                            </option>
                        ))}
                    </select>
                    <p className="text-xs text-muted-foreground">
                        {email ? `Subject: ${email.subject}. ` : ""}Words are edited on the email templates page.
                        {p.ruleKey === "ABANDONED_CART" && " The cart's items, total and link fill in by themselves."} Only customers with a verified email get
                        it.
                    </p>
                </>
            )}

            {s.channel === "PUSH" && (
                <>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                            <Label>Title</Label>
                            <Input value={s.title} disabled={ro} maxLength={120} onChange={(e) => p.onChange({ title: e.target.value })} />
                        </div>
                        <div className="space-y-1">
                            <Label>Coupon (optional)</Label>
                            <select
                                className={selectClass}
                                value={s.couponId ?? ""}
                                disabled={ro}
                                onChange={(e) =>
                                    p.onChange({
                                        couponId: e.target.value ? Number(e.target.value) : null,
                                    })
                                }
                            >
                                <option value="">No coupon</option>
                                {data.coupons.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.code} — {c.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div className="space-y-1">
                        <Label>Message</Label>
                        <Textarea value={s.body} disabled={ro} rows={2} maxLength={1000} onChange={(e) => p.onChange({ body: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                        <Label>{info.urlLabel}</Label>
                        <Input
                            value={s.url ?? ""}
                            disabled={ro}
                            maxLength={500}
                            placeholder={p.ruleKey === "REVIEW_REQUEST" ? "https://g.page/r/…/review" : "/shop"}
                            onChange={(e) => p.onChange({ url: e.target.value || null })}
                        />
                    </div>
                </>
            )}

            <div className="rounded-md border border-dashed p-2 text-xs">
                <div className="font-medium">Who gets this step now (dry run — nothing is sent)</div>
                {preview ? (
                    <>
                        <div>
                            {preview.willSend} would get it · {preview.matched} due · {preview.alreadySent} already got it · {preview.optedOut} opted out ·{" "}
                            {preview.capped} weekly cap · {preview.unreachable}{" "}
                            {s.channel === "WHATSAPP" ? "no phone" : s.channel === "EMAIL" ? "no verified email" : "not on the app"}
                        </div>
                        {preview.sample.length > 0 && <div className="text-muted-foreground">e.g. {preview.sample.join(", ")}</div>}
                        {preview.blocked && <div className="text-amber-600">Not sending: {preview.blocked}</div>}
                    </>
                ) : (
                    <div className="text-muted-foreground">Save to see who it would reach.</div>
                )}
                {stats && (
                    <div className="text-muted-foreground">
                        Last 30 days: {stats.sent} sent
                        {stats.failed ? `, ${stats.failed} failed` : ""}
                    </div>
                )}
            </div>
        </div>
    );
}

/** Festival greeting's list: a name and an India date per festival, typed in each year. */
function FestivalList({ list, ro, onChange }: { list: Festival[]; ro: boolean; onChange: (l: Festival[]) => void }) {
    const set = (i: number, patch: Partial<Festival>) => onChange(list.map((f, j) => (j === i ? { ...f, ...patch } : f)));
    const today = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Kolkata",
    });
    return (
        <div className="space-y-2 rounded-md border p-3">
            <div className="text-sm font-medium">Festivals</div>
            {!list.length && <p className="text-xs text-muted-foreground">No festivals yet — add the coming ones with their dates.</p>}
            {list.map((f, i) => (
                <div key={i} className="flex items-center gap-2">
                    <Input
                        className="flex-1"
                        value={f.name}
                        disabled={ro}
                        maxLength={60}
                        placeholder="Diwali"
                        onChange={(e) => set(i, { name: e.target.value })}
                    />
                    <Input className="w-44" type="date" value={f.date} disabled={ro} onChange={(e) => set(i, { date: e.target.value })} />
                    <span className="w-12 text-xs text-muted-foreground">{f.date && f.date < today ? "Past" : ""}</span>
                    {!ro && (
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => onChange(list.filter((_, j) => j !== i))}
                            aria-label="Remove festival"
                        >
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    )}
                </div>
            ))}
            {!ro && (
                <Button variant="outline" size="sm" onClick={() => onChange([...list, { name: "", date: today }])}>
                    <Plus className="mr-1 h-4 w-4" /> Add festival
                </Button>
            )}
        </div>
    );
}
