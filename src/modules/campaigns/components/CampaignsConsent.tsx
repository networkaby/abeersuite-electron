"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import axios from "axios";
import { toast } from "sonner";
import { BellOff } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import CampaignsHeader from "./CampaignsHeader";
import { formatDate } from "@/shared/lib/format/formatDate";

type Channel = "EMAIL" | "WHATSAPP" | "APP" | "SMS";
type Row = { key: string; label: string; name: string | null; source: string; createdAt: string };
type Consent = {
    channel: Channel;
    rows: Row[];
    total: number;
    pageSize: number;
    counts: Record<Channel, number>;
    push: { customers: number; devices: number; days: number };
    canEdit: boolean;
};

const TABS: { value: Channel; label: string; how: string; add: string }[] = [
    { value: "EMAIL", label: "Email", how: "Pressed the unsubscribe link in an offer email, switched email offers off in the app, or added by staff.", add: "Email address" },
    { value: "WHATSAPP", label: "WhatsApp", how: "Replied STOP on WhatsApp (START turns it back on), switched it off in the app, or added by staff.", add: "Mobile number" },
    { value: "APP", label: "App", how: "Switched \"Offers and news\" off in the app or on the website, or added by staff. App campaigns skip them.", add: "Customer's mobile number" },
    { value: "SMS", label: "SMS", how: "Added by staff. No offer SMS is sent today; this list is kept ready.", add: "Mobile number" },
];

