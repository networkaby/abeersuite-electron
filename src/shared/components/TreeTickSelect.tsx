"use client";

// A dropdown tick-list for a parent/child tree. A parent shows three states:
// tick = every child, dash = some ("2 of 4"), empty = none. Clicking a tick clears
// its children; clicking a dash or an empty box fills them. The list stays open,
// so many rows can be picked in one go.
//
// `value` is the shortest list: a fully ticked parent stands for its children
// (see treeTicks / toggleTreeTick in shared/lib/tree.ts).

import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useSelectPopover } from "@/shared/hooks/useSelectPopover";
import { ancestorIds, flattenTree, toggleTreeTick, treeTicks, type TreeNodeRow } from "@/shared/lib/tree";

export interface TreeTickSelectProps {
    rows: TreeNodeRow[];
    value: number[];
    onChange: (next: number[]) => void;
    placeholder?: string;
    /** Plural used on the closed box: "3 groups". */
    noun: string;
    /** Extra classes for the trigger button (sizing / typography). */
    triggerClassName?: string;
}

export function TreeTickSelect({ rows, value, onChange, placeholder = "Select…", noun, triggerClassName }: TreeTickSelectProps) {
    const { open, toggle, query, setQuery, dropUp, wrapRef, inputRef } = useSelectPopover();
    const flat = useMemo(() => flattenTree(rows), [rows]);
    const ticks = useMemo(() => treeTicks(rows, value), [rows, value]);

    // A match keeps its parents above it, so the indent still reads as a tree.
    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return flat;
        const parentOf = new Map(flat.map((r) => [r.id, r.parentId]));
        const keep = new Set(flat
            .filter((r) => r.name.toLowerCase().includes(q))
            .flatMap((r) => [r.id, ...ancestorIds(r.id, (id) => parentOf.get(id))]));
        return flat.filter((r) => keep.has(r.id));
    }, [flat, query]);

    const caption = value.length === 0
        ? placeholder
        : value.length === 1 ? flat.find((r) => r.id === value[0])?.name ?? `#${value[0]}` : `${value.length} ${noun}`;

    return (
        <div ref={wrapRef} className="relative">
            <button
                type="button"
                onClick={toggle}
                aria-haspopup="dialog"
                aria-expanded={open}
                className={
                    "flex h-9 w-full items-center justify-between gap-1 rounded-md border border-input bg-transparent px-3 text-left text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring " +
                    (triggerClassName ?? "")
                }
            >
                <span className={"truncate " + (value.length ? "" : "text-muted-foreground")}>{caption}</span>
                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            </button>
            {open ? (
                <div className={`absolute left-0 z-50 ${dropUp ? "bottom-full mb-1" : "mt-1"} w-72 max-w-[90vw] rounded-md border border-border bg-popover text-popover-foreground shadow-md`}>
                    <div className="flex items-center gap-1 border-b border-border p-1">
                        <input
                            ref={inputRef}
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Type to search…"
                            className="h-7 min-w-0 flex-1 rounded border border-input bg-transparent px-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        />
                        {value.length > 0 ? (
                            <button type="button" onClick={() => onChange([])} className="px-1.5 text-xs text-muted-foreground hover:text-foreground">
                                Clear
                            </button>
                        ) : null}
                    </div>
                    <div className="max-h-56 overflow-auto py-1">
                        {shown.length === 0 ? <p className="px-2 py-1 text-xs italic text-muted-foreground">No matches</p> : null}
                        {shown.map((r) => {
                            const tick = ticks.get(r.id);
                            return (
                                <label
                                    key={r.id}
                                    style={{ paddingLeft: 8 + r.depth * 20 }}
                                    className="flex cursor-pointer items-center gap-2 py-1 pr-2 text-sm hover:bg-muted"
                                >
                                    <Checkbox
                                        className="after:hidden"
                                        checked={tick?.state === "all" ? true : tick?.state === "some" ? "indeterminate" : false}
                                        onCheckedChange={() => onChange(toggleTreeTick(rows, value, r.id))}
                                    />
                                    <span className="min-w-0 flex-1 truncate">{r.name}</span>
                                    {tick?.state === "some" ? (
                                        <span className="shrink-0 text-xs text-muted-foreground">{tick.picked} of {tick.total}</span>
                                    ) : null}
                                </label>
                            );
                        })}
                    </div>
                </div>
            ) : null}
        </div>
    );
}
