/**
 * The sounds the owner drops in the folder `town-sounds` beside the 3D files, found by
 * their names (`toto-001.mp3`; the format is in that folder's README). The folder has no
 * list of its own on the internet, so the numbers are asked for one by one; that needs no
 * key. The town asks only for the categories that fit the place and the hour. Which those
 * are says `sounds.json` in the same folder; a new name there works without a change here.
 * Safe on the server and in the browser.
 */
export const TOWN_SOUND_CATEGORIES = "any toto home tv radio tea shop masjid shiva durga kali manasha krishna naam templebell bhajan quran hymn fajr bird cock frog cricket dog owl guard hawker market kitchen play water sweep tin wind cyclebell kids class schoolbell collegebell whistle duck river cow jackal fox wolf nightbird gecko".split(" ");
/** Asked for at once at most: each costs 60 questions to Cloudflare. */
export const TOWN_SOUNDS_AT_ONCE = 12;
const KINDS = ["mp3", "m4a", "aac"] as const;
/** Numbers asked for at once; with none of them there, the category ends. So up to this many may be missing in a row. */
export const TOWN_SOUND_GAP = 20;
const LAST = 999, BIGGEST_BYTES = 10 * 1024 * 1024, AT_ONCE = 45;

export type TownSounds = { files: string[]; /** `credits.txt` as it is: "name | title | maker | licence". */ credits: string; /** `sounds.json` as it is; the town checks it. null = none, or not readable. */ table: unknown };

/** The folder lies beside the version folders, so a new 3D version does not touch it. */
export const townSoundsFolder = (assets: string) => `${new URL("../town-sounds", `${assets}/`).href}/`;

/** The categories in `?of=a,b`; only names we know or the table has, so that nobody can send us looking for others. */
export function askedSounds(of: string | null, table: unknown): string[] {
    const sounds = (table as { sounds?: unknown } | null)?.sounds;
    const known = new Set([...TOWN_SOUND_CATEGORIES, ...(sounds && typeof sounds === "object" ? Object.keys(sounds) : [])]);
    return [...new Set((of ?? "").split(","))].filter((c) => /^[a-z]{2,20}$/.test(c) && known.has(c)).slice(0, TOWN_SOUNDS_AT_ONCE);
}

/** `sounds.json`, or null if it is no proper JSON: then the town uses its own copy. */
export function readTownTable(text: string | null): unknown {
    if (!text || text.length > 200_000) return null;
    try { return JSON.parse(text.replace(/^\uFEFF/, "")); } catch { return null; }
}

/** `sizeOf`: bytes of a file, 0 if its size is not told, null if it is not there. It throws if nobody answers. */
export async function findTownSounds(categories: readonly string[], sizeOf: (file: string) => Promise<number | null>): Promise<string[]> {
    const found: string[] = [];
    let open = [...categories];
    for (let from = 1; open.length && from <= LAST; from += TOWN_SOUND_GAP) {
        const asked = open.flatMap((category) => Array.from({ length: Math.min(TOWN_SOUND_GAP, LAST - from + 1) }, (_, i) => KINDS.map((kind) => ({ category, file: `${category}-${String(from + i).padStart(3, "0")}.${kind}` }))).flat());
        const there = new Set<string>();
        for (let i = 0; i < asked.length; i += AT_ONCE) {
            await Promise.all(asked.slice(i, i + AT_ONCE).map(async ({ category, file }) => {
                const size = await sizeOf(file);
                if (size === null) return;
                there.add(category);
                if (size <= BIGGEST_BYTES) found.push(file);
            }));
        }
        open = open.filter((c) => there.has(c));
    }
    // One sound per number: an mp3 wins over the same number as m4a or aac.
    const one = new Map<string, string>();
    for (const file of found.sort((a, b) => KINDS.findIndex((k) => a.endsWith(k)) - KINDS.findIndex((k) => b.endsWith(k)))) {
        const name = file.slice(0, file.lastIndexOf("."));
        if (!one.has(name)) one.set(name, file);
    }
    return [...one.values()].sort();
}
