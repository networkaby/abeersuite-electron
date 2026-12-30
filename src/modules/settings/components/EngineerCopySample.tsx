"use client";

import { useState } from "react";
import ReceiptPreview from "@/shared/components/print/ReceiptPreview";
import { EngineerCopyBody, engineerCopyTemplate } from "@/shared/components/print/EngineerCopyBody";
import type { PaperFormat, VoucherTemplateDefaults } from "@/shared/lib/print/voucherTemplateDefaults";
import { buildSampleForKind, SAMPLE_ENGINEER_COPY } from "@/modules/settings/lib/voucherTemplateSamples";
import { Button } from "@/components/ui/button";

const FORMATS: { value: PaperFormat; label: string }[] = [
    { value: "THERMAL_80MM", label: "Thermal" },
    { value: "A4", label: "A4" },
];

/** Print Templates → Engineer Copy: a sample to look at, nothing to edit. The slip has
 *  no template row of its own; paper width and font are the Repair Ticket template's. */
export function EngineerCopySample({ template }: { template: VoucherTemplateDefaults }) {
    const [format, setFormat] = useState<PaperFormat>("THERMAL_80MM");
    return (
        <section className="min-w-0 space-y-3 self-start rounded-lg border bg-card p-4">
            <header className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="text-sm font-semibold">Engineer Copy sample</h2>
                    <p className="text-xs text-muted-foreground">
                        Main details only; write notes on the blank back. Print it from a repair ticket.
                    </p>
                </div>
                <div role="group" aria-label="Paper format" className="flex gap-1">
                    {FORMATS.map((f) => (
                        <Button
                            key={f.value}
                            type="button"
                            size="sm"
                            variant={format === f.value ? "default" : "outline"}
                            aria-pressed={format === f.value}
                            onClick={() => setFormat(f.value)}
                        >
                            {f.label}
                        </Button>
                    ))}
                </div>
            </header>
            <div className="overflow-x-auto rounded-md bg-muted/20 p-4">
                <div className="mx-auto w-fit">
                    <ReceiptPreview
                        format={format}
                        template={engineerCopyTemplate(template)}
                        sample={{ ...buildSampleForKind("REPAIR_TICKET"), reference: SAMPLE_ENGINEER_COPY.ticketNo }}
                        body={<EngineerCopyBody data={SAMPLE_ENGINEER_COPY} thermal={format === "THERMAL_80MM"} />}
                        previewMode
                        previewFill
                    />
                </div>
            </div>
        </section>
    );
}
