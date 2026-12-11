/**
 * Page-metadata helpers shared by the root and customer layouts and the shop pages.
 */
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";

/**
 * "%s · Network Service". A layout that names its section with a plain string
 * title turns the parent's template OFF for every page under it (Next resolves
 * a string title to { absolute, template: null }), so each such layout repeats
 * the template: `title: { default: "Shop", template: SITE_TITLE_TEMPLATE }`.
 */
export const SITE_TITLE_TEMPLATE = `%s · ${COMPANY_DETAILS.brandName}`;

/** What Google shows of a meta description before it cuts. */
const META_DESCRIPTION_MAX = 160;

/**
 * A long product text cut to a search-result description: markdown marks
 * dropped, the first paragraph (plus the next while it is still short),
 * trimmed at a word with "…". Blank → undefined, so the page falls back to
 * the layout's description.
 */
export function metaDescription(text: string | null | undefined, max = META_DESCRIPTION_MAX): string | undefined {
    if (!text) return undefined;
    const paragraphs = text
        .replace(/!\[[^\]]*]\([^)]*\)/g, "")
        .replace(/\[([^\]]*)]\([^)]*\)/g, "$1")
        .split(/\n\s*\n/)
        .map((p) =>
            p
                .replace(/^\s*(#{1,6}|[-*+]|\d+[.)])\s+/gm, "")
                .replace(/[*_`>|]/g, "")
                .replace(/\s+/g, " ")
                .trim(),
        )
        .filter(Boolean);
    let out = "";
    for (const p of paragraphs) {
        if (out.length >= max / 2) break;
        out = out ? `${out} ${p}` : p;
    }
    if (!out) return undefined;
    if (out.length <= max) return out;
    const cut = out.slice(0, max - 1);
    const space = cut.lastIndexOf(" ");
    return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}
