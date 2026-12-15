import { randomBytes } from "crypto";
import { slugify } from "@/shared/lib/format/slugify";
import { prismaWhereSaved } from "@/shared/lib/prisma/prismaClient";

// Product photo naming + meta (owner, 2026-12-15).
//
// Every product photo we store in Cloudinary gets a readable file name and its
// own meta, so Google Images, the shopping feeds and a Cloudinary search can
// tell what it shows:
//
//   name:  <brand>-<product-name>-<sku>-<4 random>   e.g. foxcom-gaming-keyboard-foxcom0033-k3f9
//   alt / caption: the product name (brand in front when the name lacks it)
//   sku, brand, credit: in Cloudinary "context"
//   tags:  product, sku-<sku>, brand-<brand>
//
// The random tail keeps two photos of one product apart without counting the
// gallery (two uploads at once would race for the same number). The shop's
// domain is NOT put in the name: Google reads it from the page, not the file,
// and it only makes the name longer. It goes in the credit instead.

export const PHOTO_CREDIT = "Network Service, networkservice.in";

export interface PhotoMeta {
    /** Cloudinary public_id, without the folder. */
    publicId: string;
    /** Cloudinary `context`: key=value pairs joined with |, = and | escaped. */
    context: string;
    /** Cloudinary `tags`, comma-joined. */
    tags: string;
}

const esc = (v: string) => v.replace(/[\\|=]/g, (c) => `\\${c}`);

/** Pure builder — the name and meta for one new photo of this product. */
export function productPhotoMeta(p: { name: string; sku: string; brand?: string | null }, tail = randomBytes(2).toString("hex")): PhotoMeta {
    const brand = p.brand?.trim() || "";
    const startsWithBrand = brand && p.name.toLowerCase().startsWith(brand.toLowerCase());
    const title = startsWithBrand || !brand ? p.name : `${brand} ${p.name}`;
    const sku = slugify(p.sku);
    const base = slugify(title, { maxLength: 80 });
    const publicId = [base, sku && !base.endsWith(sku) ? sku : "", tail].filter(Boolean).join("-");
    const ctx: Record<string, string> = { alt: title, caption: title, sku: p.sku, credit: PHOTO_CREDIT };
    if (brand) ctx.brand = brand;
    const context = Object.entries(ctx).map(([k, v]) => `${k}=${esc(v)}`).join("|");
    const tags = ["product", sku && `sku-${sku}`, brand && `brand-${slugify(brand)}`].filter(Boolean).join(",");
    return { publicId, context, tags };
}

/** Name + meta for a new photo of product `id`; null when the product is not found. */
export async function productPhotoMetaFor(id: number): Promise<PhotoMeta | null> {
    const p = await prismaWhereSaved().invProduct.findUnique({
        where: { id },
        select: { name: true, sku: true, brand: { select: { name: true } } },
    });
    return p ? productPhotoMeta({ name: p.name, sku: p.sku, brand: p.brand?.name }) : null;
}
