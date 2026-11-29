"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Boxes, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { NumericInput } from "@/shared/components/NumericInput";
import { useRealtimeTopics } from "@/shared/hooks/useRealtimeTopics";
import { extractApiError } from "@/shared/lib/api";
import { confirmAction } from "@/shared/lib/ui/confirmStore";
import { InvProductCombobox, type SelectedProduct } from "@/modules/inventory/components/InvProductCombobox";
import {
    computeBundlePricing,
    round2,
    type BundleDefinitionDTO,
    type BundleDiscountType,
    type BundlePricingSummary,
} from "@/modules/inventory/lib/bundles";

type EnrichedBundle = BundleDefinitionDTO & {
    summary: BundlePricingSummary;
};

type DraftLine = {
    key: number;
    productId: number;
    name: string;
    sku: string | null;
    unit: string;
    qtyStr: string;
    isMandatory: boolean;
    minQtyStr: string;
    unitPriceIncl: number;
    taxRate: number;
    stock: number | null;
    reserved: number;
    weightKg: number | null;
};

type BundleFormState = {
    editingId: number | null;
    productId: number | null;
    productLabel: string;
    discountType: BundleDiscountType;
    discountValueStr: string;
    minKeepPercentStr: string;
    isActive: boolean;
    notes: string;
    lines: DraftLine[];
};

let draftKeySeq = 1;

function newDraftLine(): DraftLine {
    return {
        key: draftKeySeq++,
        productId: 0,
        name: "",
        sku: null,
        unit: "PCS",
        qtyStr: "1",
        isMandatory: true,
        minQtyStr: "1",
        unitPriceIncl: 0,
        taxRate: 0,
        stock: null,
        reserved: 0,
        weightKg: null,
    };
}

function makeEmptyForm(): BundleFormState {
    return {
        editingId: null,
        productId: null,
        productLabel: "",
        discountType: "FIXED",
        discountValueStr: "0",
        minKeepPercentStr: "80",
        isActive: true,
        notes: "",
        lines: [newDraftLine(), newDraftLine()],
    };
}

function formFromBundle(b: EnrichedBundle): BundleFormState {
    return {
        editingId: b.id,
        productId: b.productId,
        productLabel: b.productName,
        discountType: b.discountType,
        discountValueStr: String(b.discountValue),
        minKeepPercentStr: String(b.minKeepPercent),
        isActive: b.isActive,
        notes: b.notes ?? "",
        lines: b.lines.map((l) => ({
            key: draftKeySeq++,
            productId: l.productId,
            name: l.name ?? `#${l.productId}`,
            sku: l.sku ?? null,
            unit: l.unit ?? "PCS",
            qtyStr: String(l.qty),
            isMandatory: l.isMandatory,
            minQtyStr: String(l.minQty),
            unitPriceIncl: l.unitPriceIncl,
            taxRate: l.taxRate ?? 0,
            stock: l.stock ?? null,
            reserved: l.reserved ?? 0,
            weightKg: l.weightKg ?? null,
        })),
    };
}

