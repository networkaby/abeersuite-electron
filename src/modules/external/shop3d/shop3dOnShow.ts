import "server-only";
import { appSetting } from "@/shared/lib/settings/appSettings.server";
import { cleanShop3DUrl } from "@/modules/external/shop3d/engine";

/** Do customers see the ways into the 3D shop? Needs its files AND the owner's "on" (App Settings → 3D shop). */
export async function shop3dOnShow(): Promise<boolean> {
    const [buttons, url] = await Promise.all([appSetting("SHOP_3D_BUTTONS"), appSetting("SHOP_3D_URL")]);
    return buttons === "on" && cleanShop3DUrl(url) !== null;
}
