"use client";

// Inline quick-add dialog for inventory master records. One component, five
// kinds: category, brand, group, warranty, unit. Each kind exposes the
// fields its schema actually has — name + isActive for trivial ones, full
// tax/parent/HSN for groups, etc.
//
// The full editors at /office/inventory/masters/<kind> stay the canonical
// place for bulk admin; this dialog is for "I'm in the products page and
// just need to add one new brand" moments.
//
// Used by:
//   • products/page.tsx — column filter `+ New`, inline cell `+ New`,
//     bulk-apply bar `+ New`.
//   • InvProductDialog → InvProductFormFields — `+ New` next to each
//     master picker in the create/edit product form.

import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { extractApiError } from "@/shared/lib/api";
import { parseDigitsInput } from "@/shared/lib/format";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchableSelect } from "@/shared/components/SearchableSelect";
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { useValueChange } from "@/shared/hooks/useValueChange";
import { refreshMasterCatalog } from "@/shared/hooks/useMasterCatalog";
import { WARRANTY_TYPE_LABEL } from "@/shared/lib/warranty/warrantyTerms";
import { treeSelectOptions, type TreeNodeRow } from "@/shared/lib/tree";

const QUICK_WARRANTY_TYPES = ["MANUFACTURER", "SELLER", "NONE"] as const;
type QuickWarrantyType = (typeof QUICK_WARRANTY_TYPES)[number];

export type MasterKind = "category" | "brand" | "group" | "warranty" | "unit";

type Opt = TreeNodeRow;
type GstRateOpt = { id: number; rate: string | number; label: string; isActive?: boolean };

const KIND_META: Record<MasterKind, { title: string; endpoint: string }> = {
    category: { title: "New collection", endpoint: "/api/inventory/categories" },
    brand:    { title: "New brand",    endpoint: "/api/inventory/brands" },
    group:    { title: "New group",    endpoint: "/api/inventory/product-groups" },
    warranty: { title: "New warranty term", endpoint: "/api/inventory/warranty-terms" },
    unit:     { title: "New unit",     endpoint: "/api/inventory/units" },
};

const TAXABILITY_OPTIONS = [
    { value: "TAXABLE", label: "Taxable" },
    { value: "EXEMPT", label: "Exempt" },
    { value: "NIL_RATED", label: "Nil Rated (0%)" },
    { value: "NON_GST", label: "Non-GST" },
] as const;

export interface InventoryMasterDropdownQuickDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    kind: MasterKind;
    /** Existing rows of the same kind — used as parent candidates (category/group). */
    siblings?: Opt[];
    /** GST rates for the Group kind. Ignored for other kinds. */
    gstRates?: GstRateOpt[];
    /** Called with the new row's id after a successful POST. Caller should refresh its master list. */
    onCreated: (id: number) => void | Promise<void>;
}

