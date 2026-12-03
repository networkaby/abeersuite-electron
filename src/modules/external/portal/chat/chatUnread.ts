"use client";

import { useEffect, useState } from "react";
import { APP_CHAT_UNREAD_CACHE_MS } from "@/shared/lib/constants/appChat";

/**
 * Unread staff replies in the customer's in-app chat — the header's red dot and
 * the Account row's count. One answer is shared by every badge on the page and
 * kept for APP_CHAT_UNREAD_CACHE_MS, so moving between screens does not ask the
 * server each time. Opening the chat sets it to 0 (setChatUnread).
 */
let cache: { at: number; value: number } | null = null;
let inflight: Promise<number> | null = null;
const listeners = new Set<(n: number) => void>();

export function setChatUnread(n: number): void {
    cache = { at: Date.now(), value: n };
    listeners.forEach((l) => l(n));
}

function fetchUnread(): Promise<number> {
    inflight ??= fetch("/api/portal/chat/unread", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { unread: 0 }))
        .then((d: { unread?: number }) => d.unread ?? 0)
        .catch(() => 0)
        .finally(() => { inflight = null; });
    return inflight;
}

/** Unread count for a signed-in customer (`enabled`); 0 otherwise. */
export function useChatUnread(enabled: boolean): number {
    const [n, setN] = useState(cache?.value ?? 0);
    useEffect(() => {
        if (!enabled) return;
        listeners.add(setN);
        if (!cache || Date.now() - cache.at > APP_CHAT_UNREAD_CACHE_MS) void fetchUnread().then(setChatUnread);
        return () => { listeners.delete(setN); };
    }, [enabled]);
    return enabled ? n : 0;
}
