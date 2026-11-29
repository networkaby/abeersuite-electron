-- CreateEnum
CREATE TYPE "BundleDiscountType" AS ENUM ('FIXED', 'PERCENT');

-- CreateEnum
CREATE TYPE "BundlePrintMode" AS ENUM ('HEADING', 'SET_ONLY');

-- AlterTable
ALTER TABLE "TicketOrderLine" ADD COLUMN     "bundleSnapshotJson" JSONB;

-- AlterTable
ALTER TABLE "VoucherDetail" ADD COLUMN     "bundleSnapshotJson" JSONB;

-- AlterTable
ALTER TABLE "VoucherInventoryLine" ADD COLUMN     "bundleDiscountAmt" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "bundleId" INTEGER,
ADD COLUMN     "bundleName" TEXT,
ADD COLUMN     "kitGroupId" TEXT;

-- AlterTable
ALTER TABLE "VoucherPrintTemplate" ADD COLUMN     "bundlePrintMode" "BundlePrintMode" NOT NULL DEFAULT 'HEADING',
ADD COLUMN     "bundlePrintModeThermal" "BundlePrintMode" NOT NULL DEFAULT 'HEADING';

-- CreateTable
CREATE TABLE "InvBundle" (
    "id" SERIAL NOT NULL,
    "productId" INTEGER NOT NULL,
    "discountType" "BundleDiscountType" NOT NULL DEFAULT 'FIXED',
    "discountValue" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "minKeepPercent" DECIMAL(5,2) NOT NULL DEFAULT 80,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvBundle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvBundleLine" (
    "id" SERIAL NOT NULL,
    "bundleId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "qty" DECIMAL(10,3) NOT NULL,
    "isMandatory" BOOLEAN NOT NULL DEFAULT true,
    "minQty" DECIMAL(10,3) NOT NULL DEFAULT 1,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "InvBundleLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InvBundle_productId_key" ON "InvBundle"("productId");

-- CreateIndex
CREATE INDEX "InvBundle_isActive_idx" ON "InvBundle"("isActive");

-- CreateIndex
CREATE INDEX "InvBundleLine_bundleId_idx" ON "InvBundleLine"("bundleId");

-- CreateIndex
CREATE INDEX "InvBundleLine_productId_idx" ON "InvBundleLine"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "InvBundleLine_bundleId_productId_key" ON "InvBundleLine"("bundleId", "productId");

-- CreateIndex
CREATE INDEX "VoucherInventoryLine_bundleId_idx" ON "VoucherInventoryLine"("bundleId");

-- CreateIndex
CREATE INDEX "VoucherInventoryLine_kitGroupId_idx" ON "VoucherInventoryLine"("kitGroupId");

-- AddForeignKey
ALTER TABLE "VoucherInventoryLine" ADD CONSTRAINT "VoucherInventoryLine_bundleId_fkey" FOREIGN KEY ("bundleId") REFERENCES "InvBundle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvBundle" ADD CONSTRAINT "InvBundle_productId_fkey" FOREIGN KEY ("productId") REFERENCES "InvProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvBundleLine" ADD CONSTRAINT "InvBundleLine_bundleId_fkey" FOREIGN KEY ("bundleId") REFERENCES "InvBundle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvBundleLine" ADD CONSTRAINT "InvBundleLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "InvProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- sync-touch: InvBundleLine -> InvBundle
DROP TRIGGER IF EXISTS "sync_touch_parent" ON "InvBundleLine";
CREATE TRIGGER "sync_touch_parent" AFTER INSERT OR UPDATE OR DELETE ON "InvBundleLine"
    FOR EACH ROW EXECUTE FUNCTION sync_touch_parent('bundleId', 'InvBundle', 'id', 'updatedAt');
