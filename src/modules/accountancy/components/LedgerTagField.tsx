"use client";

// The ledger's Tag: a system name ("Freight Charges*" …) the ledger answers to
// for automatic posting, whatever the ledger is called. One ledger per tag —
// the API refuses a tag another ledger holds. Suggestions come from the one
// list in systemLedgers.ts, so the spelling is always right.

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SYSTEM_LEDGER, SYSTEM_LEDGER_PURPOSE, type SystemLedgerKey } from "@/shared/lib/accountancy/systemLedgers";

const LIST_ID = "system-ledger-tags";

export function LedgerTagField({ value, onChange, onEnter }: {
    value: string;
    onChange: (v: string) => void;
    onEnter?: () => void;
}) {
    return (
        <div className="space-y-1.5 col-span-2">
            <Label>
                Tag <span className="font-normal text-muted-foreground">— optional, system name</span>
            </Label>
            <Input
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder="e.g. Freight Charges*"
                list={LIST_ID}
                onKeyDown={(e) => { if (e.key === "Enter") onEnter?.(); }}
            />
            <datalist id={LIST_ID}>
                {(Object.keys(SYSTEM_LEDGER) as SystemLedgerKey[]).map((k) => (
                    <option key={k} value={SYSTEM_LEDGER[k]}>{SYSTEM_LEDGER_PURPOSE[k]}</option>
                ))}
            </datalist>
            <p className="text-[11px] text-muted-foreground">
                Names ending in * are system names: the app posts sales, purchases, GST, shipping,
                discount and round-off to the ledger with that name or tag. Leave blank for an ordinary ledger.
            </p>
        </div>
    );
}
