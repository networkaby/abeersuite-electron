import "server-only";
import { z } from "zod";
import { prisma, prismaWhereSaved } from "@/shared/lib/prisma/prismaClient";
import { isValidGtin } from "@/shared/lib/inventory/productCodes";
import { findSkuCodeCollision } from "@/shared/lib/inventory/codeCollision";

/**
 * The maker's EAN / UPC Claude found for a product (owner, 2026-12-20: "product
 * skill should find EAN and UPC and add to product master if available"). Google
 * matches our listing to other sellers' by it (productFeed.ts). Saved only when
 * the number is proven — a barcode on the wrong product is worse than none:
 * valid check digit, really on the box or an accepted page, ours empty, and on
 * no other product. A saved number is never changed.
 */

/** source: "label" (printed on the box) or the url of an accepted page. */
export const barcodeSchema = z.object({
    value: z.string().trim().transform((v) => v.replace(/[\s-]/g, "")).pipe(z.string().regex(/^\d+$/, "digits only").max(14)),
    source: z.string().trim().min(1).max(500),
});
export type BarcodeFind = z.infer<typeof barcodeSchema>;

type Fill = { kind: "EAN" | "UPC"; value: string };
/** save = write it · problem = staff must look · note = information only · none = already there. */
export type BarcodeVerdict = { save?: Fill; problem?: string; note?: string };

/** UPC-12 and the same number as EAN-13 (a 0 in front) are one barcode. */
const same = (a: string, b: string) => a.replace(/^0+/, "") === b.replace(/^0+/, "");

/** Every valid maker barcode written in `text`; spaces or dashes inside one are fine ("8 904336 812035"). */
export function barcodesIn(text: string): string[] {
    const out: string[] = [];
    for (const m of text.matchAll(/(?<![\d.])\d(?:[ -]?\d){7,12}(?![\d.]*\d)/g)) {
        const v = m[0].replace(/\D/g, "");
        if (isValidGtin(v) && !out.some((x) => same(x, v))) out.push(v);
    }
    return out;
}

/**
 * `text` is what the source really says: the facts read off the box, or the page
 * as the server read it. A page naming several barcodes (colours, pack sizes,
 * "similar items") cannot say which one is ours, so nothing is taken from it.
 */
export async function judgeBarcode(id: number, b: BarcodeFind, src: { site: string; text: string } | null): Promise<BarcodeVerdict> {
    const label = b.source.toLowerCase() === "label";
    const v = b.value;
    if (!isValidGtin(v)) return { note: `Barcode "${v}" is not a valid EAN / UPC — not saved.` };
    if (!src) return { note: `Barcode ${v} not saved: "${b.source}" is not the label or an accepted page.` };
    const seen = barcodesIn(src.text);
    if (!seen.some((x) => same(x, v))) return { note: `Barcode ${v} not found on ${src.site} — not saved.` };
    if (!label && seen.length > 1) return { note: `${src.site} shows ${seen.length} different barcodes — cannot tell which is ours, not saved. Scan it from the box.` };

    const forms = [...new Set([v, v.replace(/^0+/, ""), v.replace(/^0+/, "").padStart(12, "0"), v.padStart(13, "0")])];
    const [p, holders, collision] = await Promise.all([
        prismaWhereSaved().invProduct.findUnique({
            where: { id },
            select: { brand: { select: { name: true } }, codes: { where: { kind: { in: ["EAN", "UPC"] } }, select: { value: true } } },
        }),
        prismaWhereSaved().invProductCode.findMany({ where: { value: { in: forms } }, select: { productId: true, product: { select: { sku: true } } } }),
        findSkuCodeCollision({ codeValues: forms }),
    ]);
    if (!p) return { note: "Product not found." };
    const other = holders.find((h) => h.productId !== id);
    if (other) return { problem: `Barcode ${v} (${src.site}) is already on SKU ${other.product.sku} — same product twice?` };
    if (p.codes.some((c) => same(c.value.replace(/[\s-]/g, ""), v))) return {};
    if (p.codes.length) return { problem: `EAN / UPC is "${p.codes.map((c) => c.value).join(", ")}", ${label ? "the box" : src.site} says ${v} — check.` };
    if (holders.length) return { note: `${v} is already saved under "Barcode" — move it to EAN / UPC so Google gets it.` };
    if (collision) return { note: `Barcode ${v} is the same as a product's SKU — not saved.` };
    // Local (unbranded) goods: many makers sell the same thing, a page's number is some other maker's.
    if (!label && (!p.brand || /unbranded|special|generic/i.test(p.brand.name))) return { note: `Unbranded product — barcode ${v} from ${src.site} not saved, only the one on its own box counts.` };
    return { save: { kind: v.length === 12 ? "UPC" : "EAN", value: v } };
}

/** Write it. false = someone saved the same number in between (the value is unique in the database). */
export async function writeBarcode(id: number, f: Fill): Promise<boolean> {
    try {
        await prisma.invProductCode.create({ data: { productId: id, kind: f.kind, value: f.value } });
        return true;
    } catch (e) {
        if ((e as { code?: string }).code === "P2002") return false;
        throw e;
    }
}
