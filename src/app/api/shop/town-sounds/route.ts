import { unstable_cache } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { shop3dFiles } from "@/modules/external/shop3d/shop3dOnShow";
import { askedSounds, findTownSounds, readTownTable, townSoundsFolder, type TownSounds } from "@/modules/external/shop3d/townSounds";
import { handleApiError } from "@/shared/lib/api";

const FRESH_SECONDS = 600;

/** null = not there. Anything else than an answer throws, so it is never kept as "no sounds". */
async function ask(folder: string, file: string, method: "HEAD" | "GET") {
    // A new address each time: else Cloudflare's own copy would show a deleted file for hours.
    const res = await fetch(`${folder}${file}?list=${Math.floor(Date.now() / 1000)}`, { method, cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok && res.status !== 404) throw new Error(`${file}: ${res.status}`);
    return res.ok ? res : null;
}

/** The table of places and times, and who made what. */
const rules = unstable_cache(
    async (folder: string): Promise<Omit<TownSounds, "files">> => {
        const [table, credits] = await Promise.all(["sounds.json", "credits.txt"].map((file) => ask(folder, file, "GET").then((res) => res?.text() ?? null)));
        return { table: readTownTable(table), credits: (credits ?? "").slice(0, 20_000) };
    },
    ["shop:town-sounds:rules:1"],
    { revalidate: FRESH_SECONDS },
);

/** One category at a time is kept, so every visitor's question finds the same answers. */
const filesOf = unstable_cache(
    (folder: string, category: string) => findTownSounds([category], async (file) => { const res = await ask(folder, file, "HEAD"); return res && Number(res.headers.get("content-length") ?? 0); }),
    ["shop:town-sounds:files:1"],
    { revalidate: FRESH_SECONDS },
);

/** Public: the table of the 3D town's sounds, and with `?of=frog,cricket` the files of these categories. No database. */
export async function GET(req: NextRequest) {
    try {
        const folder = townSoundsFolder(await shop3dFiles());
        const known = await rules(folder);
        const files = (await Promise.all(askedSounds(req.nextUrl.searchParams.get("of"), known.table).map((c) => filesOf(folder, c)))).flat();
        return NextResponse.json({ files, ...known } satisfies TownSounds, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } });
    } catch (e) {
        return handleApiError(e, "Failed to list the town's sounds");
    }
}
