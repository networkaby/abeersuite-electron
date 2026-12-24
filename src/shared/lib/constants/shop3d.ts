/**
 * The walk-in 3D shop (repo `abhayapuri-3d`, its files served from App Settings →
 * SHOP_3D_URL; blank = the /3d pages do not exist). Client-safe.
 */

/** Website page. The customer app's own is `${APP}/3d`. */
export const SHOP_3D_PATH = "/3d";

/** What stands on the shelves, by collection name, in walking order. Trial: two sections. */
export const SHOP_3D_SECTIONS: { title: string; collection: string }[] = [
    { title: "Gaming", collection: "Gaming" },
    { title: "CCTV & security", collection: "CCTV & Security Setup" },
];

/** Photo widths asked from Cloudinary: on the shelf, and in the customer's hand. */
export const SHOP_3D_SHELF_PHOTO_PX = 400;
export const SHOP_3D_HAND_PHOTO_PX = 1200;
