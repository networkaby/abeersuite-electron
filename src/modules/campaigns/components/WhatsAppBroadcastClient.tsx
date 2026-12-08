"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import axios from "axios";
import { toast } from "sonner";
import { CalendarClock, Plus, RadioTower, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useRealtimeTopics } from "@/shared/hooks/useRealtimeTopics";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import { confirmAction } from "@/shared/lib/ui/confirmStore";
import { formatDate } from "@/shared/lib/format/formatDate";
import { scheduleTimeError, toLocalInput } from "@/modules/campaigns/lib/campaign";
import type { WaBroadcastCount, WaBroadcastRow, WaMarketingTemplate } from "@/modules/campaigns/lib/waBroadcast";
import CampaignsHeader from "./CampaignsHeader";

type Data = {
    broadcasts: WaBroadcastRow[];
    templates: WaMarketingTemplate[];
    audiences: { id: number; name: string }[];
    ready: boolean;
    rate: number;
    canSend: boolean;
};
type Form = { name: string; waTemplateKind: string; audienceId: number | null; skipAppUsers: boolean };

const blank = (templates: WaMarketingTemplate[]): Form => ({ name: "", waTemplateKind: templates[0]?.kind ?? "", audienceId: null, skipAppUsers: true });
const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const selectClass = "h-9 w-full rounded-md border bg-background px-3 text-sm";

/** The page's sample customer — the preview fills the template with this. */
const SAMPLE = { customer: "Rahul Sharma", shop: "Network Service", app: "the app link" };
const fill = (body: string) => body.replace(/\{(\w+)\}/g, (w, k: string) => SAMPLE[k as keyof typeof SAMPLE] ?? w);

/**
 * WhatsApp Broadcast — an offer to many customers on WhatsApp (owner,
 * 2026-12-08). Only an approved MARKETING template can be sent; customers who
 * wrote to us in the last 24 hours get the same words free as plain text. The
 * cost is shown before Send. List / Compose like App Notifications.
 */
