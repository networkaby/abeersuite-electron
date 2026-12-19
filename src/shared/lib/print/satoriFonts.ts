import "server-only";

// next/og ships ONE font face, Geist Regular, so any `fontWeight: 700` comes out
// at normal weight. Arimo (metric-compatible with Arial) has a real bold.
//
// Fetched once per server process and kept. If it cannot be had — no network on
// a counter machine, Google unreachable — the picture is still drawn, with the
// built-in face at one weight, and the next one tries again.
export const SATORI_FONT_FAMILY = "Arimo";
const FONT_WEIGHTS = [400, 700] as const;
const TIMEOUT_MS = 4000;
// Asking as an old browser gets woff or ttf back instead of woff2, which Satori
// cannot read. Whichever of the two arrives is fine, so the url is taken as it
// comes rather than insisting on one format.
const OLD_BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; rv:10.0) Gecko/20100101 Firefox/10.0";

type LoadedFont = { name: string; data: ArrayBuffer; weight: 400 | 700; style: "normal" };
let fontsPromise: Promise<LoadedFont[]> | null = null;

async function oneFont(weight: 400 | 700): Promise<LoadedFont | null> {
    try {
        const cssRes = await fetch(
            `https://fonts.googleapis.com/css2?family=${SATORI_FONT_FAMILY}:wght@${weight}`,
            { headers: { "User-Agent": OLD_BROWSER_UA }, signal: AbortSignal.timeout(TIMEOUT_MS) },
        );
        if (!cssRes.ok) return null;
        const url = (await cssRes.text()).match(/src:\s*url\((.+?)\)/)?.[1];
        if (!url) return null;
        const fontRes = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!fontRes.ok) return null;
        return { name: SATORI_FONT_FAMILY, data: await fontRes.arrayBuffer(), weight, style: "normal" };
    } catch {
        return null;
    }
}

/** Regular + bold for an ImageResponse; empty when they cannot be had. */
export function loadSatoriFonts(): Promise<LoadedFont[]> {
    fontsPromise ??= Promise.all(FONT_WEIGHTS.map(oneFont)).then((all) => {
        const got = all.filter((f): f is LoadedFont => f !== null);
        // A half-loaded pair is worse than none: one weight for both would print
        // the bold lines at normal and look like a bug rather than a fallback.
        if (got.length === FONT_WEIGHTS.length) return got;
        fontsPromise = null;
        return [];
    });
    return fontsPromise;
}