function fmtMoney(v: number): string {
    return "₹" + Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export function BundlesManager() {
    const [bundles, setBundles] = useState<EnrichedBundle[]>([]);
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState("");
    const [dialogOpen, setDialogOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState<BundleFormState>(() => makeEmptyForm());

    const load = useCallback((silent = false) => {
        axios.get<{ bundles: EnrichedBundle[] }>("/api/pricing-strategy/bundles")
            .then((res) => setBundles(res.data.bundles ?? []))
            .catch(() => {
                if (!silent) toast.error("Failed to load bundles");
            })
            .finally(() => {
                if (!silent) setLoading(false);
            });
    }, []);

    useEffect(() => {
        let active = true;
        axios.get<{ bundles: EnrichedBundle[] }>("/api/pricing-strategy/bundles")
            .then((res) => { if (active) setBundles(res.data.bundles ?? []); })
            .catch(() => { if (active) toast.error("Failed to load bundles"); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, []);
    useRealtimeTopics(["catalogue"], () => load(true));

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return bundles;
        return bundles.filter((b) =>
            b.productName.toLowerCase().includes(q) ||
            (b.productSku ?? "").toLowerCase().includes(q) ||
            b.lines.some((l) => (l.name ?? "").toLowerCase().includes(q)),
        );
    }, [bundles, query]);

    const livePreview = useMemo(() => {
        const discVal = Number(form.discountValueStr) || 0;
        const minPct = Number(form.minKeepPercentStr) || 0;
        const summary = computeBundlePricing({
            discountType: form.discountType,
            discountValue: discVal,
            lines: form.lines
                .filter((l) => l.productId > 0)
                .map((l) => ({
                    productId: l.productId,
                    name: l.name,
                    qty: Number(l.qtyStr) || 0,
                    isMandatory: l.isMandatory,
                    minQty: l.isMandatory ? (Number(l.minQtyStr) || 0) : 0,
                    unitPriceIncl: l.unitPriceIncl,
                    taxRate: l.taxRate,
                    stock: l.stock,
                    reserved: l.reserved,
                    weightKg: l.weightKg,
                })),
        });
        const minKeepRupees = round2((summary.componentSumIncl * Math.min(100, Math.max(0, minPct))) / 100);
        return { summary, minKeepRupees };
    }, [form]);

    function openCreate() {
        setForm(makeEmptyForm());
        setDialogOpen(true);
    }

    function openEdit(b: EnrichedBundle) {
        setForm(formFromBundle(b));
        setDialogOpen(true);
    }

    function updateLine(key: number, patch: Partial<DraftLine>) {
        setForm((prev) => ({
            ...prev,
            lines: prev.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)),
        }));
    }

    function handleComponentPick(key: number, p: SelectedProduct | null) {
        if (!p) {
            updateLine(key, {
                productId: 0,
                name: "",
                sku: null,
                unit: "PCS",
                unitPriceIncl: 0,
                stock: null,
                reserved: 0,
            });
            return;
        }
        updateLine(key, {
            productId: p.id,
            name: p.name,
            sku: p.sku,
            unit: p.unitCode || "PCS",
            unitPriceIncl: p.tagPrice ?? p.salePrice ?? 0,
            stock: p.stock,
            reserved: 0,
        });
    }

    function moveLine(idx: number, dir: -1 | 1) {
        setForm((prev) => {
            const target = idx + dir;
            if (target < 0 || target >= prev.lines.length) return prev;
            const next = [...prev.lines];
            const [item] = next.splice(idx, 1);
            next.splice(target, 0, item);
            return { ...prev, lines: next };
        });
    }

    async function handleSave() {
        if (!form.productId) {
            toast.error("Please pick or create a virtual bundle product first");
            return;
        }
        const activeLines = form.lines.filter((l) => l.productId > 0);
        if (activeLines.length === 0) {
            toast.error("Add at least 1 component product to this bundle");
            return;
        }

        const payload = {
            productId: form.productId,
            discountType: form.discountType,
            discountValue: Number(form.discountValueStr) || 0,
            minKeepPercent: Number(form.minKeepPercentStr) || 0,
            isActive: form.isActive,
            notes: form.notes.trim(),
            lines: activeLines.map((l, idx) => ({
                productId: l.productId,
                qty: Number(l.qtyStr) || 0,
                isMandatory: l.isMandatory,
                minQty: l.isMandatory ? (Number(l.minQtyStr) || 0) : 0,
                sortOrder: idx,
            })),
        };

        setSaving(true);
        try {
            if (form.editingId) {
                await axios.patch(`/api/pricing-strategy/bundles/${form.editingId}`, payload);
                toast.success("Bundle updated");
            } else {
                await axios.post("/api/pricing-strategy/bundles", payload);
                toast.success("Bundle created");
            }
            setDialogOpen(false);
            load(true);
        } catch (err) {
            toast.error(extractApiError(err, "Failed to save bundle"));
        } finally {
            setSaving(false);
        }
    }

    async function handleToggleActive(b: EnrichedBundle, nextActive: boolean) {
        try {
            await axios.patch(`/api/pricing-strategy/bundles/${b.id}`, { isActive: nextActive });
            setBundles((prev) => prev.map((x) => (x.id === b.id ? { ...x, isActive: nextActive } : x)));
            toast.success(nextActive ? "Bundle activated" : "Bundle deactivated");
        } catch (err) {
            toast.error(extractApiError(err, "Failed to update bundle status"));
        }
    }

    async function handleDelete(b: EnrichedBundle) {
        const ok = await confirmAction({
            title: "Delete Bundle?",
            body: `Remove bundle recipe for "${b.productName}"? Component products are not affected.`,
            confirmLabel: "Delete",
            destructive: true,
        });
        if (!ok) return;
        try {
            await axios.delete(`/api/pricing-strategy/bundles/${b.id}`);
            toast.success("Bundle deleted");
            load(true);
        } catch (err) {
            toast.error(extractApiError(err, "Cannot delete bundle"));
        }
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
                        <Boxes className="h-5 w-5 text-primary" />
                        Product Bundles (Kits / Sets)
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        Define virtual kit sets whose prices and stock compute live from their component products. Editing or partial returns follow each bundle&apos;s mandatory items &amp; minimum % rule.
                    </p>
                </div>
                <Button onClick={openCreate}>
                    <Plus className="h-4 w-4 mr-1.5" />
                    New Bundle
                </Button>
            </div>

            <div className="flex items-center gap-2 max-w-sm">
                <div className="relative flex-1">
                    <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
                    <Input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search bundles or component items…"
                        className="pl-8"
                    />
                </div>
                <Badge variant="outline">{filtered.length} bundle{filtered.length === 1 ? "" : "s"}</Badge>
            </div>

            {loading ? (
                <div className="text-sm text-muted-foreground py-8 text-center">Loading bundles…</div>
            ) : filtered.length === 0 ? (
                <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
                    No bundles found. Click <strong>New Bundle</strong> to group components into a kit.
                </div>
            ) : (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {filtered.map((b) => {
                        const mandatoryCount = b.lines.filter((l) => l.isMandatory).length;
                        const optionalCount = b.lines.length - mandatoryCount;
                        return (
                            <div
                                key={b.id}
                                className="rounded-lg border bg-card p-4 flex flex-col justify-between gap-3"
                            >
                                <div className="space-y-2">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <div className="font-semibold truncate" title={b.productName}>
                                                {b.productName}
                                            </div>
                                            {b.productSku && (
                                                <div className="text-xs text-muted-foreground font-mono">
                                                    {b.productSku}
                                                </div>
                                            )}
                                        </div>
                                        <Switch
                                            checked={b.isActive}
                                            onCheckedChange={(chk) => handleToggleActive(b, chk)}
                                            aria-label={`Toggle ${b.productName} active`}
                                        />
                                    </div>

                                    <div className="flex items-baseline gap-2 flex-wrap">
                                        <span className="text-lg font-bold text-primary">
                                            {fmtMoney(b.summary.bundlePriceIncl)}
                                        </span>
                                        {b.summary.discountIncl > 0 && (
                                            <>
                                                <span className="text-xs line-through text-muted-foreground">
                                                    {fmtMoney(b.summary.componentSumIncl)}
                                                </span>
                                                <Badge variant="secondary" className="text-xs">
                                                    Save {fmtMoney(b.summary.discountIncl)} ({b.discountType === "PERCENT" ? `${b.discountValue}%` : `${b.summary.effectivePercent}%`})
                                                </Badge>
                                            </>
                                        )}
                                    </div>

                                    <div className="flex items-center gap-1.5 flex-wrap text-xs">
                                        <Badge variant={b.summary.inStock ? "outline" : "destructive"}>
                                            {b.summary.inStock ? `${b.summary.availableSets} sets available` : "Out of stock"}
                                        </Badge>
                                        <Badge variant="outline">
                                            Min {b.minKeepPercent}% rule · {mandatoryCount} mandatory{optionalCount > 0 ? `, ${optionalCount} optional` : ""}
                                        </Badge>
                                    </div>

                                    <ul className="text-xs text-muted-foreground space-y-1 pt-1 border-t">
                                        {b.lines.map((l) => {
                                            const free = Math.max(0, (l.stock ?? 0) - (l.reserved ?? 0));
                                            return (
                                                <li key={l.productId} className="flex items-center justify-between gap-2">
                                                    <span className="truncate">
                                                        {l.qty}× {l.name ?? `#${l.productId}`}
                                                        {l.isMandatory ? (
                                                            <span className="text-[10px] text-amber-600 dark:text-amber-400 ml-1">
                                                                (min {l.minQty})
                                                            </span>
                                                        ) : (
                                                            <span className="text-[10px] text-muted-foreground ml-1">(opt)</span>
                                                        )}
                                                    </span>
                                                    <span className="shrink-0 tabular-nums">
                                                        {fmtMoney(l.unitPriceIncl * l.qty)} · av {free}
                                                    </span>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>

                                <div className="flex items-center justify-end gap-1.5 pt-2 border-t">
                                    <Button variant="ghost" size="sm" onClick={() => openEdit(b)}>
                                        <Pencil className="h-3.5 w-3.5 mr-1" />
                                        Edit
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="text-destructive hover:text-destructive"
                                        onClick={() => handleDelete(b)}
                                    >
                                        <Trash2 className="h-3.5 w-3.5 mr-1" />
                                        Delete
                                    </Button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-4xl">
                    <DialogHeader className="border-b px-5 py-3.5 pr-12">
                        <DialogTitle>{form.editingId ? "Edit Bundle" : "New Product Bundle"}</DialogTitle>
                    </DialogHeader>

                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                            <div className="md:col-span-6 space-y-1.5 min-w-0">
                                <Label className="text-xs whitespace-nowrap">Virtual Bundle Product *</Label>
                                {form.editingId != null ? (
                                    <Input className="h-9" value={form.productLabel} disabled />
                                ) : (
                                    <div className="flex h-9 items-center rounded-md border border-input bg-background px-3 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/50">
                                        <InvProductCombobox
                                            className="w-full"
                                            value={form.productId}
                                            onChange={(p) =>
                                                setForm((prev) => ({
                                                    ...prev,
                                                    productId: p?.id ?? null,
                                                    productLabel: p?.name ?? "",
                                                }))
                                            }
                                            placeholder="Pick existing virtual product or click + to create…"
                                            allowCreate={true}
                                            offer="virtual"
                                        />
                                    </div>
                                )}
                                <p className="text-[11px] text-muted-foreground">
                                    Pick or create a product with no physical stock (it shows on Shop &amp; quick billing search, and clears stock to null).
                                </p>
                            </div>

                            <div className="md:col-span-2 space-y-1.5 min-w-0">
                                <Label className="text-xs whitespace-nowrap">Discount Type</Label>
                                <Select
                                    value={form.discountType}
                                    onValueChange={(v) =>
                                        setForm((prev) => ({ ...prev, discountType: v as BundleDiscountType }))
                                    }
                                >
                                    <SelectTrigger className="h-9 w-full">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="FIXED">₹ Fixed</SelectItem>
                                        <SelectItem value="PERCENT">% Percent</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="md:col-span-2 space-y-1.5 min-w-0">
                                <Label className="text-xs whitespace-nowrap">
                                    {form.discountType === "PERCENT" ? "Discount %" : "Discount ₹"}
                                </Label>
                                <NumericInput
                                    mode="decimal"
                                    min={0}
                                    max={form.discountType === "PERCENT" ? 100 : undefined}
                                    className="h-9"
                                    value={form.discountValueStr}
                                    onValueChange={(v) => setForm((prev) => ({ ...prev, discountValueStr: v }))}
                                />
                            </div>

                            <div className="md:col-span-2 space-y-1.5 min-w-0">
                                <Label className="text-xs whitespace-nowrap">Min Keep %</Label>
                                <NumericInput
                                    mode="decimal"
                                    min={0}
                                    max={100}
                                    className="h-9"
                                    value={form.minKeepPercentStr}
                                    onValueChange={(v) => setForm((prev) => ({ ...prev, minKeepPercentStr: v }))}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end">
                            <div className="md:col-span-8 space-y-1.5 min-w-0">
                                <Label className="text-xs">Notes</Label>
                                <Input
                                    className="h-9"
                                    value={form.notes}
                                    onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                                    placeholder="Optional internal/pack description…"
                                />
                            </div>
                            <div className="md:col-span-4 flex h-9 items-center gap-2 rounded-md border border-border/70 bg-muted/20 px-3">
                                <Switch
                                    id="bundle-active-switch"
                                    checked={form.isActive}
                                    onCheckedChange={(chk) => setForm((prev) => ({ ...prev, isActive: chk }))}
                                />
                                <Label htmlFor="bundle-active-switch" className="text-xs cursor-pointer">
                                    Active on billing &amp; Shop
                                </Label>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <Label className="text-xs">
                                    Component Products ({form.lines.filter((l) => l.productId > 0).length})
                                </Label>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setForm((prev) => ({ ...prev, lines: [...prev.lines, newDraftLine()] }))}
                                >
                                    <Plus className="h-3.5 w-3.5 mr-1" />
                                    Add Item
                                </Button>
                            </div>

                            <div className="rounded-md border divide-y">
                                {form.lines.map((line, idx) => (
                                    <div key={line.key} className="p-2.5 grid grid-cols-1 gap-2 md:grid-cols-12 items-center">
                                        <div className="md:col-span-5 min-w-0">
                                            <div className="flex h-8 items-center rounded-md border border-input bg-background px-2.5 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/50">
                                                <InvProductCombobox
                                                    className="w-full"
                                                    value={line.productId || null}
                                                    onChange={(p) => handleComponentPick(line.key, p)}
                                                    placeholder="Search component item…"
                                                    allowCreate={false}
                                                    offer="stocked"
                                                />
                                            </div>
                                        </div>

                                        <div className="md:col-span-2 flex items-center gap-1.5 min-w-0">
                                            <span className="text-[11px] text-muted-foreground shrink-0">Qty</span>
                                            <NumericInput
                                                mode="decimal"
                                                min={0.001}
                                                className="h-8 min-w-0"
                                                value={line.qtyStr}
                                                onValueChange={(v) => updateLine(line.key, { qtyStr: v })}
                                            />
                                        </div>

                                        <div className="md:col-span-2 flex items-center gap-1.5 min-w-0">
                                            <Switch
                                                checked={line.isMandatory}
                                                onCheckedChange={(chk) =>
                                                    updateLine(line.key, {
                                                        isMandatory: chk,
                                                        minQtyStr: chk ? (Number(line.minQtyStr) > 0 ? line.minQtyStr : "1") : "0",
                                                    })
                                                }
                                            />
                                            <span className="text-xs whitespace-nowrap">
                                                {line.isMandatory ? "Mandatory" : "Optional"}
                                            </span>
                                        </div>

                                        <div className="md:col-span-2 flex items-center gap-1.5 min-w-0">
                                            <span className="text-[11px] text-muted-foreground shrink-0">Min</span>
                                            <NumericInput
                                                mode="decimal"
                                                min={0}
                                                className="h-8 min-w-0"
                                                disabled={!line.isMandatory}
                                                value={line.isMandatory ? line.minQtyStr : "0"}
                                                onValueChange={(v) => updateLine(line.key, { minQtyStr: v })}
                                            />
                                        </div>

                                        <div className="md:col-span-1 flex items-center justify-end gap-0.5">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7"
                                                disabled={idx === 0}
                                                onClick={() => moveLine(idx, -1)}
                                                aria-label="Move up"
                                            >
                                                <ArrowUp className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7"
                                                disabled={idx === form.lines.length - 1}
                                                onClick={() => moveLine(idx, 1)}
                                                aria-label="Move down"
                                            >
                                                <ArrowDown className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 text-destructive"
                                                disabled={form.lines.length <= 1}
                                                onClick={() =>
                                                    setForm((prev) => ({
                                                        ...prev,
                                                        lines: prev.lines.filter((x) => x.key !== line.key),
                                                    }))
                                                }
                                                aria-label="Remove item"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="rounded-lg bg-muted/50 p-3 grid gap-3 sm:grid-cols-4 text-sm">
                            <div>
                                <div className="text-xs text-muted-foreground">Components Total</div>
                                <div className="font-semibold">{fmtMoney(livePreview.summary.componentSumIncl)}</div>
                            </div>
                            <div>
                                <div className="text-xs text-muted-foreground">Bundle Discount</div>
                                <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                                    -{fmtMoney(livePreview.summary.discountIncl)} ({livePreview.summary.effectivePercent}%)
                                </div>
                            </div>
                            <div>
                                <div className="text-xs text-muted-foreground">Bundle Net Price</div>
                                <div className="font-bold text-primary">{fmtMoney(livePreview.summary.bundlePriceIncl)}</div>
                            </div>
                            <div>
                                <div className="text-xs text-muted-foreground">Min Kept Value / Sets</div>
                                <div className="font-semibold">
                                    {fmtMoney(livePreview.minKeepRupees)} · {livePreview.summary.availableSets} sets
                                </div>
                            </div>
                        </div>
                    </div>

                    <DialogFooter className="border-t px-5 py-3">
                        <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
                            Cancel
                        </Button>
                        <Button onClick={handleSave} disabled={saving}>
                            {saving ? "Saving…" : form.editingId ? "Update Bundle" : "Create Bundle"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
