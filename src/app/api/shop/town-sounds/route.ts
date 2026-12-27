import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { shop3dFiles } from "@/modules/external/shop3d/shop3dOnShow";
import { findTownSounds, townSoundsFolder, type TownSounds } from "@/modules/external/shop3d/townSounds";
import { handleApiError } from "@/shared/lib/api";

const FRESH_SECONDS = 600;

/** A failure throws, so it is never kept as "no sounds". */
const load = unstable_cache(
    async (folder: string): Promise<TownSounds> => {
        // A new address each time: else Cloudflare's own copy would show a deleted file for hours.
        const now = `?list=${Math.floor(Date.now() / 1000)}`;
        const ask = async (file: string, method: "HEAD" | "GET") => {
            const res = await fetch(folder + file + now, { method, cache: "no-store", signal: AbortSignal.timeout(8000) });
            if (!res.ok && res.status !== 404) throw new Error(`${file}: ${res.status}`);
            return res.ok ? res : null;
        };
        const [files, credits] = await Promise.all([
            findTownSounds(async (file) => { const res = await ask(file, "HEAD"); return res && Number(res.headers.get("content-length") ?? 0); }),
            ask("credits.txt", "GET").then((res) => res?.text() ?? ""),
        ]);
        return { files, credits: credits.slice(0, 20_000) };
    },
    ["shop:town-sounds:1"],
    { revalidate: FRESH_SECONDS },
);

/** Public: the names of the sounds the 3D town may play. No database. */
export async function GET() {
    try {
        return NextResponse.json(await load(townSoundsFolder(await shop3dFiles())), { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } });
    } catch (e) {
        return handleApiError(e, "Failed to list the town's sounds");
    }
}
