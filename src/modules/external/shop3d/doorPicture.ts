/**
 * The still picture of our shop front behind the 3D view while that loads. It is drawn
 * by the 3D shop itself, from the very spot where the customer begins, and lies beside
 * the 3D files, so the real view appears in its place.
 */
const DAY_MS = 86_400_000, INDIA_MS = 5.5 * 3_600_000;

/** Is the sun down in Abhayapuri? Good to a quarter of an hour, which is enough for a picture. */
export function darkInAbhayapuri(ms: number): boolean {
    const local = ms + INDIA_MS;
    const hour = (local % DAY_MS) / 3_600_000;
    const now = new Date(local);
    const dayOfYear = (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - Date.UTC(now.getUTCFullYear(), 0, 1)) / DAY_MS;
    const winter = Math.cos((2 * Math.PI * (dayOfYear + 10)) / 365); // 1 on the shortest day, -1 on the longest
    return hour < 5.3 + 0.8 * winter || hour > 17.45 - 0.85 * winter;
}

export function doorPictures(assets: string, dark: boolean) {
    const at = (shape: "wide" | "tall") => `${assets}/door-${shape}-${dark ? "night" : "day"}.webp`;
    return { wide: at("wide"), tall: at("tall") };
}
