"use client";

// The chat box's quick replies, read once per window and kept in memory: typing
// "/" never costs a request. The first "/" (or ⚡) loads the list; after that it
// follows saves anywhere — the "settings" signal on the web, the replica's own
// sync on a counter — plus the 5-minute heartbeat floor.

import { useSyncExternalStore } from "react";
import axios from "axios";
import { subscribeRealtimeTopics } from "@/shared/hooks/useRealtimeTopics";
import type { QuickReplyOption } from "./quickReplyText";

let list: QuickReplyOption[] = [];
let state: "idle" | "loading" | "ready" = "idle";
const listeners = new Set<() => void>();
let unsubscribe: (() => void) | null = null;

const emit = () => { for (const l of listeners) l(); };

function load(): void {
    axios.get<QuickReplyOption[]>("/api/messages/quick-replies")
        .then(({ data }) => { list = data; state = "ready"; emit(); })
        .catch(() => { if (state === "loading") state = "idle"; });
}

/** Start the first read (once) and follow later changes. */
export function ensureQuickReplies(): void {
    if (state !== "idle") return;
    state = "loading";
    load();
    unsubscribe ??= subscribeRealtimeTopics(["settings"], load, ["QuickReply"]);
}

/** Let the settings page refresh the chat box at once after its own save. */
export function refreshQuickReplies(): void {
    if (state === "ready") load();
}

function subscribe(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
}

const EMPTY: QuickReplyOption[] = [];

/** The active quick replies; empty until something calls `ensureQuickReplies`. */
export function useQuickReplies(): QuickReplyOption[] {
    return useSyncExternalStore(subscribe, () => list, () => EMPTY);
}
