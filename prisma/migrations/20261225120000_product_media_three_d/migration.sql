-- Product photos get their own table (owner, 2026-12-25): product_media, one row per
-- photo / video / 3D model, plus product_three_d, a product's 3D readiness and sizes.
-- InvProduct.galleryJson and imageUrl stay and are still what every screen reads; each
-- gallery save now writes both (syncShopMedia). Every saved photo is copied below.
-- InvProduct."updatedAt" is NOT bumped: product prep reads it as "staff changed this
-- product". Counters get the copied rows from the hourly reconcile instead.
-- Release order: counters first, then d_office applies it.

-- CreateEnum
CREATE TYPE "ProductMediaType" AS ENUM ('PHOTO', 'VIDEO', 'MODEL');

-- CreateEnum
CREATE TYPE "ProductMediaSubject" AS ENUM ('PRODUCT', 'BOX');

-- CreateEnum
CREATE TYPE "ProductThreeDStatus" AS ENUM ('MEDIA_NEEDED', 'TO_CHECK', 'MEDIA_COMPLETE', 'READY');

-- CreateTable
CREATE TABLE "product_media" (
    "id" TEXT NOT NULL,
    "productId" INTEGER NOT NULL,
    "type" "ProductMediaType" NOT NULL DEFAULT 'PHOTO',
    "inShop" BOOLEAN NOT NULL DEFAULT true,
    "url" TEXT NOT NULL,
    "subject" "ProductMediaSubject",
    "side" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "width" INTEGER,
    "height" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_three_d" (
    "productId" INTEGER NOT NULL,
    "status" "ProductThreeDStatus" NOT NULL DEFAULT 'MEDIA_NEEDED',
    "packType" TEXT,
    "form" TEXT NOT NULL DEFAULT 'solid',
    "packLengthMm" INTEGER,
    "packWidthMm" INTEGER,
    "packHeightMm" INTEGER,
    "productLengthMm" INTEGER,
    "productWidthMm" INTEGER,
    "productHeightMm" INTEGER,
    "sizeConfirmedAt" TIMESTAMP(3),
    "sizeConfirmedBy" TEXT,
    "sidesJson" JSONB,
    "checkedAt" TIMESTAMP(3),
    "checkedBy" TEXT,
    "modelVersion" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_three_d_pkey" PRIMARY KEY ("productId")
);

-- CreateIndex
CREATE INDEX "product_media_productId_sortOrder_idx" ON "product_media"("productId", "sortOrder");

-- CreateIndex
CREATE INDEX "product_three_d_status_idx" ON "product_three_d"("status");

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_productId_fkey" FOREIGN KEY ("productId") REFERENCES "InvProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_three_d" ADD CONSTRAINT "product_three_d_productId_fkey" FOREIGN KEY ("productId") REFERENCES "InvProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Carry every saved photo: the gallery in its order, or the lone main image when a row
-- has no gallery - the same rule as productGalleryUrls(). A link listed twice is one row.
INSERT INTO "product_media" ("id", "productId", "type", "inShop", "url", "sortOrder")
SELECT gen_random_uuid()::text, g."productId", 'PHOTO', true, g."url",
       (ROW_NUMBER() OVER (PARTITION BY g."productId" ORDER BY g."pos") - 1)::int
FROM (
    SELECT p."id" AS "productId", e.value #>> '{}' AS "url", MIN(e.ordinality) AS "pos"
    FROM "InvProduct" p
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p."galleryJson") = 'array' THEN p."galleryJson" ELSE '[]'::jsonb END) WITH ORDINALITY e
    WHERE jsonb_typeof(e.value) = 'string'
    GROUP BY p."id", e.value
    UNION ALL
    SELECT p."id", p."imageUrl", 1
    FROM "InvProduct" p
    WHERE COALESCE(p."imageUrl", '') <> ''
      AND NOT jsonb_path_exists(COALESCE(p."galleryJson", '[]'::jsonb), '$[*] ? (@.type() == "string")')
) g;

-- An edited child row reaches a counter through its product. Made AFTER the copy above,
-- so the copy itself does not mark every product as changed.
-- sync-touch: product_media -> InvProduct
DROP TRIGGER IF EXISTS "sync_touch_parent" ON "product_media";
CREATE TRIGGER "sync_touch_parent" AFTER INSERT OR UPDATE OR DELETE ON "product_media"
    FOR EACH ROW EXECUTE FUNCTION sync_touch_parent('productId', 'InvProduct', 'id', 'updatedAt');

-- sync-touch: product_three_d -> InvProduct
DROP TRIGGER IF EXISTS "sync_touch_parent" ON "product_three_d";
CREATE TRIGGER "sync_touch_parent" AFTER INSERT OR UPDATE OR DELETE ON "product_three_d"
    FOR EACH ROW EXECUTE FUNCTION sync_touch_parent('productId', 'InvProduct', 'id', 'updatedAt');
