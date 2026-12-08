"use client";

import { useShopWishlistStore } from "@/store/external/shopWishlistStore";

/** "5 Items" on the Wishlist tile — the wishlist lives in the browser, so it is read here. */
export default function PortalWishlistChip({ className }: { className: string }) {
    const n = useShopWishlistStore((s) => s.productIds.length);
    if (n === 0) return null;
    return <span className={className}>{n} {n === 1 ? "Item" : "Items"}</span>;
}