export default function WhatsAppBroadcastClient() {
    const [data, setData] = useState<Data | null>(null);
    const [tab, setTab] = useState<"list" | "compose">("list");
    const [editing, setEditing] = useState<WaBroadcastRow | null>(null);
    const [form, setForm] = useState<Form>(blank([]));
    const [count, setCount] = useState<WaBroadcastCount | null>(null);
    const [busy, setBusy] = useState<null | "save" | "send" | "delete" | "schedule">(null);
    const [when, setWhen] = useState("");

    const load = useCallback(() => {
        axios
            .get<Data>("/api/campaigns/whatsapp")
            .then((r) => setData(r.data))
            .catch((e) => toast.error(extractApiError(e, "Failed to load WhatsApp broadcasts")));
    }, []);
    useEffect(load, [load]);
    useRealtimeTopics(["settings"], load);

    const compose = (row: WaBroadcastRow | null) => {
        setEditing(row);
        setForm(
            row
                ? { name: row.name, waTemplateKind: row.waTemplateKind ?? "", audienceId: row.audienceId, skipAppUsers: row.skipAppUsers }
                : blank(data?.templates ?? []),
        );
        setWhen(toLocalInput(row?.scheduledAt ?? null));
        setTab("compose");
    };

    // Who it would reach, recounted when the audience or the app choice changes.
    const sent = editing?.status === "SENT";
    const scheduled = editing?.status === "SCHEDULED";
    const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
    useEffect(() => {
        if (tab !== "compose" || sent) return;
        let live = true;
        const q = new URLSearchParams({ skipApp: form.skipAppUsers ? "1" : "0", ...(form.audienceId ? { audienceId: String(form.audienceId) } : {}) });
        axios
            .get<WaBroadcastCount>(`/api/campaigns/whatsapp/count?${q}`)
            .then((r) => live && setCount(r.data))
            .catch((e) => live && toast.error(extractApiError(e, "Could not count the customers")));
        return () => {
            live = false;
            setCount(null);
        };
    }, [tab, sent, form.audienceId, form.skipAppUsers]);

    const template = useMemo(() => data?.templates.find((t) => t.kind === form.waTemplateKind) ?? null, [data, form.waTemplateKind]);
    const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

    async function save(): Promise<WaBroadcastRow | null> {
        setBusy("save");
        try {
            const { data: row } = editing
                ? await axios.patch<WaBroadcastRow>(`/api/campaigns/whatsapp/${editing.id}`, form)
                : await axios.post<WaBroadcastRow>("/api/campaigns/whatsapp", form);
            setEditing(row);
            toast.success("Broadcast saved");
            load();
            return row;
        } catch (e) {
            toast.error(extractApiError(e, "Failed to save the broadcast"));
            return null;
        } finally {
            setBusy(null);
        }
    }

    async function sendNow() {
        if (!count) return;
        const ok = await confirmAction({
            title: `Send "${form.name}" on WhatsApp?`,
            body: `${count.paid + count.free} customers: ${count.free} free (wrote in the last 24 hours), ${count.paid} paid — about ${rupees(count.cost)}. It cannot be taken back.`,
            confirmLabel: "Send",
        });
        if (!ok) return;
        const row = await save();
        if (!row) return;
        setBusy("send");
        try {
            await axios.post(`/api/campaigns/whatsapp/${row.id}/send`);
            toast.success("Sending — results fill in as messages are delivered");
            setTab("list");
            load();
        } catch (e) {
            toast.error(extractApiError(e, "Failed to send the broadcast"));
        } finally {
            setBusy(null);
        }
    }

    /** Saves the latest choices, then puts it on the schedule (or moves its time). */
    async function schedule() {
        const at = new Date(when);
        const bad = scheduleTimeError(at);
        if (bad) return void toast.error(bad);
        if (
            count &&
            !(await confirmAction({
                title: `Schedule "${form.name}" for ${fmt(at.toISOString())}?`,
                body: `Right now that is ${count.free + count.paid} customers, about ${rupees(count.cost)}. The list is worked out again at sending time, so it may differ a little.`,
                confirmLabel: "Schedule",
            }))
        )
            return;
        const row = await save();
        if (!row) return;
        setBusy("schedule");
        try {
            const { data: next } = await axios.post<WaBroadcastRow>(`/api/campaigns/whatsapp/${row.id}/schedule`, { at: at.toISOString() });
            setEditing(next);
            toast.success(`Scheduled for ${fmt(at.toISOString())}`);
            load();
        } catch (e) {
            toast.error(extractApiError(e, "Failed to schedule the broadcast"));
        } finally {
            setBusy(null);
        }
    }

    async function unschedule() {
        if (!editing) return;
        setBusy("schedule");
        try {
            const { data: next } = await axios.post<WaBroadcastRow>(`/api/campaigns/whatsapp/${editing.id}/schedule`, { at: null });
            setEditing(next);
            setWhen("");
            toast.success("Taken off the schedule");
            load();
        } catch (e) {
            toast.error(extractApiError(e, "Failed to cancel the schedule"));
        } finally {
            setBusy(null);
        }
    }

    async function remove() {
        if (!editing || !(await confirmAction({ title: `Delete "${editing.name}"?`, body: "This cannot be undone.", confirmLabel: "Delete" }))) return;
        setBusy("delete");
        try {
            await axios.delete(`/api/campaigns/whatsapp/${editing.id}`);
            toast.success("Broadcast deleted");
            setTab("list");
            load();
        } catch (e) {
            toast.error(extractApiError(e, "Failed to delete the broadcast"));
        } finally {
            setBusy(null);
        }
    }

    const noTemplates = data && data.templates.length === 0;
    const canSave = !!form.name.trim() && !!template && !sent && busy === null;

    return (
        <ScrollArea className="h-full" type="always">
            <div className="mx-auto max-w-7xl space-y-5 px-6 pt-4 pb-10">
                <CampaignsHeader
                    icon={RadioTower}
                    title="WhatsApp Broadcast"
                    description="An offer to many customers on WhatsApp. Meta allows it only with an approved marketing template and charges per message — except customers who wrote to us in the last 24 hours, who get it free. Customers who said STOP are always left out."
                    actions={
                        <div className="flex items-center gap-2">
                            <div className="inline-flex rounded-lg border p-0.5">
                                {(["list", "compose"] as const).map((t) => (
                                    <Button
                                        key={t}
                                        size="sm"
                                        variant={tab === t ? "default" : "ghost"}
                                        aria-pressed={tab === t}
                                        onClick={() => (t === "compose" && !editing ? compose(null) : setTab(t))}
                                    >
                                        {t === "list" ? `List${data ? ` · ${data.broadcasts.length}` : ""}` : "Compose"}
                                    </Button>
                                ))}
                            </div>
                            <Button size="sm" variant="outline" onClick={() => compose(null)}>
                                <Plus className="mr-1.5 h-4 w-4" />
                                New broadcast
                            </Button>
                        </div>
                    }
                />

                {data && !data.ready && (
                    <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                        WhatsApp is not set up on this server — App Settings → WhatsApp numbers: switch one to “Use for bills”.
                    </p>
                )}
                {noTemplates && (
                    <div className="rounded-lg border px-4 py-3 text-sm">
                        <p className="font-medium">No approved offer template yet</p>
                        <p className="text-muted-foreground">
                            Make one in{" "}
                            <Link href="/office/settings/whatsapp-templates" className="text-primary hover:underline">
                                Settings → WhatsApp templates
                            </Link>
                            : add a custom template, switch on <b>Offer (marketing)</b> and <b>Send on WhatsApp</b>, then Send for approval. Meta usually
                            answers within a day.
                        </p>
                    </div>
                )}

                {tab === "list" && (
                    <div className="rounded-xl border">
                        {!data ? (
                            <p className="p-6 text-sm text-muted-foreground">Loading…</p>
                        ) : data.broadcasts.length === 0 ? (
                            <p className="p-6 text-sm text-muted-foreground">No WhatsApp broadcasts yet.</p>
                        ) : (
                            <div className="divide-y">
                                {data.broadcasts.map((b) => (
                                    <button
                                        key={b.id}
                                        type="button"
                                        onClick={() => compose(b)}
                                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/50"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium">{b.name}</p>
                                            <p className="text-xs text-muted-foreground">
                                                {b.sentAt
                                                    ? `Sent ${formatDate(b.sentAt)}`
                                                    : b.status === "SCHEDULED" && b.scheduledAt
                                                      ? `Goes ${fmt(b.scheduledAt)}`
                                                      : `Saved ${formatDate(b.createdAt)}`}
                                                {b.createdBy ? ` · ${b.createdBy.name}` : ""}
                                            </p>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-3">
                                            {b.stats && (
                                                <span className="text-xs text-muted-foreground">
                                                    {b.stats.messaged} sent ({b.stats.free} free) · {b.stats.delivered} delivered · {b.stats.read} read
                                                    {b.stats.failed ? ` · ${b.stats.failed} failed` : ""}
                                                </span>
                                            )}
                                            <Badge variant="secondary">{b.status === "SENT" ? "Sent" : b.status === "SCHEDULED" ? "Scheduled" : "Draft"}</Badge>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {tab === "compose" && data && (
                    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
                        <div className="min-w-0 space-y-5">
                            <section className="space-y-4 rounded-xl border p-5">
                                <div>
                                    <h2 className="text-lg font-semibold">{editing ? editing.name : "New WhatsApp broadcast"}</h2>
                                    <p className="text-sm text-muted-foreground">
                                        {sent
                                            ? "This broadcast was sent and is kept as history."
                                            : "Pick an approved offer template and who gets it. Save as a draft or send now."}
                                    </p>
                                </div>
                                <fieldset disabled={sent} className="min-w-0 space-y-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="wab-name">Name (staff only)</Label>
                                        <Input
                                            id="wab-name"
                                            value={form.name}
                                            maxLength={120}
                                            placeholder="Diwali offer 2026"
                                            onChange={(e) => set("name", e.target.value)}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="wab-template">Template</Label>
                                        <select
                                            id="wab-template"
                                            className={selectClass}
                                            value={form.waTemplateKind}
                                            onChange={(e) => set("waTemplateKind", e.target.value)}
                                        >
                                            {!template && <option value="">{noTemplates ? "No approved offer template" : "Pick a template"}</option>}
                                            {data.templates.map((t) => (
                                                <option key={t.kind} value={t.kind}>
                                                    {t.name}
                                                </option>
                                            ))}
                                        </select>
                                        <p className="text-xs text-muted-foreground">
                                            Only approved marketing templates are listed. Wording is changed in Settings → WhatsApp templates, and needs
                                            Meta&apos;s approval again.
                                        </p>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="wab-audience">Send to</Label>
                                        <select
                                            id="wab-audience"
                                            className={selectClass}
                                            value={form.audienceId ?? ""}
                                            onChange={(e) => set("audienceId", Number(e.target.value) || null)}
                                        >
                                            <option value="">All customers with a phone</option>
                                            {data.audiences.map((a) => (
                                                <option key={a.id} value={a.id}>
                                                    {a.name}
                                                </option>
                                            ))}
                                        </select>
                                        <p className="text-xs text-muted-foreground">
                                            Build a smaller list in Campaigns → Audiences — fewer, better-aimed messages cost less.
                                        </p>
                                    </div>
                                    <label className="flex items-start gap-2 text-sm">
                                        <Checkbox checked={form.skipAppUsers} onCheckedChange={(v) => set("skipAppUsers", v === true)} className="mt-0.5" />
                                        <span>
                                            Leave out customers who have the app
                                            <span className="block text-xs text-muted-foreground">Send them an App Notification instead — it is free.</span>
                                        </span>
                                    </label>
                                </fieldset>
                            </section>

                            {!sent && (
                                <section className="grid gap-3 rounded-xl border p-5 sm:grid-cols-4">
                                    {[
                                        ["Free", count?.free, "wrote in 24 hours"],
                                        ["Paid", count?.paid, `× ${rupees(data.rate)}`],
                                        ["Cost", count ? rupees(count.cost) : undefined, "estimate"],
                                        [
                                            "Left out",
                                            count ? count.optedOut + count.onApp : undefined,
                                            count ? `${count.optedOut} STOP · ${count.onApp} on app` : "",
                                        ],
                                    ].map(([label, value, note]) => (
                                        <div key={label as string}>
                                            <p className="text-xs text-muted-foreground">{label}</p>
                                            <p className="text-xl font-semibold">{value ?? "…"}</p>
                                            <p className="text-xs text-muted-foreground">{note}</p>
                                        </div>
                                    ))}
                                </section>
                            )}
                            {!sent && (
                                <section className="space-y-1.5 rounded-xl border p-5">
                                    <Label htmlFor="wab-when">Schedule for (optional)</Label>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Input id="wab-when" type="datetime-local" className="w-auto" value={when} onChange={(e) => setWhen(e.target.value)} />
                                        <Button type="button" variant="outline" onClick={schedule} disabled={!canSave || !data.canSend || !when}>
                                            <CalendarClock className="mr-1.5 h-4 w-4" /> {scheduled ? "Move to this time" : "Schedule"}
                                        </Button>
                                        {scheduled && (
                                            <Button type="button" variant="ghost" onClick={unschedule} disabled={busy !== null || !data.canSend}>
                                                Cancel schedule
                                            </Button>
                                        )}
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        {scheduled && editing?.scheduledAt ? `Scheduled for ${fmt(editing.scheduledAt)} — edits keep the time. ` : ""}
                                        Goes out at the first half-hourly run on or after this time, between 8:00 am and 8:00 pm. Customers and cost are worked
                                        out again then.
                                    </p>
                                </section>
                            )}
                            {sent && editing?.stats && (
                                <section className="rounded-xl border p-5 text-sm">
                                    {editing.stats.messaged} sent ({editing.stats.free} free) · {editing.stats.delivered} delivered · {editing.stats.read} read
                                    {editing.stats.failed ? ` · ${editing.stats.failed} failed` : ""}
                                </section>
                            )}

                            {!sent && (
                                <div className="sticky bottom-0 flex items-center justify-between gap-2 rounded-xl border bg-background/95 p-3 backdrop-blur">
                                    <div>
                                        {editing && (
                                            <Button variant="ghost" size="sm" onClick={remove} disabled={busy !== null}>
                                                <Trash2 className="mr-1.5 h-4 w-4" />
                                                Delete
                                            </Button>
                                        )}
                                    </div>
                                    <div className="flex gap-2">
                                        <Button variant="outline" onClick={() => void save()} disabled={!canSave}>
                                            Save
                                        </Button>
                                        {data.canSend && (
                                            <Button onClick={sendNow} disabled={!canSave || !data.ready || !count || count.free + count.paid === 0}>
                                                <Send className="mr-1.5 h-4 w-4" />
                                                Send now
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        <aside className="xl:sticky xl:top-4 xl:self-start">
                            <p className="mb-2 text-xs font-medium text-muted-foreground">Preview</p>
                            <div className="rounded-2xl bg-[#e5ddd5] p-4 dark:bg-[#0b141a]">
                                <div className="max-w-[90%] rounded-lg rounded-tl-none bg-white p-3 text-sm whitespace-pre-wrap shadow-sm dark:bg-[#202c33]">
                                    {template ? fill(template.body) : <span className="text-muted-foreground">Pick a template to see the message.</span>}
                                    {template?.appButton && <div className="mt-2 border-t pt-2 text-center text-sky-600">{template.appButton}</div>}
                                </div>
                            </div>
                        </aside>
                    </div>
                )}
            </div>
        </ScrollArea>
    );
}
