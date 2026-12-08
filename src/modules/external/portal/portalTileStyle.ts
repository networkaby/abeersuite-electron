/** Portal / app home tile colours — icon square + count chip share one hue per screen. */
export const TILE_TONE = {
    amber: { icon: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300", chip: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200" },
    violet: { icon: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300", chip: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200" },
    orange: { icon: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300", chip: "bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-200" },
    rose: { icon: "bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300", chip: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200" },
    purple: { icon: "bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300", chip: "bg-purple-100 text-purple-800 dark:bg-purple-500/15 dark:text-purple-200" },
    teal: { icon: "bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300", chip: "bg-teal-100 text-teal-800 dark:bg-teal-500/15 dark:text-teal-200" },
    green: { icon: "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300", chip: "bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-200" },
    sky: { icon: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300", chip: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200" },
} as const;

export type TileTone = keyof typeof TILE_TONE;

export const TILE_CHIP = "rounded-full px-2.5 py-0.5 text-xs font-semibold";

/** Same hue per screen on the portal home and the app Account tab. */
export const SCREEN_TONE: Record<string, TileTone> = {
    "/portal/status": "amber",
    "/portal/orders": "violet",
    "/portal/repairs": "orange",
    "/portal/coupons": "rose",
    "/portal/wallet": "green",
    "/portal/wishlist": "purple",
    "/portal/profile": "teal",
    "/portal/addresses": "sky",
};
