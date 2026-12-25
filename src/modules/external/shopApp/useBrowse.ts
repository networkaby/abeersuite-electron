"use client";

import { useEffect, useState } from "react";
import type { BrowsePart } from "@/shared/lib/shop/browse";

/** `next` = how many the server has sent; a product sent twice is drawn once, so `items` can be fewer. */
type Loaded = BrowsePart & { params: string; next: number };

/** What was scrolled so far, so Back from a product lands where the customer was. */
const remembered = new Map<string, { at: number; loaded: Loaded }>();
const REMEMBER_MS = 60_000;

/**
 * A shop list that grows as the customer scrolls. The page brings the first part;
 * new `params` (a filter or sort) replace the list once their answer is here, so the
 * screen never goes blank. Give an element after the last tile `ref={watchEnd}`.
 */
export function useBrowse(params: string, first: BrowsePart) {
    const [loaded, setLoaded] = useState<Loaded>(() => {
        const kept = remembered.get(params);
        if (!kept || Date.now() - kept.at >= REMEMBER_MS || kept.loaded.total !== first.total) {
            return { ...first, params, next: first.items.length };
        }
        // The part the page just brought has the newest price and stock; keep only the scroll length.
        const fresh = new Map(first.items.map((p) => [p.id, p]));
        return { ...kept.loaded, items: kept.loaded.items.map((p) => fresh.get(p.id) ?? p) };
    });
    const [nearEnd, setNearEnd] = useState(false);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [end, setEnd] = useState<HTMLElement | null>(null);

    const changed = loaded.params !== params;
    const more = !changed && loaded.next < loaded.total;
    const offset = changed ? 0 : more && nearEnd ? loaded.next : null;

    useEffect(() => {
        if (offset == null) return;
        const stop = new AbortController();
        fetch(`/api/shop/browse?${params}${params ? "&" : ""}offset=${offset}`, { signal: stop.signal })
            .then(async (r) => {
                if (!r.ok) throw new Error(String(r.status));
                const part = (await r.json()) as BrowsePart;
                if (stop.signal.aborted) return;
                setFailed(false);
                setNearEnd(false);
                setLoaded((was) => {
                    const before = offset === 0 ? [] : was.items;
                    const have = new Set(before.map((p) => p.id));
                    const loaded = {
                        params,
                        items: [...before, ...part.items.filter((p) => !have.has(p.id))],
                        // An empty part means the list got shorter meanwhile: stop asking.
                        total: part.items.length === 0 ? offset : part.total,
                        next: offset + part.items.length,
                    };
                    remembered.set(params, { at: Date.now(), loaded });
                    return loaded;
                });
            })
            .catch(() => !stop.signal.aborted && setFailed(true));
        return () => stop.abort();
    }, [params, offset, attempt]);

    useEffect(() => {
        if (!end || !more) return;
        const watch = new IntersectionObserver((seen) => seen[0]?.isIntersecting && setNearEnd(true), { rootMargin: "800px" });
        watch.observe(end);
        return () => watch.disconnect();
    }, [end, more, loaded.next]);

    return {
        items: loaded.items,
        total: loaded.total,
        changing: changed && !failed,
        more,
        failed,
        retry: () => {
            setFailed(false);
            setAttempt((n) => n + 1);
        },
        watchEnd: setEnd,
    };
}