export function InventoryMasterDropdownQuickDialog({
    open, onOpenChange, kind, siblings, gstRates, onCreated,
}: InventoryMasterDropdownQuickDialogProps) {
    const [name, setName] = useState("");
    const [code, setCode] = useState("");
    const [decimals, setDecimals] = useState("0");
    const [description, setDescription] = useState("");
    const [durationDays, setDurationDays] = useState("");
    // Combined needs its seller period — made on the Warranty terms page.
    const [warrantyType, setWarrantyType] = useState<QuickWarrantyType>("MANUFACTURER");
    const [parentId, setParentId] = useState("");
    const [gstRateId, setGstRateId] = useState("");
    const [hsnCode, setHsnCode] = useState("");
    const [taxability, setTaxability] = useState("");
    const [isActive, setIsActive] = useState(true);
    const [saving, setSaving] = useState(false);

    // Each open (or kind) starts blank — reset while rendering.
    if (useValueChange(open ? kind : null, null) && open) {
        setName("");
        setCode("");
        setDecimals("0");
        setDescription("");
        setDurationDays("");
        setWarrantyType("MANUFACTURER");
        setParentId("");
        setGstRateId("");
        setHsnCode("");
        setTaxability("");
        setIsActive(true);
        setSaving(false);
    }

    async function submit() {
        const trimmedName = name.trim();
        if (kind === "unit") {
            if (!code.trim()) { toast.error("Code is required"); return; }
            if (!trimmedName) { toast.error("Label is required"); return; }
        } else if (!trimmedName) {
            toast.error("Name is required");
            return;
        }

        // Build the per-kind payload. Each shape mirrors the schema columns the
        // master actually has.
        let body: Record<string, unknown>;
        switch (kind) {
            case "brand":
                body = { name: trimmedName, isActive };
                break;
            case "category":
                body = {
                    name: trimmedName,
                    isActive,
                    parentId: parentId === "" ? null : Number(parentId),
                };
                break;
            case "group":
                body = {
                    name: trimmedName,
                    isActive,
                    parentId: parentId === "" ? null : Number(parentId),
                    gstRateId: gstRateId === "" ? null : Number(gstRateId),
                    hsnCode: hsnCode.trim() === "" ? null : hsnCode.trim(),
                    taxability: taxability === "" ? null : taxability,
                };
                break;
            case "warranty": {
                const days = durationDays.trim() === "" ? null : Number(durationDays);
                if (days != null && (!Number.isFinite(days) || days < 0)) {
                    toast.error("Duration must be a non-negative number of days");
                    return;
                }
                body = {
                    name: trimmedName,
                    isActive,
                    description: description.trim() === "" ? null : description.trim(),
                    warrantyType,
                    durationDays: warrantyType === "NONE" ? null : days,
                };
                break;
            }
            case "unit": {
                const dec = decimals.trim() === "" ? 0 : Number(decimals);
                if (!Number.isFinite(dec) || dec < 0 || dec > 6) {
                    toast.error("Decimals must be between 0 and 6");
                    return;
                }
                body = {
                    code: code.trim(),
                    label: trimmedName,
                    decimals: dec,
                    isActive,
                };
                break;
            }
        }

        setSaving(true);
        try {
            const res = await axios.post<{ id: number }>(KIND_META[kind].endpoint, body);
            toast.success(`Created ${kind} "${kind === "unit" ? code.trim() : trimmedName}"`);
            // Top up every screen in this tab that holds the cached catalogue —
            // realtime never echoes this tab's own write back to it.
            if (kind !== "warranty") await refreshMasterCatalog();
            await onCreated(res.data.id);
        } catch (e: unknown) {
            toast.error(extractApiError(e, `Failed to create ${kind}`));
        } finally {
            setSaving(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{KIND_META[kind].title}</DialogTitle>
                </DialogHeader>
                <div className="grid gap-3">
                    {kind === "unit" ? (
                        <div className="grid grid-cols-3 gap-3">
                            <div className="grid gap-1.5 col-span-1">
                                <Label htmlFor="mq-code">Code</Label>
                                <Input
                                    id="mq-code"
                                    value={code}
                                    onChange={(e) => setCode(e.target.value)}
                                    placeholder="PCS"
                                    maxLength={12}
                                    autoFocus
                                />
                            </div>
                            <div className="grid gap-1.5 col-span-2">
                                <Label htmlFor="mq-label">Label</Label>
                                <Input
                                    id="mq-label"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="Pieces"
                                />
                            </div>
                        </div>
                    ) : (
                        <div className="grid gap-1.5">
                            <Label htmlFor="mq-name">Name</Label>
                            <Input
                                id="mq-name"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder={
                                    kind === "category" ? "e.g. Laptops" :
                                    kind === "brand"    ? "e.g. Lenovo" :
                                    kind === "group"    ? "e.g. Laptops" :
                                    /* warranty */        "e.g. 1 year manufacturer"
                                }
                                autoFocus
                            />
                        </div>
                    )}

                    {(kind === "category" || kind === "group") && siblings ? (
                        <div className="grid gap-1.5">
                            <Label>Parent {kind}</Label>
                            <SearchableSelect
                                value={parentId === "" ? null : Number(parentId)}
                                options={treeSelectOptions(siblings)}
                                onChange={(id) => setParentId(id == null ? "" : String(id))}
                                placeholder="— none —"
                            />
                            {kind === "group" ? (
                                <p className="text-xs text-muted-foreground">GST / HSN cascade down from parent when blank below. Path shown as Parent &gt; Child.</p>
                            ) : null}
                        </div>
                    ) : null}

                    {kind === "group" ? (
                        <>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="grid gap-1.5">
                                    <Label>GST rate</Label>
                                    <Select
                                        value={gstRateId || "__none__"}
                                        onValueChange={(v) => setGstRateId(v === "__none__" ? "" : v)}
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="— inherit —" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="__none__">— inherit —</SelectItem>
                                            {(gstRates ?? []).map((g) => (
                                                <SelectItem key={g.id} value={String(g.id)}>{g.label}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="grid gap-1.5">
                                    <Label htmlFor="mq-hsn">HSN code</Label>
                                    <Input
                                        id="mq-hsn"
                                        value={hsnCode}
                                        onChange={(e) => setHsnCode(e.target.value)}
                                        placeholder="e.g. 8471"
                                    />
                                </div>
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Taxability</Label>
                                <Select
                                    value={taxability || "__none__"}
                                    onValueChange={(v) => setTaxability(v === "__none__" ? "" : v)}
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="— inherit —" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__none__">— inherit —</SelectItem>
                                        {TAXABILITY_OPTIONS.map((t) => (
                                            <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </>
                    ) : null}

                    {kind === "warranty" ? (
                        <>
                            <div className="grid gap-1.5">
                                <Label>Warranty type</Label>
                                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Warranty type">
                                    {QUICK_WARRANTY_TYPES.map((wt) => (
                                        <Button
                                            key={wt}
                                            type="button"
                                            size="sm"
                                            role="radio"
                                            aria-checked={warrantyType === wt}
                                            variant={warrantyType === wt ? "default" : "outline"}
                                            onClick={() => setWarrantyType(wt)}
                                        >
                                            {WARRANTY_TYPE_LABEL[wt]}
                                        </Button>
                                    ))}
                                </div>
                                <p className="text-xs text-muted-foreground">Manufacturer + seller (combined): make it on the Warranty terms page.</p>
                            </div>
                            {warrantyType !== "NONE" ? (
                            <div className="grid gap-1.5">
                                <Label htmlFor="mq-days">Duration (days)</Label>
                                <Input
                                    id="mq-days"
                                    value={durationDays}
                                    onChange={(e) => setDurationDays(parseDigitsInput(e.target.value))}
                                    placeholder="e.g. 365 (1 year)"
                                    inputMode="numeric"
                                />
                                <p className="text-xs text-muted-foreground">Leave blank for lifetime / no fixed duration.</p>
                            </div>
                            ) : null}
                            <div className="grid gap-1.5">
                                <Label htmlFor="mq-desc">Description</Label>
                                <Input
                                    id="mq-desc"
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder="Optional notes"
                                />
                            </div>
                        </>
                    ) : null}

                    {kind === "unit" ? (
                        <div className="grid gap-1.5">
                            <Label htmlFor="mq-dec">Decimals</Label>
                            <Input
                                id="mq-dec"
                                value={decimals}
                                onChange={(e) => setDecimals(parseDigitsInput(e.target.value))}
                                inputMode="numeric"
                                className="w-24"
                            />
                            <p className="text-xs text-muted-foreground">0 for whole pieces, 2 for kg, etc.</p>
                        </div>
                    ) : null}

                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <Checkbox checked={isActive} onCheckedChange={(v) => setIsActive(!!v)} />
                        Active
                    </label>
                </div>
                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                        Cancel
                    </Button>
                    <Button type="button" onClick={submit} disabled={saving}>
                        {saving ? "Creating…" : "Create"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

