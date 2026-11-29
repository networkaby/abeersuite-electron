-- sync-touch: InvBundle -> InvProduct
DROP TRIGGER IF EXISTS "sync_touch_parent" ON "InvBundle";
CREATE TRIGGER "sync_touch_parent" AFTER INSERT OR UPDATE OR DELETE ON "InvBundle"
    FOR EACH ROW EXECUTE FUNCTION sync_touch_parent('productId', 'InvProduct', 'id', 'updatedAt');

-- sync-touch: InvBundleLine -> InvBundle
DROP TRIGGER IF EXISTS "sync_touch_parent" ON "InvBundleLine";
CREATE TRIGGER "sync_touch_parent" AFTER INSERT OR UPDATE OR DELETE ON "InvBundleLine"
    FOR EACH ROW EXECUTE FUNCTION sync_touch_parent('bundleId', 'InvBundle', 'id', '');
