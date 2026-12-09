"use client";

import { Input } from "@/components/ui/input";
import { parseDigitsInput } from "@/shared/lib/format/parseNumericInput";
import { MONTHS, type Birthday } from "@/shared/lib/person/birthday";

const selectClass = "h-9 rounded-md border bg-background px-2 text-sm";

/**
 * Day + month + optional year. A half-filled birthday (day without month)
 * reports null, so a form never saves half of one. Year is typed, kept to
 * digits, and dropped unless it has four.
 */
export function BirthdayInput({
    value,
    onChange,
    disabled,
    id,
}: {
    value: { day: string; month: string; year: string };
    onChange: (v: { day: string; month: string; year: string }) => void;
    disabled?: boolean;
    id?: string;
}) {
    return (
        <div className="flex flex-wrap items-center gap-2" id={id}>
            <select className={selectClass} value={value.day} disabled={disabled} onChange={(e) => onChange({ ...value, day: e.target.value })} aria-label="Day">
                <option value="">Day</option>
                {Array.from({ length: 31 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                        {i + 1}
                    </option>
                ))}
            </select>
            <select className={selectClass} value={value.month} disabled={disabled} onChange={(e) => onChange({ ...value, month: e.target.value })} aria-label="Month">
                <option value="">Month</option>
                {MONTHS.map((m, i) => (
                    <option key={m} value={i + 1}>
                        {m}
                    </option>
                ))}
            </select>
            <Input
                className="w-24"
                type="text"
                inputMode="numeric"
                placeholder="Year (optional)"
                maxLength={4}
                value={value.year}
                disabled={disabled}
                onChange={(e) => onChange({ ...value, year: parseDigitsInput(e.target.value).slice(0, 4) })}
                aria-label="Year"
            />
        </div>
    );
}

/** Form text ↔ Birthday. */
export const birthdayText = (b: Birthday | null) => ({ day: b ? String(b.day) : "", month: b ? String(b.month) : "", year: b?.year ? String(b.year) : "" });
export function birthdayFromText(v: { day: string; month: string; year: string }): Birthday | null {
    const day = Number(v.day);
    const month = Number(v.month);
    if (!day || !month) return null;
    return { day, month, year: v.year.length === 4 ? Number(v.year) : null };
}
