"use client";

import { useState } from "react";
import { Filter, X } from "lucide-react";
import { NumericInput } from "@/shared/components/NumericInput";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    EMPTY_PRODUCT_FILTERS,
    activeFilterCount,
    photoRule,
    type FilterChoice,
    type PhotoFilter,
    type PhotoOp,
    type ProductFilters,
} from "@/modules/ecommerce/lib/productFilters";
import { THREE_D_STATUS_LABEL } from "@/modules/ecommerce/lib/threeDReady";

// The Filters button + its expandable panel, shared by Products and the AI
// descriptions screen. Controlled: the page owns the ProductFilters value.

type Key = Exclude<keyof ProductFilters, "query">;

export function ProductFilterButton({ open, filters, onToggle, defaults = EMPTY_PRODUCT_FILTERS }: {
    open: boolean;
    filters: ProductFilters;
    onToggle: () => void;
    defaults?: ProductFilters;
}) {
    const n = activeFilterCount(filters, defaults);
    return (
        <Button type="button" variant={open || n > 0 ? "secondary" : "outline"} onClick={onToggle} className="gap-2">
            <Filter className="size-4" />
            Filters
            {n > 0 ? (
                <span className="bg-primary text-primary-foreground rounded-full px-1.5 text-xs tabular-nums">{n}</span>
            ) : null}
        </Button>
    );
}

export function ProductFilterPanel({
    value,
    onChange,
    options,
    hide = [],
    defaults = EMPTY_PRODUCT_FILTERS,
}: {
    value: ProductFilters;
    onChange: (next: ProductFilters) => void;
    options: { categories: FilterChoice[]; brands: FilterChoice[]; groups: FilterChoice[] };
    /** Filters this screen fixes itself (e.g. description on the AI screen). */
    hide?: Key[];
    /** What Clear goes back to — a screen may start with its own defaults. */
    defaults?: ProductFilters;
}) {
    const set = (k: Key) => (v: string) => onChange({ ...value, [k]: v });
    const show = (k: Key) => !hide.includes(k);
    const choice = (k: Key, label: string, items: [string, string][], width = "w-36") =>
        show(k) ? (
            <div className="grid gap-1.5">
                <label className="text-muted-foreground text-xs">{label}</label>
                <Select value={value[k]} onValueChange={set(k)}>
                    <SelectTrigger className={`h-8 ${width} text-sm`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {items.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>
        ) : null;
    const list = (all: string, xs: FilterChoice[]): FilterChoice[] => [["all", all], ...xs];

    return (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-muted/20 p-3">
            {choice("category", "Collection", list("All collections", options.categories), "w-40")}
            {choice("brand", "Brand", list("All brands", options.brands), "w-40")}
            {choice("group", "Group", list("All groups", options.groups), "w-40")}
            {choice("status", "Shop status", [["all", "Any status"], ["unpublished", "New"], ["waiting", "Start"], ["draft", "Draft"], ["ready", "Ready"], ["live", "Published"], ["pending", "Pending"], ["attention", "Attention"]])}
            {choice("stock", "Stock", [["all", "Any stock"], ["in", "In stock"], ["out", "Out of stock"], ["untracked", "Untracked"]])}
            {show("photos") ? <PhotoFilterBox value={value.photos} onChange={(photos) => onChange({ ...value, photos })} /> : null}
            {choice("description", "Description", [["all", "Any"], ["has", "Written"], ["missing", "Missing"]], "w-32")}
            {choice("hidden", "Hidden", [["all", "Any"], ["yes", "Hidden only"], ["no", "Not hidden"]], "w-32")}
            {choice("threeD", "3D", [["all", "Any"], ["none", "Not checked"], ...Object.entries(THREE_D_STATUS_LABEL)], "w-36")}
            {choice("active", "Active", [["all", "All"], ["active", "Active only"], ["inactive", "Inactive only"]], "w-32")}
            {activeFilterCount(value, defaults) > 0 ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ ...defaults, query: value.query })} className="gap-1">
                    <X className="size-3.5" /> Clear
                </Button>
            ) : null}
        </div>
    );
}

/** Photos: Any / Exactly / At least / At most + a number (owner, 2026-11-29). */
function PhotoFilterBox({ value, onChange }: { value: PhotoFilter; onChange: (v: PhotoFilter) => void }) {
    const rule = photoRule(value);
    const [num, setNum] = useState(String(rule?.n ?? 1));
    // Follow the filter's number when it changes from outside (Clear, saved view):
    // adjust during render, not in an effect (react-hooks/set-state-in-effect).
    const [seenN, setSeenN] = useState(rule?.n);
    if (rule?.n !== seenN) {
        setSeenN(rule?.n);
        if (rule) setNum(String(rule.n));
    }
    const apply = (op: PhotoOp | "all", n: string) =>
        onChange(op === "all" ? "all" : `${op}:${Number(n) || 0}`);
    return (
        <div className="grid gap-1.5">
            <label className="text-muted-foreground text-xs">Photos</label>
            <div className="flex gap-1">
                <Select value={rule?.op ?? "all"} onValueChange={(op) => apply(op as PhotoOp | "all", num)}>
                    <SelectTrigger className="h-8 w-28 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">Any</SelectItem>
                        <SelectItem value="eq">Exactly</SelectItem>
                        <SelectItem value="ge">At least</SelectItem>
                        <SelectItem value="le">At most</SelectItem>
                    </SelectContent>
                </Select>
                {rule ? (
                    <NumericInput
                        value={num}
                        min={0}
                        max={99}
                        onValueChange={(v: string) => { setNum(v); if (v !== "") apply(rule.op, v); }}
                        className="h-8 w-14 text-sm"
                        aria-label="Number of photos"
                    />
                ) : null}
            </div>
        </div>
    );
}