/** Who said no to offers, per channel — from what we actually record. */
export default function CampaignsConsent() {
    const [channel, setChannel] = useState<Channel>("EMAIL");
    const [q, setQ] = useState("");
    const [page, setPage] = useState(0);
    const [data, setData] = useState<Consent | null>(null);
    const [reload, setReload] = useState(0);
    const [adding, setAdding] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        // Typing waits a moment so each keystroke is not a request.
        const t = setTimeout(() => {
            axios
                .get<Consent>("/api/campaigns/consent", { params: { channel, q: q || undefined, page } })
                .then((r) => setData(r.data))
                .catch((e) => toast.error(extractApiError(e, "Could not load consent")));
        }, 300);
        return () => clearTimeout(t);
    }, [channel, q, page, reload]);

    const tab = TABS.find((t) => t.value === channel)!;
    const shown = data?.channel === channel ? data : null;

    function pick(c: Channel) {
        setChannel(c);
        setQ("");
        setPage(0);
        setAdding("");
    }

    async function addOptOut() {
        const value = adding.trim();
        if (!value) return;
        setBusy(true);
        try {
            await axios.post("/api/campaigns/consent", { channel, value });
            toast.success(`${tab.label}: no more offers to ${value}`);
            setAdding("");
            setReload((n) => n + 1);
        } catch (e) {
            toast.error(extractApiError(e, "Could not stop offers"));
        } finally {
            setBusy(false);
        }
    }

    async function resubscribe(row: Row) {
        if (!window.confirm(`Send ${tab.label} offers to ${row.label} again? Do this only if the customer asked.`)) return;
        const before = data;
        // Optimistic: drop the row now, put it back if the server refuses.
        setData((d) => d && { ...d, rows: d.rows.filter((x) => x.key !== row.key), total: d.total - 1 });
        try {
            await axios.delete("/api/campaigns/consent", { params: { channel, key: row.key } });
            toast.success(`${row.label} will get ${tab.label} offers again`);
            setReload((n) => n + 1);
        } catch (e) {
            setData(before);
            toast.error(extractApiError(e, "Could not turn offers back on"));
        }
    }

    const pages = shown ? Math.max(1, Math.ceil(shown.total / shown.pageSize)) : 1;

    return (
        <ScrollArea className="h-full" type="always">
            <div className="mx-auto max-w-5xl space-y-4 px-6 pt-4 pb-10">
                <CampaignsHeader icon={BellOff} title="Consent" description="Who said no to offers, on each channel. Bills and service messages always go." />

                <div className="grid gap-4 md:grid-cols-2">
                    <section className="rounded-xl border px-4 py-3">
                        <h2 className="text-sm font-semibold">App campaigns reach</h2>
                        <p className="text-2xl font-semibold">{data ? data.push.customers : "…"}</p>
                        <p className="text-xs text-muted-foreground">
                            customers{data && ` · ${data.push.devices} devices`} with notifications on, seen in the last {data ? data.push.days : "…"} days.
                            Phones not opened for longer, and customers who switched app offers off, are left out.
                        </p>
                    </section>
                    <section className="rounded-xl border px-4 py-3">
                        <h2 className="text-sm font-semibold">Always allowed</h2>
                        <p className="text-xs text-muted-foreground">
                            Bills, receipts, repair updates and due reminders are not offers, so saying no here does not stop them. Customers who
                            should never get a due reminder are on the{" "}
                            <Link href="/office/crm/due-reminders" className="underline">
                                Due Reminders
                            </Link>{" "}
                            page. Customers set their own choice in the app or on the website under My Profile → Offers and news.
                        </p>
                    </section>
                </div>

                <section className="rounded-xl border">
                    <div className="flex flex-wrap gap-1 border-b px-3 pt-2">
                        {TABS.map((t) => (
                            <button
                                key={t.value}
                                type="button"
                                onClick={() => pick(t.value)}
                                className={`rounded-t-md px-3 py-1.5 text-sm ${channel === t.value ? "border-b-2 border-primary font-medium" : "text-muted-foreground hover:text-foreground"}`}
                            >
                                {t.label}
                                {data && <span className="ml-1 text-xs text-muted-foreground">{data.counts[t.value]}</span>}
                            </button>
                        ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
                        <p className="max-w-md text-xs text-muted-foreground">{tab.how}</p>
                        <div className="flex flex-wrap items-center gap-2">
                            {data?.canEdit && (
                                <form
                                    className="flex items-center gap-2"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        void addOptOut();
                                    }}
                                >
                                    <Input
                                        value={adding}
                                        onChange={(e) => setAdding(e.target.value)}
                                        placeholder={`${tab.add} (customer asked)`}
                                        inputMode={channel === "EMAIL" ? "email" : "tel"}
                                        className="h-8 w-56"
                                    />
                                    <Button size="sm" type="submit" disabled={busy || !adding.trim()}>
                                        Stop offers
                                    </Button>
                                </form>
                            )}
                            <Input
                                value={q}
                                onChange={(e) => {
                                    setQ(e.target.value);
                                    setPage(0);
                                }}
                                placeholder="Search"
                                className="h-8 w-44"
                            />
                        </div>
                    </div>
                    {!shown && <p className="px-4 py-3 text-sm text-muted-foreground">…</p>}
                    {shown && shown.rows.length === 0 && (
                        <p className="px-4 py-3 text-sm text-muted-foreground">{q ? "Nothing matches." : `Nobody has said no on ${tab.label}.`}</p>
                    )}
                    <div className="divide-y">
                        {shown?.rows.map((r) => (
                            <div key={r.key} className="flex items-center justify-between gap-3 px-4 py-2">
                                <div className="min-w-0">
                                    <p className="truncate text-sm">
                                        {r.label}
                                        {r.name && <span className="text-muted-foreground"> · {r.name}</span>}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        since {formatDate(r.createdAt)} · {r.source === "STAFF" ? "added by staff" : "customer's choice"}
                                    </p>
                                </div>
                                {shown.canEdit && (
                                    <Button size="sm" variant="outline" onClick={() => resubscribe(r)}>
                                        Offers again
                                    </Button>
                                )}
                            </div>
                        ))}
                    </div>
                    {pages > 1 && (
                        <div className="flex items-center justify-end gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
                            <Button size="sm" variant="ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                                Previous
                            </Button>
                            {page + 1} / {pages}
                            <Button size="sm" variant="ghost" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                                Next
                            </Button>
                        </div>
                    )}
                </section>
            </div>
        </ScrollArea>
    );
}
