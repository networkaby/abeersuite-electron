"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Loader2, SendHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PartySearchAndCreate } from "@/shared/components/PartySearchAndCreate";
import WaText from "@/shared/components/WaText";
import { extractApiError } from "@/shared/lib/api";
import { formatDate, formatInr } from "@/shared/lib/format";
import type { CouponSendPreview } from "@/modules/coupons/lib/couponSendTypes";

/**
 * Send one coupon to one customer from the shop's WhatsApp number. Shows the
 * exact message, its cost and why it cannot go before anything is sent. The POS
 * passes the bill's customer; the Coupons page lets staff pick one.
 */
export function SendCouponDialog({ coupon, accountId: fixedAccountId, onClose }: {
    coupon: { id: number; name: string };
    accountId?: number | null;
    onClose: () => void;
}) {
    const [picked, setPicked] = useState<{ accountId: number | null; name: string } | null>(null);
    const accountId = fixedAccountId ?? picked?.accountId ?? null;
    const [loaded, setLoaded] = useState<{ accountId: number; preview: CouponSendPreview | null; error: string | null } | null>(null);
    const [sending, setSending] = useState(false);

    useEffect(() => {
        if (accountId == null) return;
        let live = true;
        axios.get<CouponSendPreview>(`/api/coupons/${coupon.id}/whatsapp`, { params: { accountId } })
            .then(({ data }) => { if (live) setLoaded({ accountId, preview: data, error: null }); })
            .catch((e) => { if (live) setLoaded({ accountId, preview: null, error: extractApiError(e, "Could not load the message") }); });
        return () => { live = false; };
    }, [coupon.id, accountId]);

    // An answer for the customer picked before this one is not shown.
    const current = loaded && loaded.accountId === accountId ? loaded : null;
    const preview = current?.preview ?? null;

    async function send() {
        if (accountId == null || !preview) return;
        setSending(true);
        try {
            await axios.post(`/api/coupons/${coupon.id}/whatsapp`, { accountId, again: preview.sentAt != null });
            toast.success(`Coupon sent to ${preview.customer} on WhatsApp`);
            onClose();
        } catch (e) {
            toast.error(extractApiError(e, "Could not send the coupon"), { duration: 8000 });
            setSending(false);
        }
    }

    return (
        <Dialog open onOpenChange={(o) => { if (!o && !sending) onClose(); }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Send coupon on WhatsApp</DialogTitle>
                    <DialogDescription>{coupon.name}</DialogDescription>
                </DialogHeader>

                {fixedAccountId == null && (picked ? (
                    <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                        <span className="truncate font-medium">{picked.name}</span>
                        <Button size="sm" variant="ghost" onClick={() => setPicked(null)} disabled={sending}>Change</Button>
                    </div>
                ) : (
                    <PartySearchAndCreate autoFocus partyGroup="Sundry Debtors" placeholder="Search customer by name or phone…" onPicked={(p) => setPicked({ accountId: p.accountId, name: p.name })} />
                ))}
                {picked && picked.accountId == null && <p className="text-sm text-red-600">This customer has no ledger yet, so a coupon cannot be sent.</p>}

                {accountId != null && !current && (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Preparing the message…</p>
                )}
                {current?.error && <p className="text-sm text-red-600">{current.error}</p>}
                {preview && (
                    <div className="space-y-2">
                        <p className="text-xs text-muted-foreground">To {preview.customer}{preview.phone ? ` · ${preview.phone}` : ""}</p>
                        <div className="max-h-[60vh] overflow-y-auto rounded-md border bg-muted/30 p-1.5">
                            {/* eslint-disable-next-line @next/next/no-img-element -- drawn fresh by our own API */}
                            <img src={`/api/coupons/${coupon.id}/image`} alt={`Coupon card: ${coupon.name}`} width={1200} height={628} className="h-auto w-full rounded" />
                            <p className="whitespace-pre-wrap break-words p-1.5 text-sm"><WaText text={preview.text} /></p>
                        </div>
                        {preview.problem ? (
                            <p className="text-sm text-red-600">{preview.problem}</p>
                        ) : (
                            <p className="text-xs text-muted-foreground">
                                {preview.free ? "Free — the customer wrote to us in the last 24 hours." : `Paid marketing message, about ${formatInr(preview.cost)}.`}
                            </p>
                        )}
                        {preview.sentAt && !preview.problem && (
                            <p className="text-sm text-amber-700 dark:text-amber-400">Already sent to this customer on {formatDate(preview.sentAt)}.</p>
                        )}
                    </div>
                )}

                <DialogFooter>
                    <Button variant="outline" onClick={onClose} disabled={sending}>Cancel</Button>
                    <Button onClick={send} disabled={!preview || preview.problem != null || sending}>
                        {sending ? <Loader2 className="size-4 animate-spin" /> : <SendHorizontal className="size-4" />}
                        {preview?.sentAt ? "Send again" : "Send"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
