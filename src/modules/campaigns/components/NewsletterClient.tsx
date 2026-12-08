"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { CalendarClock, MailCheck, Newspaper, Plus, Send, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useRealtimeTopics } from "@/shared/hooks/useRealtimeTopics";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import { confirmAction } from "@/shared/lib/ui/confirmStore";
import { formatDate } from "@/shared/lib/format/formatDate";
import { formatRupees } from "@/shared/lib/format/moneyInr";
import { EMAIL_BODY_MAX, EMAIL_SUBJECT_MAX } from "@/shared/lib/email/emailTemplates";
import { NEWSLETTER_MAX_PRODUCTS } from "@/shared/lib/constants/campaigns";
import { scheduleTimeError, toLocalInput } from "@/modules/campaigns/lib/campaign";
import type { PostProduct } from "@/modules/campaigns/lib/post";
import { NEWSLETTER_DEFAULT_BODY, type NewsletterCount, type NewsletterRow } from "@/modules/campaigns/lib/newsletter";
import CampaignsHeader from "./CampaignsHeader";
import PostProductPicker, { loadPostProducts } from "./PostProductPicker";

type Data = { newsletters: NewsletterRow[]; audiences: { id: number; name: string }[]; ready: boolean; dailyCap: number; canSend: boolean };
type Form = { name: string; subject: string; body: string; url: string; productIds: number[]; audienceId: number | null };

const blank = (): Form => ({ name: "", subject: "", body: NEWSLETTER_DEFAULT_BODY, url: "", productIds: [], audienceId: null });
const selectClass = "h-9 w-full rounded-md border bg-background px-3 text-sm";
const SAMPLE = { customer: "Rahul Sharma", shop: "Network Service" };
const fill = (t: string) => t.replace(/\{(\w+)\}/g, (w, k: string) => SAMPLE[k as keyof typeof SAMPLE] ?? w);
const TEST_TO_KEY = "newsletter:test-to";
const STATUS: Record<string, string> = { DRAFT: "Draft", SCHEDULED: "Scheduled", SENDING: "Sending", SENT: "Sent" };

/**
 * Newsletter — an email to many customers (owner, 2026-12-08: kept apart from
 * Broadcast). Subject, text, an optional button link and shop product cards;
 * all customers with an email or a saved audience; unsubscribed addresses are
 * always left out and every mail carries an unsubscribe link. A daily cap
 * (Resend free plan) spreads a big list over days. List / Compose like the
 * WhatsApp Broadcast page.
 */
