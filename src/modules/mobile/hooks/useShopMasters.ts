"use client";

import { useMemo } from "react";
import type { Masters } from "@/shared/lib/inventory/masterCatalog";
import { useMasterCatalog } from "@/shared/hooks/useMasterCatalog";
import type { MasterType } from "@/shared/lib/browser/localDb";
import { MASTER_PHOTO_KINDS, type MasterPhotoKind } from "../lib/shopPhotos";

export type ShopMasterRow = {
    id: number;
    name: string;
    imageUrl: string | null;
    parentId: number | null;
    isActive: boolean;
};
export type ShopMasters = Record<MasterPhotoKind, ShopMasterRow[]>;

const TABLE: Record<MasterPhotoKind, MasterType> = { brand: "brands", group: "groups", category: "categories" };

function toShopMasters(m: Masters): ShopMasters {
    const out = {} as ShopMasters;
    for (const kind of MASTER_PHOTO_KINDS) {
        out[kind] = m[TABLE[kind]].map((r) => ({
            id: r.id,
            name: String(r.name ?? ""),
            imageUrl: typeof r.imageUrl === "string" && r.imageUrl ? r.imageUrl : null,
            parentId: typeof r.parentId === "number" ? r.parentId : null,
            isActive: r.isActive !== false,
        }));
    }
    return out;
}

/**
 * Brands, groups and categories with their shop image — from the shared cached
 * master catalogue (useMasterCatalog: saved copy at once, then only changed rows,
 * topped up on any catalogue change).
 */
export function useShopMasters(): { masters: ShopMasters | null; loading: boolean; refresh: () => Promise<void> } {
    const { masters, loading, refresh } = useMasterCatalog();
    const shop = useMemo(() => (masters ? toShopMasters(masters) : null), [masters]);
    return { masters: shop, loading, refresh };
}
