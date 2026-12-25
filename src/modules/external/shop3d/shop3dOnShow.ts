import "server-only";
import { appSetting, envAppSetting, loadDbAppSettings } from "@/shared/lib/settings/appSettings.server";
import { pickShop3DUrl } from "@/modules/external/shop3d/engine";

/**
 * Folder of the 3D version to open. The live site never reads SHOP_3D_URL from its env: an old
 * version left there would not fit the new website. `next dev` does, to try a version before upload.
 */
export async function shop3dFiles(): Promise<string> {
    const saved = await loadDbAppSettings().then((db) => db.SHOP_3D_URL).catch(() => undefined);
    return pickShop3DUrl(saved, process.env.NODE_ENV === "development" ? envAppSetting("SHOP_3D_URL") : undefined);
}

/** Do customers see the ways into the 3D shop? Yes, unless the owner says "off" (App Settings → 3D shop). */
export async function shop3dOnShow(): Promise<boolean> {
    return (await appSetting("SHOP_3D_BUTTONS")) !== "off";
}