export default function NewsletterClient() {
    const [data, setData] = useState<Data | null>(null);
    const [tab, setTab] = useState<"list" | "compose">("list");
    const [editing, setEditing] = useState<NewsletterRow | null>(null);
    const [form, setForm] = useState<Form>(blank());
    const [count, setCount] = useState<NewsletterCount | null>(null);
    const [busy, setBusy] = useState<null | "save" | "send" | "delete" | "schedule" | "test">(null);
    const [when, setWhen] = useState("");
    const [products, setProducts] = useState<PostProduct[]>([]);
    const [picking, setPicking] = useState(false);
    // The compose tab (where this box lives) is never in the first render, so no hydration clash.
    const [testTo, setTestTo] = useState(() => (typeof window === "undefined" ? "" : (localStorage.getItem(TEST_TO_KEY) ?? "")));

    const load = useCallback(() => {
        axios
            .get<Data>("/api/campaigns/newsletter")
            .then((r) => setData(r.data))
            .catch((e) => toast.error(extractApiError(e, "Failed to load newsletters")));
    }, []);
    useEffect(load, [load]);
    useRealtimeTopics(["settings"], load);

    // Product names / photos for the chosen cards — the shop list, read once per page.
    useEffect(() => {
        if (tab !== "compose" || !form.productIds.length || products.length) return;
        loadPostProducts()
            .then(setProducts)
            .catch(() => {});
    }, [tab, form.productIds.length, products.length]);

    const compose = (row: NewsletterRow | null) => {
        setEditing(row);
        setForm(
            row
                ? { name: row.name, subject: row.title, body: row.body, url: row.url ?? "", productIds: row.productIds, audienceId: row.audienceId }
                : blank(),
        );
        setWhen(toLocalInput(row?.scheduledAt ?? null));
        setTab("compose");
    };

    const locked = editing?.status === "SENDING" || editing?.status === "SENT";
    const scheduled = editing?.status === "SCHEDULED";
    const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

    useEffect(() => {
        if (tab !== "compose" || locked) return;
        let live = true;
        const q = form.audienceId ? `?audienceId=${form.audienceId}` : "";
        axios
            .get<NewsletterCount>(`/api/campaigns/newsletter/count${q}`)
            .then((r) => live && setCount(r.data))
            .catch((e) => live && toast.error(extractApiError(e, "Could not count the customers")));
        return () => {
            live = false;
            setCount(null);
        };
    }, [tab, locked, form.audienceId]);

    const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
    const chosen = form.productIds.map((id) => products.find((p) => p.id === id)).filter((p): p is PostProduct => !!p);

    async function save(): Promise<NewsletterRow | null> {
        setBusy("save");
        try {
            const { data: row } = editing
                ? await axios.patch<NewsletterRow>(`/api/campaigns/newsletter/${editing.id}`, form)
                : await axios.post<NewsletterRow>("/api/campaigns/newsletter", form);
            setEditing(row);
            toast.success("Newsletter saved");
            load();
            return row;
        } catch (e) {
            toast.error(extractApiError(e, "Failed to save the newsletter"));
            return null;
        } finally {
            setBusy(null);
        }
    }

    async function sendTest() {
        const to = testTo.trim();
        if (!to) return void toast.error("Type your own email for the test");
        setBusy("test");
        try {
            await axios.post("/api/campaigns/newsletter/test", { ...form, to });
            localStorage.setItem(TEST_TO_KEY, to);
            toast.success(`Test sent to ${to}`);
        } catch (e) {
            toast.error(extractApiError(e, "Failed to send the test"));
        } finally {
            setBusy(null);
        }
    }

    const spread = (n: number, cap: number) => (n > cap ? ` About ${cap} go each day, so it takes ${Math.ceil(n / cap)} days.` : "");

    async function sendNow() {
        if (!count || !data) return;
        const ok = await confirmAction({
            title: `Send "${form.name}" by email?`,
            body: `${count.reach} customers (${count.optedOut} unsubscribed are left out).${spread(count.reach, data.dailyCap)} It cannot be taken back.`,
            confirmLabel: "Send",
        });
        if (!ok) return;
        const row = await save();
        if (!row) return;
        setBusy("send");
        try {
            await axios.post(`/api/campaigns/newsletter/${row.id}/send`);
            toast.success("Sending — the counts fill in as emails go");
            setTab("list");
            load();
        } catch (e) {
            toast.error(extractApiError(e, "Failed to send the newsletter"));
        } finally {
            setBusy(null);
        }
    }

    async function schedule() {
        const at = new Date(when);
        const bad = scheduleTimeError(at);
        if (bad) return void toast.error(bad);
        if (
            count &&
            data &&
            !(await confirmAction({
                title: `Schedule "${form.name}" for ${fmt(at.toISOString())}?`,
                body: `Right now that is ${count.reach} customers.${spread(count.reach, data.dailyCap)} The list is worked out again at sending time.`,
                confirmLabel: "Schedule",
            }))
        )
            return;
        const row = await save();
        if (!row) return;
        setBusy("schedule");
        try {
            const { data: next } = await axios.post<NewsletterRow>(`/api/campaigns/newsletter/${row.id}/schedule`, { at: at.toISOString() });
            setEditing(next);
            toast.success(`Scheduled for ${fmt(at.toISOString())}`);
            load();
        } catch (e) {
            toast.error(extractApiError(e, "Failed to schedule the newsletter"));
        } finally {
            setBusy(null);
        }
    }

    async function unschedule() {
        if (!editing) return;
        setBusy("schedule");
        try {
            const { data: next } = await axios.post<NewsletterRow>(`/api/campaigns/newsletter/${editing.id}/schedule`, { at: null });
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
            await axios.delete(`/api/campaigns/newsletter/${editing.id}`);
            toast.success("Newsletter deleted");
            setTab("list");
            load();
        } catch (e) {
            toast.error(extractApiError(e, "Failed to delete the newsletter"));
        } finally {
            setBusy(null);
        }
    }

    const canSave = !!form.name.trim() && !!form.subject.trim() && !!form.body.trim() && !locked && busy === null;
    const statsLine = (s: NonNullable<NewsletterRow["stats"]>) => `${s.sent} sent${s.failed ? ` · ${s.failed} failed` : ""}${s.left ? ` · ${s.left} still to go` : ""}`;

    return (
        <ScrollArea className="h-full" type="always">
            <div className="mx-auto max-w-7xl space-y-5 px-6 pt-4 pb-10">
                <CampaignsHeader
                    icon={Newspaper}
                    title="Newsletter"
                    description="An email to many customers — news, offers, new stock. Unsubscribed addresses are always left out, and every email carries an unsubscribe link."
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
                                        {t === "list" ? `List${data ? ` · ${data.newsletters.length}` : ""}` : "Compose"}
                                    </Button>
                                ))}
                            </div>
                            <Button size="sm" variant="outline" onClick={() => compose(null)}>
                                <Plus className="mr-1.5 h-4 w-4" />
                                New newsletter
                            </Button>
                        </div>
                    }
                />

                {data && !data.ready && (
                    <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                        Email sending is not set up on this server — App Settings → Email (RESEND_API_KEY, EMAIL_FROM).
                    </p>
                )}

                {tab === "list" && (
                    <div className="rounded-xl border">
                        {!data ? (
                            <p className="p-6 text-sm text-muted-foreground">Loading…</p>
                        ) : data.newsletters.length === 0 ? (
                            <p className="p-6 text-sm text-muted-foreground">No newsletters yet.</p>
                        ) : (
                            <div className="divide-y">
                                {data.newsletters.map((n) => (
                                    <button
                                        key={n.id}
                                        type="button"
                                        onClick={() => compose(n)}
                                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/50"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium">{n.name}</p>
                                            <p className="truncate text-xs text-muted-foreground">
                                                {n.title} ·{" "}
                                                {n.sentAt
                                                    ? `Sent ${formatDate(n.sentAt)}`
                                                    : n.status === "SCHEDULED" && n.scheduledAt
                                                      ? `Goes ${fmt(n.scheduledAt)}`
                                                      : `Saved ${formatDate(n.createdAt)}`}
                                                {n.createdBy ? ` · ${n.createdBy.name}` : ""}
                                            </p>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-3">
                                            {n.stats && <span className="text-xs text-muted-foreground">{statsLine(n.stats)}</span>}
                                            <Badge variant="secondary">{STATUS[n.status] ?? n.status}</Badge>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {tab === "compose" && data && (
                    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
                        <div className="min-w-0 space-y-5">
                            <section className="space-y-4 rounded-xl border p-5">
                                <div>
                                    <h2 className="text-lg font-semibold">{editing ? editing.name : "New newsletter"}</h2>
                                    <p className="text-sm text-muted-foreground">
                                        {locked
                                            ? "This newsletter is going out or sent, and is kept as history."
                                            : "Write it, send a test to yourself, then send now or schedule."}
                                    </p>
                                </div>
                                <fieldset disabled={locked} className="min-w-0 space-y-4">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="nl-name">Name (staff only)</Label>
                                        <Input id="nl-name" value={form.name} maxLength={120} placeholder="December news" onChange={(e) => set("name", e.target.value)} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="nl-subject">Subject</Label>
                                        <Input
                                            id="nl-subject"
                                            value={form.subject}
                                            maxLength={EMAIL_SUBJECT_MAX}
                                            placeholder="New printers in stock at {shop}"
                                            onChange={(e) => set("subject", e.target.value)}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="nl-body">Text</Label>
                                        <Textarea id="nl-body" rows={10} value={form.body} maxLength={EMAIL_BODY_MAX} onChange={(e) => set("body", e.target.value)} />
                                        <p className="text-xs text-muted-foreground">
                                            {"{customer}"} becomes the customer&apos;s name, {"{shop}"} the shop&apos;s. Links typed in the text become clickable.
                                        </p>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="nl-url">Button link (optional)</Label>
                                        <Input id="nl-url" value={form.url} maxLength={500} placeholder="/shop" onChange={(e) => set("url", e.target.value)} />
                                        <p className="text-xs text-muted-foreground">A page on the shop (starts with /) or a full https:// link. Shows as an “Open” button.</p>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Products (optional)</Label>
                                        <div className="flex flex-wrap gap-2">
                                            {form.productIds.map((id) => {
                                                const p = chosen.find((x) => x.id === id);
                                                return (
                                                    <span key={id} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs">
                                                        {p ? p.name : `Product ${id}`}
                                                        <button
                                                            type="button"
                                                            aria-label="Remove product"
                                                            onClick={() => set("productIds", form.productIds.filter((x) => x !== id))}
                                                        >
                                                            <X className="h-3 w-3" />
                                                        </button>
                                                    </span>
                                                );
                                            })}
                                            {form.productIds.length < NEWSLETTER_MAX_PRODUCTS && (
                                                <Button type="button" size="sm" variant="outline" onClick={() => setPicking(true)}>
                                                    <Plus className="mr-1 h-3.5 w-3.5" /> Add product
                                                </Button>
                                            )}
                                        </div>
                                        <p className="text-xs text-muted-foreground">Shown as cards with photo and today&apos;s price, linked to the shop.</p>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="nl-audience">Send to</Label>
                                        <select
                                            id="nl-audience"
                                            className={selectClass}
                                            value={form.audienceId ?? ""}
                                            onChange={(e) => set("audienceId", Number(e.target.value) || null)}
                                        >
                                            <option value="">All customers with an email</option>
                                            {data.audiences.map((a) => (
                                                <option key={a.id} value={a.id}>
                                                    {a.name}
                                                </option>
                                            ))}
                                        </select>
                                        <p className="text-xs text-muted-foreground">Build a smaller list in Campaigns → Audiences.</p>
                                    </div>
                                </fieldset>
                            </section>

                            {!locked && (
                                <section className="grid gap-3 rounded-xl border p-5 sm:grid-cols-3">
                                    {[
                                        ["Will get it", count?.reach, "customers"],
                                        ["Left out", count?.optedOut, "unsubscribed"],
                                        ["Per day", data.dailyCap, "emails at most — the rest wait a day"],
                                    ].map(([label, value, note]) => (
                                        <div key={label as string}>
                                            <p className="text-xs text-muted-foreground">{label}</p>
                                            <p className="text-xl font-semibold">{value ?? "…"}</p>
                                            <p className="text-xs text-muted-foreground">{note}</p>
                                        </div>
                                    ))}
                                </section>
                            )}

                            {!locked && (
                                <section className="space-y-1.5 rounded-xl border p-5">
                                    <Label htmlFor="nl-test">Send a test to yourself</Label>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Input id="nl-test" type="email" className="w-72" value={testTo} placeholder="you@example.com" onChange={(e) => setTestTo(e.target.value)} />
                                        <Button type="button" variant="outline" onClick={sendTest} disabled={!data.ready || busy !== null || !form.subject.trim() || !form.body.trim()}>
                                            <MailCheck className="mr-1.5 h-4 w-4" /> Send test
                                        </Button>
                                    </div>
                                    <p className="text-xs text-muted-foreground">Only this address gets it, marked [Test]. Nothing is saved or counted.</p>
                                </section>
                            )}

                            {!locked && (
                                <section className="space-y-1.5 rounded-xl border p-5">
                                    <Label htmlFor="nl-when">Schedule for (optional)</Label>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Input id="nl-when" type="datetime-local" className="w-auto" value={when} onChange={(e) => setWhen(e.target.value)} />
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
                                        Starts at the first half-hourly run on or after this time, between 8:00 am and 8:00 pm.
                                    </p>
                                </section>
                            )}
                            {locked && editing?.stats && <section className="rounded-xl border p-5 text-sm">{statsLine(editing.stats)}</section>}

                            {!locked && (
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
                                            <Button onClick={sendNow} disabled={!canSave || !data.ready || !count || count.reach === 0}>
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
                            <div className="space-y-3 rounded-xl border bg-white p-4 text-sm text-neutral-900">
                                <p className="border-b pb-2 font-semibold">{fill(form.subject) || "Subject"}</p>
                                <p className="whitespace-pre-wrap">{fill(form.body)}</p>
                                {form.url && <span className="inline-block rounded-md bg-teal-700 px-4 py-2 text-white">Open</span>}
                                {chosen.map((p) => (
                                    <div key={p.id} className="flex gap-3">
                                        {p.imageUrl && (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img src={p.imageUrl} alt="" className="h-16 w-16 rounded border object-contain" />
                                        )}
                                        <div>
                                            <p className="font-semibold">{p.name}</p>
                                            <p className="font-semibold text-teal-700">
                                                {formatRupees(p.pricePaise / 100)}
                                                {p.mrpPaise && p.mrpPaise > p.pricePaise && (
                                                    <s className="ml-1 font-normal text-neutral-500">{formatRupees(p.mrpPaise / 100)}</s>
                                                )}
                                            </p>
                                        </div>
                                    </div>
                                ))}
                                <p className="pt-2 text-xs text-neutral-500">Don&apos;t want these emails? Unsubscribe</p>
                            </div>
                        </aside>
                    </div>
                )}
            </div>
            <PostProductPicker
                open={picking}
                onOpenChange={setPicking}
                onPick={(p) => {
                    setProducts((all) => (all.some((x) => x.id === p.id) ? all : [...all, p]));
                    setForm((f) => (f.productIds.includes(p.id) ? f : { ...f, productIds: [...f.productIds, p.id] }));
                    setPicking(false);
                }}
            />
        </ScrollArea>
    );
}
