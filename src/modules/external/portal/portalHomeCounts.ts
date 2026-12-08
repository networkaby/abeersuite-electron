import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { customerOrderTicketWhere } from "./portalOrders";
import { loadPortalCoupons } from "./portalCoupons";

/** The small numbers on the portal home tiles ("2 Active", "3 Offers"). */
export type PortalHomeCounts = { activeOrders: number; openRepairs: number; coupons: number };

async function compute(customerId: number, accountId: number): Promise<PortalHomeCounts> {
    const open = { ticketStatus: { isTerminal: false } };
    const [activeOrders, openRepairs, coupons] = await Promise.all([
        customerOrderTicketWhere(customerId).then((where) => prisma.ticket.count({ where: { AND: [where, open] } })),
        prisma.ticket.count({ where: { repair: { device: { accountId } }, ...open } }),
        loadPortalCoupons(accountId).then((c) => c.length),
    ]);
    return { activeOrders, openRepairs, coupons };
}

/** Counts only — two `count` reads plus the already-cached coupon list. Kept a
 *  minute per customer + profile, like the other portal screens. */
export const loadPortalHomeCounts = unstable_cache(compute, ["portal:home-counts"], { revalidate: 60 });
