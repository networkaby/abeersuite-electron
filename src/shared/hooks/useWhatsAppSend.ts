"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { extractApiError } from "@/shared/lib/api";
import { waProblem } from "@/shared/lib/whatsapp/waSendOutcome";
import type { WaSendState, WaTemplateKind } from "@/shared/lib/whatsapp/billTemplates";

/**
 * "Send on WhatsApp" for the 3-dot menus and the repair ticket.
 *
 * Whether each kind can be sent (switched on + approved on Settings → WhatsApp
 * Templates, or why not) is asked once and shared by every menu on the page for
 * a minute — a register with 200 rows makes one call, not 200.
 */
const TTL_MS = 60_000;
export type WaSendStates = Partial<Record<WaTemplateKind, WaSendState>>;
export type WaSendInfo = { states: WaSendStates; repairReceivedAuto?: boolean };
let shared: { at: number; info: Promise<WaSendInfo> } | null = null;

/** The same minute-long answer for every caller on the page. */
export function loadWaSendInfo(): Promise<WaSendInfo> {
    if (!shared || Date.now() - shared.at > TTL_MS) {
        shared = {
            at: Date.now(),
            info: axios
                .get<WaSendInfo>("/api/bill-notifications/send")
                .then((r) => r.data)
                .catch(() => ({ states: {} })),
        };
    }
    return shared.info;
}

/** Per kind: "ready", or why the send is greyed out. Empty until loaded. */
export function useWaSendStates(): WaSendStates {
    const [states, setStates] = useState<WaSendStates>({});
    useEffect(() => {
        let alive = true;
        void loadWaSendInfo().then((i) => alive && setStates(i.states));
        return () => {
            alive = false;
        };
    }, []);
    return states;
}

export type WaSendTarget =
    | { source: "inv" | "uv"; id: number }
    | { ticketId: number; kind: "REPAIR_RECEIVED" | "REPAIR_READY" };

/** Send one document; toasts the outcome. Resolves true when it went (or had already gone). */
export async function sendOnWhatsApp(target: WaSendTarget): Promise<boolean> {
    try {
        const { data } = await axios.post<{ result: "sent" | "already"; wa: string | null }>("/api/bill-notifications/send", target);
        const problem = waProblem(data.wa);
        if (problem) {
            toast.warning(data.result === "already" ? `Tried earlier: ${problem}` : problem, { duration: 8000 });
            return false;
        }
        if (data.result === "already") toast.info("Already sent to this customer earlier");
        else toast.success("Sent to the customer's app and WhatsApp");
        return true;
    } catch (e) {
        toast.error(extractApiError(e, "Could not send"));
        return false;
    }
}
