import type { Metadata } from "next";
import TownLogin from "@/modules/external/town/TownLogin";
import { TOWN_SITES, TOWN_STATE, TOWN_TEST_SITES } from "@/shared/lib/constants/townLogin";

export const metadata: Metadata = { title: "Login for the town", robots: { index: false, follow: false }, referrer: "no-referrer" };

type Asked = { state?: string | string[]; back?: string | string[] };

/** The 3D town's website sends its players here (`src/account.ts` there). */
export default async function TownLoginPage({ searchParams }: { searchParams: Promise<Asked> }) {
    const { state, back } = await searchParams;
    const sites = process.env.NODE_ENV === "development" ? [...TOWN_SITES, ...TOWN_TEST_SITES] : TOWN_SITES;
    const site = sites.find((s) => s === back) ?? TOWN_SITES[0];
    return <TownLogin site={site} state={typeof state === "string" && TOWN_STATE.test(state) ? state : null} />;
}
