"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { useRealtimeTopics } from "@/shared/hooks/useRealtimeTopics";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Workflow, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { TableEmptyRow, TableLoadingRow } from "@/shared/components/DataTableStates";
import { useDeleteWithConfirm, useListSearch } from "@/shared/hooks";
import { ListSearchInput } from "@/shared/components/ListSearchInput";
import { InvProductCombobox } from "@/modules/inventory/components/InvProductCombobox";

type LineForm = { productId: number; qty: string };

type Row = {
    id:              number;
    name:            string;
    description:     string | null;
    outputProductId: number;
    outputQty:       string;
    isActive:        boolean;
    outputProduct:   { id: number; sku: string; name: string; unit: { code: string } } | null;
    lines:           {
        id: number;
        productId: number;
        qty: string;
        isOutput: boolean;
        product: { id: number; sku: string; name: string; unit: { code: string } };
    }[];
};

const emptyForm = {
    name:            "",
    description:     "",
    outputProductId: 0,
    outputQty:       "1",
    isActive:        true,
    lines:           [{ productId: 0, qty: "1" }] as LineForm[],
    /** Extra products the recipe makes, after the main output (owner, 2026-11-29). */
    outputs:         [] as LineForm[],
};

export default function InventoryBomsPage() {
    const [rows, setRows] = useState<Row[]>([]);
    const { query, setQuery, filtered } = useListSearch(rows, (r) => `${r.name} ${r.description ?? ""} ${r.outputProduct?.sku ?? ""} ${r.outputProduct?.name ?? ""}`);
    const [loading, setLoading] = useState(true);
    const [adding, setAdding] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);

    // No `setLoading(true)` here — the spinner is for the first load only.
    // Re-showing it after every save blanked the list (blink).
    const load = () => {
        axios
            .get<Row[]>("/api/inventory/boms")
            .then((r) => setRows(r.data))
            .catch(() => toast.error("Failed to load BOMs"))
            .finally(() => setLoading(false));
    };
    useEffect(load, []);

    useRealtimeTopics(["catalogue"], load);

    const cancel = () => {
        setAdding(false);
        setEditId(null);
        setForm(emptyForm);
    };

    const startEdit = (r: Row) => {
        setAdding(false);
        setEditId(r.id);
        setForm({
            name:            r.name,
            description:     r.description ?? "",
            outputProductId: r.outputProductId,
            outputQty:       String(r.outputQty),
            isActive:        r.isActive,
            lines:           r.lines.some((l) => !l.isOutput)
                ? r.lines.filter((l) => !l.isOutput).map((l) => ({ productId: l.productId, qty: String(l.qty) }))
                : [{ productId: 0, qty: "1" }],
            outputs:         r.lines.filter((l) => l.isOutput).map((l) => ({ productId: l.productId, qty: String(l.qty) })),
        });
    };

    const updateLine = (i: number, patch: Partial<LineForm>) =>
        setForm((f) => ({ ...f, lines: f.lines.map((l, idx) => idx === i ? { ...l, ...patch } : l) }));
    const addLine    = () => setForm((f) => ({ ...f, lines: [...f.lines, { productId: 0, qty: "1" }] }));
    const removeLine = (i: number) => setForm((f) => ({ ...f, lines: f.lines.filter((_, idx) => idx !== i) }));
    const updateOutput = (i: number, patch: Partial<LineForm>) =>
        setForm((f) => ({ ...f, outputs: f.outputs.map((l, idx) => idx === i ? { ...l, ...patch } : l) }));
    const addOutput    = () => setForm((f) => ({ ...f, outputs: [...f.outputs, { productId: 0, qty: "1" }] }));
    const removeOutput = (i: number) => setForm((f) => ({ ...f, outputs: f.outputs.filter((_, idx) => idx !== i) }));

    const save = async () => {
        if (!form.name.trim()) { toast.error("Name is required"); return; }
        if (!form.outputProductId) { toast.error("Output product is required"); return; }
        const outQty = parseFloat(form.outputQty);
        if (!(outQty > 0)) { toast.error("Output qty must be > 0"); return; }
        const clean = (ls: LineForm[], isOutput: boolean) => ls
            .map((l) => ({ productId: l.productId, qty: parseFloat(l.qty) || 0, isOutput }))
            .filter((l) => l.productId > 0 && l.qty > 0);
        const materials = clean(form.lines, false);
        if (materials.length === 0) { toast.error("At least one material is required"); return; }
        const lines = [...materials, ...clean(form.outputs, true)];

        setSaving(true);
        try {
            const payload = {
                name:            form.name.trim(),
                description:     form.description.trim() || null,
                outputProductId: form.outputProductId,
                outputQty:       outQty,
                isActive:        form.isActive,
                lines,
            };
            if (adding) {
                await axios.post("/api/inventory/boms", payload);
                toast.success("BOM created");
            } else if (editId != null) {
                await axios.patch(`/api/inventory/boms/${editId}`, payload);
                toast.success("BOM updated");
            }
            cancel();
            load();
        } catch (e: unknown) {
            toast.error(axios.isAxiosError(e) ? e.response?.data?.error : "Save failed");
        } finally {
            setSaving(false);
        }
    };

    const { remove: del } = useDeleteWithConfirm({
        url: (id) => `/api/inventory/boms/${id}`,
        message: () => "Delete this BOM? It will be removed permanently. (Used BOMs can't be deleted — deactivate instead.)",
        errorMessage: "Delete failed",
        onSuccess: () => load(),
    });

    return (
        <div className="flex h-full flex-col gap-3 overflow-hidden p-4">
            <div className="flex flex-none flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 className="text-xl font-semibold tracking-tight flex items-center gap-2">
                        <Workflow className="size-5" aria-hidden />
                        Bill of Materials
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        Recipes that the Manufacturing Journal can auto-fill from — define the output product and the
                        consumption line items. The journal scales consumption proportionally when you change the target output qty.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                <ListSearchInput value={query} onChange={setQuery} placeholder="Search BOMs…" />
                <Button type="button" onClick={() => { setForm(emptyForm); setEditId(null); setAdding(true); }} disabled={adding || editId != null}>
                    <Plus className="size-4" />
                    New BOM
                </Button>
                </div>
            </div>

            <Dialog open={adding || editId != null} onOpenChange={(v) => { if (!v) cancel(); }}>
                <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-4xl">
                    <DialogTitle className="sr-only">{adding ? "New recipe" : "Edit recipe"}</DialogTitle>
                    <div className="flex items-center justify-between gap-3 rounded-t-xl border-b border-border bg-primary/5 px-4 py-2.5 pr-12">
                        <div className="flex items-center gap-2">
                            <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-primary">
                                <Workflow className="size-4" aria-hidden />
                            </span>
                            <p className="text-sm font-semibold">{adding ? "New recipe" : "Edit recipe"}</p>
                        </div>
                        <label className="flex cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-xs">
                            <input type="checkbox" className="accent-primary" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} />
                            {form.isActive ? "Active — shown in Manufacturing Journal" : "Inactive — hidden from the journal"}
                        </label>
                    </div>

                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                            <div className="space-y-1 md:col-span-4">
                                <Label className="text-xs text-muted-foreground">Recipe name *</Label>
                                <Input
                                    className="h-9"
                                    value={form.name}
                                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                                    placeholder="e.g. Assembled PC (basic config)"
                                />
                            </div>
                            <div className="space-y-1 md:col-span-8">
                                <Label className="text-xs text-muted-foreground">Description</Label>
                                <Input
                                    className="h-9"
                                    value={form.description}
                                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                                    placeholder="Optional notes about this recipe"
                                />
                            </div>
                        </div>

                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                            <div className="mb-2 flex items-center justify-between">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                                    Makes <span className="ml-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 normal-case tracking-normal">{1 + form.outputs.length}</span>
                                </p>
                                <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={addOutput}>
                                    <Plus className="size-3.5" /> Add output
                                </Button>
                            </div>
                            <div className="flex items-center gap-2">
                                <div className="min-w-0 flex-1">
                                    <InvProductCombobox
                                        value={form.outputProductId || null}
                                        onChange={(p) => setForm((f) => ({ ...f, outputProductId: p?.id ?? 0 }))}
                                        placeholder="Output product — type SKU, name or barcode…"
                                        allowCreate={false}
                                    />
                                </div>
                                <span className="text-xs text-muted-foreground">Qty</span>
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    aria-label="Output qty"
                                    title="Reference qty — consumption is scaled proportionally on the journal."
                                    value={form.outputQty}
                                    onChange={(e) => setForm((f) => ({ ...f, outputQty: e.target.value }))}
                                    className="h-9 w-20 rounded-md border border-input bg-background px-2 text-right text-sm font-medium tabular-nums"
                                />
                                <span className="w-6" />
                            </div>
                            {form.outputs.map((o, i) => (
                                <div key={i} className="mt-1.5 flex items-center gap-2">
                                    <div className="min-w-0 flex-1">
                                        <InvProductCombobox
                                            value={o.productId || null}
                                            onChange={(p) => updateOutput(i, { productId: p?.id ?? 0 })}
                                            placeholder="Also makes — type SKU, name or barcode…"
                                            allowCreate={false}
                                        />
                                    </div>
                                    <span className="text-xs text-muted-foreground">Qty</span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        aria-label="Output qty"
                                        value={o.qty}
                                        onChange={(e) => updateOutput(i, { qty: e.target.value })}
                                        className="h-9 w-20 rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums"
                                    />
                                    <Button onClick={() => removeOutput(i)} variant="ghost" size="icon-xs" aria-label="Remove output" className="text-muted-foreground hover:text-destructive">
                                        <X size={14} />
                                    </Button>
                                </div>
                            ))}
                        </div>

                        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                            <div className="mb-2 flex items-center justify-between">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                                    Uses <span className="ml-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 normal-case tracking-normal">{form.lines.length}</span>
                                </p>
                                <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={addLine}>
                                    <Plus className="size-3.5" /> Add material
                                </Button>
                            </div>
                            <div className="space-y-1.5">
                                {form.lines.map((line, i) => (
                                    <div key={i} className="flex items-center gap-2 rounded-md bg-background px-2 py-1 ring-1 ring-border">
                                        <span className="w-5 text-center text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                                        <div className="min-w-0 flex-1">
                                            <InvProductCombobox
                                                value={line.productId || null}
                                                onChange={(p) => updateLine(i, { productId: p?.id ?? 0 })}
                                                placeholder="Material — type SKU, name or barcode…"
                                                allowCreate={false}
                                            />
                                        </div>
                                        <span className="text-xs text-muted-foreground">Qty</span>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            aria-label="Qty"
                                            value={line.qty}
                                            onChange={(e) => updateLine(i, { qty: e.target.value })}
                                            className="h-8 w-20 rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums"
                                        />
                                        <Button
                                            onClick={() => removeLine(i)}
                                            variant="ghost"
                                            size="icon-xs"
                                            aria-label="Remove line"
                                            disabled={form.lines.length <= 1}
                                            className="text-muted-foreground hover:text-destructive"
                                        >
                                            <X size={14} />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="flex justify-end gap-2 rounded-b-xl border-t border-border bg-muted/30 px-4 py-2.5">
                        <Button type="button" size="sm" variant="ghost" onClick={cancel}>Cancel</Button>
                        <Button type="button" size="sm" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save recipe"}</Button>
                    </div>
                </DialogContent>
            </Dialog>

            <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border bg-card shadow-sm [&_[data-slot=table-container]]:overflow-x-visible">
                <Table>
                    <TableHeader className="sticky top-0 z-20 bg-muted [&_th]:bg-muted [&_th]:text-xs [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted-foreground">
                        <TableRow>
                            <TableHead>Recipe</TableHead>
                            <TableHead>Makes</TableHead>
                            <TableHead className="text-right">Qty</TableHead>
                            <TableHead>Uses</TableHead>
                            <TableHead className="w-24" />
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {loading ? (
                            <TableLoadingRow colSpan={5} />
                        ) : rows.length === 0 ? (
                            <TableEmptyRow colSpan={5} message="No BOMs yet — create one to enable BOM-driven manufacturing journals." />
                        ) : filtered.length === 0 ? (
                            <TableEmptyRow colSpan={5} message={`No BOMs match "${query.trim()}".`} />
                        ) : (
                            filtered.map((r) => (
                                <TableRow key={r.id} className={`${editId === r.id ? "bg-primary/5" : ""} ${r.isActive ? "" : "opacity-60"}`}>
                                    <TableCell className="font-medium">
                                        {r.name}
                                        {!r.isActive && <Badge variant="outline" className="ml-2">inactive</Badge>}
                                        {r.description ? <p className="text-xs font-normal text-muted-foreground">{r.description}</p> : null}
                                    </TableCell>
                                    <TableCell className="text-sm">
                                        {r.outputProduct ? (
                                            <span>
                                                <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-xs text-emerald-700 dark:text-emerald-400">{r.outputProduct.sku}</span>{" "}
                                                {r.outputProduct.name}
                                                {r.lines.filter((l) => l.isOutput).map((l) => (
                                                    <span key={l.id} className="block text-xs text-muted-foreground">+ {Number(l.qty)} × {l.product.name}</span>
                                                ))}
                                            </span>
                                        ) : (
                                            <span className="text-muted-foreground">—</span>
                                        )}
                                    </TableCell>
                                    <TableCell className="text-right font-medium tabular-nums">{Number(r.outputQty)}</TableCell>
                                    <TableCell className="max-w-[28rem] whitespace-normal text-xs text-muted-foreground">
                                        {r.lines.filter((l) => !l.isOutput).map((l) => `${Number(l.qty)} × ${l.product.name}`).join(" · ")}
                                    </TableCell>
                                    <TableCell className="space-x-1 text-right">
                                        <Button type="button" variant="ghost" size="icon-sm" aria-label="Edit" onClick={() => startEdit(r)}>
                                            <Pencil className="size-4" />
                                        </Button>
                                        <Button type="button" variant="ghost" size="icon-sm" aria-label="Delete" className="hover:text-destructive" onClick={() => del(r.id)}>
                                            <Trash2 className="size-4" />
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}
