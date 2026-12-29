import "server-only";
import { unstable_cache } from "next/cache";
import { appSetting, envAppSetting, loadDbAppSettings } from "@/shared/lib/settings/appSettings.server";
import { cleanShop3DUrl, namedShop3DUrl, pickShop3DUrl } from "@/modules/external/shop3d/engine";
import { SHOP_3D_HOME, SHOP_3D_PAGE, SHOP_3D_VERSION_SECONDS } from "@/shared/lib/constants/shop3d";

/** Not there = null. No answer throws, so it is never kept; the last good one stays meanwhile. */
const named = unstable_cache(
    async (page: number) => {
        const res = await fetch(`${SHOP_3D_HOME}/shop.json?now=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
        if (!res.ok && res.status !== 404) throw new Error(`shop.json: ${res.status}`);
        return res.ok ? namedShop3DUrl(await res.text(), page) : null;
    },
    ["shop:3d-version:1"],
    { revalidate: SHOP_3D_VERSION_SECONDS },
);

/**
 * Folder of the 3D version to open. The live site never reads SHOP_3D_URL from its env: an old
 * version left there would not fit the new website. `next dev` does, to try a version before upload.
 */
export async function shop3dFiles(): Promise<string> {
    const saved = await loadDbAppSettings().then((db) => db.SHOP_3D_URL).catch(() => undefined);
    const onThisPc = process.env.NODE_ENV === "development" ? envAppSetting("SHOP_3D_URL") : undefined;
    const asks = !cleanShop3DUrl(saved) && !cleanShop3DUrl(onThisPc);
    return pickShop3DUrl(saved, onThisPc, asks ? await named(SHOP_3D_PAGE).catch(() => null) : null);
}

/** Do customers see the ways into the 3D shop? Yes, unless the owner says "off" (App Settings → 3D shop). */
export async function shop3dOnShow(): Promise<boolean> {
    return (await appSetting("SHOP_3D_BUTTONS")) !== "off";
}
