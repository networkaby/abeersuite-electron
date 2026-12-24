/**
 * Are ProductMedia's shop rows the same as the galleries the shop still reads?
 *
 * Every save writes both (syncShopMedia), but an app older than the table writes only
 * InvProduct.galleryJson / imageUrl. Run this for some days after the release; when it
 * stays clean the readers can move to ProductMedia.
 *
 *   npx tsx --import ./scripts/test/server-only.mjs src/scripts/check-product-media.ts        report only
 *   npx tsx --import ./scripts/test/server-only.mjs src/scripts/check-product-media.ts --fix  make the rows match the galleries
 *
 * Exit 1 = differences found (and not fixed).
 */
import { pool, prisma } from "@/shared/lib/db/scriptPrisma";
import { productGalleryUrls } from "@/shared/lib/shop/productPublic";
import { MEDIA_TX, syncShopMedia } from "@/modules/ecommerce/lib/productMedia";

const FIX = process.argv.includes("--fix");

async function main() {
    const products = await prisma.invProduct.findMany({
        select: { id: true, sku: true, imageUrl: true, galleryJson: true, media: { where: { inShop: true }, orderBy: { sortOrder: "asc" }, select: { url: true } } },
        orderBy: { id: "asc" },
    });
    const wrong = products.flatMap((p) => {
        const gallery = [...new Set(productGalleryUrls(p.galleryJson, p.imageUrl))];
        const rows = p.media.map((m) => m.url);
        const why = JSON.stringify(gallery) !== JSON.stringify(rows) ? `gallery ${gallery.length}, media rows ${rows.length}${gallery.length === rows.length ? " (other link or order)" : ""}`
            : (p.imageUrl || null) !== (gallery[0] ?? null) ? "main image is not the first gallery photo" : null;
        return why ? [{ ...p, why, sameRows: JSON.stringify(gallery) === JSON.stringify(rows) }] : [];
    });
    for (const w of wrong) console.log(`SKU ${w.sku}: ${w.why}`);
    console.log(`${products.length} products checked, ${wrong.length} different.`);
    const fixable = wrong.filter((w) => !w.sameRows);
    if (FIX && fixable.length) {
        // Read again under the row lock's transaction, so a save made meanwhile is not undone.
        for (const w of fixable) {
            await prisma.$transaction(async (tx) => {
                await tx.$queryRaw`SELECT "id" FROM "InvProduct" WHERE "id" = ${w.id} FOR UPDATE`;
                const now = await tx.invProduct.findUnique({ where: { id: w.id }, select: { imageUrl: true, galleryJson: true } });
                if (now) await syncShopMedia(tx, w.id, productGalleryUrls(now.galleryJson, now.imageUrl));
            }, MEDIA_TX);
        }
        console.log(`${fixable.length} fixed.`);
    }
    if (wrong.length > (FIX ? fixable.length : 0)) process.exitCode = 1;
}

main().finally(async () => { await prisma.$disconnect(); await pool.end(); });
