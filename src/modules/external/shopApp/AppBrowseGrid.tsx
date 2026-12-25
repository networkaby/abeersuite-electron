"use client";

import { Loader2 } from "lucide-react";
import { AppProductTile } from "@/modules/external/shopApp/AppProductRail";
import { useBrowse } from "@/modules/external/shopApp/useBrowse";
import type { BrowsePart } from "@/shared/lib/shop/browse";

/** The 2-column product grid that loads more as it is scrolled (`useBrowse`). */
export function AppBrowseGrid({ list: { items, changing, failed, retry, more, watchEnd } }: { list: ReturnType<typeof useBrowse> }) {
    return (
        <>
            <ul className={`grid grid-cols-2 gap-2.5 px-3 transition-opacity ${changing ? "opacity-50" : ""}`} aria-busy={changing}>
                {items.map((p) => (
                    <li key={p.id}>
                        <AppProductTile product={p} />
                    </li>
                ))}
            </ul>
            {failed ? (
                <p className="py-5 text-center text-sm text-muted-foreground">
                    Could not load.{" "}
                    <button type="button" onClick={retry} className="font-medium text-primary">
                        Try again
                    </button>
                </p>
            ) : more ? (
                <div ref={watchEnd} className="flex justify-center py-5" role="status" aria-label="Loading more">
                    <Loader2 className="size-5 animate-spin text-muted-foreground" />
                </div>
            ) : null}
        </>
    );
}

/** Home's "Suggested for you": every product, in stock first, a part at a time. */
export default function AppSuggested({ first }: { first: BrowsePart }) {
    return <AppBrowseGrid list={useBrowse("", first)} />;
}
