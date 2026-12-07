"use client";

import { useCallback, useEffect, useState } from "react";
import { readCachedMasters, syncMasters, type Masters } from "@/shared/lib/inventory/masterCatalog";
import { useRealtimeTopics } from "./useRealtimeTopics";

// Every mounted useMasterCatalog, so a save in THIS tab can top them all up:
// realtime never echoes a tab's own write back to it.
const listeners = new Set<() => Promise<void>>();

/**
 * Re-read the catalogue on every screen that holds it — call after creating or
 * editing a brand / collection / group / unit. Only rows changed since the last
 * read come back (the new one's `updatedAt` is past it).
 */
export async function refreshMasterCatalog(): Promise<void> {
    await Promise.all([...listeners].map((fn) => fn()));
}

/**
 * Brands, collections (categories), groups and units from the copy the browser
 * already holds (masterCatalog.ts): the saved copy paints at once, then only the
 * rows changed since are asked for. A "catalogue" change anywhere tops it up the
 * same cheap way. Use this instead of GET /api/inventory/{brands,categories,
 * product-groups} for any picker, filter or tree.
 */
export function useMasterCatalog(): { masters: Masters | null; loading: boolean; refresh: () => Promise<void> } {
    const [masters, setMasters] = useState<Masters | null>(null);
    const [loading, setLoading] = useState(true);

    const sync = useCallback(() => syncMasters()
        .then((synced) => { if (synced) setMasters(synced); })
        .finally(() => setLoading(false)), []);
    const refresh = useCallback(async () => {
        setLoading(true);
        await sync();
    }, [sync]);

    useEffect(() => {
        let live = true;
        // The saved copy only paints an empty screen — never over a fresher sync.
        void readCachedMasters().then((held) => { if (live && held) setMasters((was) => was ?? held); });
        void sync();   // `loading` already starts true
        return () => { live = false; };
    }, [sync]);

    useEffect(() => {
        listeners.add(sync);
        return () => { listeners.delete(sync); };
    }, [sync]);

    useRealtimeTopics(["catalogue"], () => { void refresh(); });

    return { masters, loading: loading && masters == null, refresh };
}

/** A master row slimmed to what a tree / picker needs. */
export type MasterNode = { id: number; name: string; parentId: number | null; isActive: boolean };

export const toMasterNodes = (rows: Masters[keyof Masters] | undefined): MasterNode[] =>
    (rows ?? []).map((r) => ({
        id: r.id,
        name: String(r.name ?? ""),
        parentId: typeof r.parentId === "number" ? r.parentId : null,
        isActive: r.isActive !== false,
    }));
