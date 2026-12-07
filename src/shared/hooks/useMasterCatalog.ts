"use client";

import { useCallback, useEffect, useState } from "react";
import { readCachedMasters, syncMasters, type Masters } from "@/shared/lib/inventory/masterCatalog";
import { useRealtimeTopics } from "./useRealtimeTopics";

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
