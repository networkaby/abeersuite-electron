"use client";

/**
 * Every counter (all branches) as a picker needs it — answered from the browser.
 *
 * `/api/pos/counters?scope=all` is the admin list (till balances, payment
 * accounts); a filter only wants id / name / number / branch. Kept in
 * localStorage like useBranchOptions, re-read after 30 minutes or when the
 * `settings` topic says a counter changed.
 */

import axios from "axios";
import { useBrowserCached } from "./useBrowserCached";
import { useRealtimeTopics } from "./useRealtimeTopics";

export type CounterOption = { id: number; name: string; counterNumber: number; branchId: string };

const CACHE_KEY = "counter-options:v1";
const NONE: CounterOption[] = [];

async function fetchCounters() {
    const res = await axios.get<CounterOption[]>("/api/pos/counters", { params: { scope: "all" } });
    return {
        data: res.data.map(({ id, name, counterNumber, branchId }) => ({ id, name, counterNumber, branchId })),
        computedAt: new Date().toISOString(),
    };
}

export function useCounterOptions(): { counters: CounterOption[]; ready: boolean } {
    const { data: counters, ready, refresh } = useBrowserCached(CACHE_KEY, fetchCounters, NONE);
    useRealtimeTopics(["settings"], refresh);
    return { counters, ready };
}
