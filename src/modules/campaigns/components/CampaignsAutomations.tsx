"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useRealtimeTopics } from "@/shared/hooks/useRealtimeTopics";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import { confirmAction } from "@/shared/lib/ui/confirmStore";
import { AUTOMATION_INFO, type AutomationPreview, type AutomationRule } from "@/modules/campaigns/lib/automation";
import CampaignsHeader from "./CampaignsHeader";

type Data = {
    rules: AutomationRule[];
    preview: AutomationPreview[];
    stats: Record<string, { sent: number; failed: number }>;
    coupons: { id: number; code: string | null; name: string }[];
    templates: { kind: string; name: string; body: string }[];
    limits: { from: number; until: number; weeklyCap: number; runLimit: number };
    canEdit: boolean;
};

const selectClass = "h-9 w-full rounded-md border bg-background px-3 text-sm";

/**
 * Campaigns → Automations (owner, 2026-12-08): messages that send by
 * themselves. Each rule has On/Off, a channel and its words; "Who gets it now"
 * is a dry run of the same check the communications job sends by.
 */
export default function CampaignsAutomations() {
    const [data, setData] = useState<Data | null>(null);
    const [failed, setFailed] = useState<string | null>(null);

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

    return (
        <div className="space-y-4">
            <CampaignsHeader icon={Zap} title="Automations" description="Messages that send by themselves when something happens." />
            {data && (
                <p className="text-sm text-muted-foreground">
                    Safety for every rule: once per customer per event, offers opt-outs skipped, only between {data.limits.from}:00 and {data.limits.until}:00, at most{" "}
                    {data.limits.weeklyCap} automatic messages per customer in 7 days, at most {data.limits.runLimit} per rule in one run.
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
                <div className="grid gap-4 lg:grid-cols-2">
                    {data.rules.map((r) => (
                        <RuleCard key={`${r.key}:${r.updatedAt ?? ""}`} rule={r} data={data} onSaved={load} />
                    ))}
                </div>
            )}
        </div>
    );
}

function RuleCard({ rule, data, onSaved }: { rule: AutomationRule; data: Data; onSaved: () => void }) {
    const info = AUTOMATION_INFO[rule.key];
    const [form, setForm] = useState(rule);
    const [busy, setBusy] = useState(false);
    const preview = data.preview.find((p) => p.key === rule.key);
    const stats = data.stats[rule.key];
    const dirty = JSON.stringify(form) !== JSON.stringify(rule);
    const set = <K extends keyof AutomationRule>(k: K, v: AutomationRule[K]) => setForm((f) => ({ ...f, [k]: v }));

    const save = async (next: AutomationRule) => {
        if (next.enabled && !rule.enabled) {
            const ok = await confirmAction({
                title: `Switch on "${info.name}"?`,
                body: `It will message customers by itself from the next run${preview ? ` — about ${preview.willSend} right now` : ""}.`,
                confirmLabel: "Switch on",
                destructive: false,
            });
            if (!ok) return;
        }
        setBusy(true);
        try {
            const { updatedAt: _u, ...body } = next;
            void _u;
            await axios.put("/api/campaigns/automations", body);
            toast.success(next.enabled ? `${info.name} is on` : `${info.name} saved`);
            onSaved();
        } catch (e) {
            toast.error(extractApiError(e, "Failed to save"));
        } finally {
            setBusy(false);
        }
    };

    const ro = !data.canEdit || busy;
    return (
        <div className="space-y-3 rounded-lg border p-4">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <div className="flex items-center gap-2 font-medium">
                        {info.name}
                        <Badge variant={rule.enabled ? "default" : "secondary"}>{rule.enabled ? "On" : "Off"}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{info.when}</p>
                </div>
                <Switch checked={form.enabled} disabled={ro} onCheckedChange={(v) => save({ ...form, enabled: v })} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                    <Label>Channel</Label>
                    <select className={selectClass} value={form.channel} disabled={ro} onChange={(e) => set("channel", e.target.value as AutomationRule["channel"])}>
                        <option value="PUSH">App notification</option>
                        <option value="WHATSAPP">WhatsApp (approved template)</option>
                    </select>
                </div>
                {form.channel === "WHATSAPP" ? (
                    <div className="space-y-1">
                        <Label>Template</Label>
                        <select className={selectClass} value={form.waTemplateKind ?? ""} disabled={ro} onChange={(e) => set("waTemplateKind", e.target.value || null)}>
                            <option value="">Pick a marketing template</option>
                            {data.templates.map((t) => (
                                <option key={t.kind} value={t.kind}>
                                    {t.name}
                                </option>
                            ))}
                        </select>
                    </div>
                ) : (
                    info.coupon && (
                        <div className="space-y-1">
                            <Label>Coupon (optional)</Label>
                            <select className={selectClass} value={form.couponId ?? ""} disabled={ro} onChange={(e) => set("couponId", e.target.value ? Number(e.target.value) : null)}>
                                <option value="">No coupon</option>
                                {data.coupons.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.code} — {c.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )
                )}
            </div>

            {form.channel === "WHATSAPP" ? (
                <p className="whitespace-pre-wrap rounded-md bg-muted p-2 text-xs">
                    {data.templates.find((t) => t.kind === form.waTemplateKind)?.body ??
                        (data.templates.length ? "Pick a template to see its words." : "No approved WhatsApp marketing template yet — make one under WhatsApp templates.")}
                </p>
            ) : (
                <>
                    <div className="space-y-1">
                        <Label>Title</Label>
                        <Input value={form.title} disabled={ro} maxLength={120} onChange={(e) => set("title", e.target.value)} />
                    </div>
                    <div className="space-y-1">
                        <Label>Message</Label>
                        <Textarea value={form.body} disabled={ro} rows={3} maxLength={1000} onChange={(e) => set("body", e.target.value)} />
                    </div>
                    <div className="space-y-1">
                        <Label>{info.urlLabel}</Label>
                        <Input value={form.url ?? ""} disabled={ro} maxLength={500} placeholder={rule.key === "REVIEW_REQUEST" ? "https://g.page/r/…/review" : "/shop"} onChange={(e) => set("url", e.target.value || null)} />
                    </div>
                </>
            )}

            <div className="rounded-md border border-dashed p-2 text-xs">
                <div className="font-medium">Who gets it now (dry run — nothing is sent)</div>
                {preview ? (
                    <>
                        <div>
                            {preview.willSend} would get it · {preview.matched} matched · {preview.alreadySent} already got it · {preview.optedOut} opted out · {preview.capped} weekly cap ·{" "}
                            {preview.unreachable} {form.channel === "WHATSAPP" ? "no phone" : "not on the app"}
                        </div>
                        {preview.sample.length > 0 && <div className="text-muted-foreground">e.g. {preview.sample.join(", ")}</div>}
                        {preview.blocked && <div className="text-amber-600">Not sending: {preview.blocked}</div>}
                    </>
                ) : (
                    <div>—</div>
                )}
                {stats && (
                    <div className="text-muted-foreground">
                        Last 30 days: {stats.sent} sent{stats.failed ? `, ${stats.failed} failed` : ""}
                    </div>
                )}
                {dirty && <div className="text-muted-foreground">The dry run uses the saved rule — save to see your changes counted.</div>}
            </div>

            {data.canEdit && (
                <div className="flex justify-end gap-2">
                    <Button variant="outline" size="sm" disabled={!dirty || busy} onClick={() => setForm(rule)}>
                        Undo
                    </Button>
                    <Button size="sm" disabled={!dirty || busy} onClick={() => save(form)}>
                        Save
                    </Button>
                </div>
            )}
        </div>
    );
}
