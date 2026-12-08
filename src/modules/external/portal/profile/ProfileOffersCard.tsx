"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Megaphone } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

type Channel = "APP" | "WHATSAPP" | "EMAIL";
type Offers = Record<Channel, { on: boolean; available: boolean }>;

const LABEL: Record<Channel, string> = { APP: "App notifications", WHATSAPP: "WhatsApp", EMAIL: "Email" };

/**
 * "Offers and news" — the customer's own yes / no per channel. Off stops
 * offers only; bills, receipts and repair updates still come. WhatsApp and
 * email cover every phone / email on the profile.
 */
export default function ProfileOffersCard() {
    const [data, setData] = useState<Offers | null>(null);
    const [busy, setBusy] = useState<Channel | null>(null);

    useEffect(() => {
        axios
            .get<Offers>("/api/portal/consent")
            .then((r) => setData(r.data))
            .catch(() => setData(null));
    }, []);

    if (!data) return null;

    async function toggle(channel: Channel, on: boolean) {
        const before = data;
        // Optimistic: flip now, put it back if the server refuses.
        setData((d) => d && { ...d, [channel]: { ...d[channel], on } });
        setBusy(channel);
        try {
            await axios.put("/api/portal/consent", { channel, on });
            toast.success(on ? `${LABEL[channel]}: offers on` : `${LABEL[channel]}: no more offers`);
        } catch {
            setData(before);
            toast.error("Could not save. Please try again.");
        } finally {
            setBusy(null);
        }
    }

    const shown = (Object.keys(LABEL) as Channel[]).filter((c) => data[c].available);
    return (
        <Card className="border-border/70">
            <CardContent className="space-y-3 p-4">
                <div className="flex items-start gap-3">
                    <Megaphone className="mt-0.5 size-5 shrink-0 text-primary" />
                    <div>
                        <p className="text-sm font-medium">Offers and news</p>
                        <p className="text-xs text-muted-foreground">
                            Choose where we may send you offers. Bills, receipts and repair updates always come.
                        </p>
                    </div>
                </div>
                <div className="divide-y rounded-lg border">
                    {shown.map((c) => (
                        <label key={c} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                            {LABEL[c]}
                            <Switch checked={data[c].on} disabled={busy === c} onCheckedChange={(v) => toggle(c, v)} />
                        </label>
                    ))}
                </div>
            </CardContent>
        </Card>
    );
}
