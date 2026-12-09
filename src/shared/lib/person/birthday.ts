import { z } from "zod";

// A customer's birthday: day + month, year optional (Person.birthDay /
// birthMonth / birthYear). One rule for the office contact page, My Profile
// and Campaigns → Automations → Birthday coupon.

export type Birthday = { day: number; month: number; year: number | null };

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Days in a month, 29 for February (a 29 Feb birthday is allowed). */
const daysIn = (month: number) => [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 31;

/** A birthday as sent by a form, or null to clear it. */
export const birthdaySchema = z
    .object({
        day: z.number().int().min(1).max(31),
        month: z.number().int().min(1).max(12),
        year: z.number().int().min(1900).max(new Date().getFullYear()).nullable(),
    })
    .refine((b) => b.day <= daysIn(b.month), { message: "That day is not in that month" })
    .nullable();

/** The three Person columns for a saved birthday (all null to clear). */
export const birthdayColumns = (b: Birthday | null) => ({ birthDay: b?.day ?? null, birthMonth: b?.month ?? null, birthYear: b?.year ?? null });

/** Read back from the three Person columns. */
export function birthdayOf(p: { birthDay: number | null; birthMonth: number | null; birthYear: number | null }): Birthday | null {
    return p.birthDay && p.birthMonth ? { day: p.birthDay, month: p.birthMonth, year: p.birthYear } : null;
}

/** "12 Mar" or "12 Mar 1990". */
export const birthdayLabel = (b: Birthday) => `${b.day} ${MONTHS[b.month - 1]}${b.year ? ` ${b.year}` : ""}`;

/** The birthday in a given year — 29 Feb falls on 28 Feb when that year has none. */
export function birthdayIn(b: { day: number; month: number }, year: number): { day: number; month: number } {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return b.month === 2 && b.day === 29 && !leap ? { day: 28, month: 2 } : b;
}
