/**
 * The walk-in 3D shop (repo `abhayapuri-3d`, its files served from App Settings →
 * SHOP_3D_URL; blank = the /3d pages do not exist). Client-safe.
 */

/** Website page. The customer app's own is `${APP}/3d`. */
export const SHOP_3D_PATH = "/3d";

/** The words customers see on every way in. */
export const SHOP_3D_NAME = "Walk-in Shop";
export const SHOP_3D_INVITE = "Walk into our shop (3D)";

/** The button on a product page; the 3D shop then opens with that product in hand. */
export const SHOP_3D_SEE_IT = "See it in the Walk-in Shop";
export const shop3DAt = (page: string, productId: number) => `${page}?product=${productId}`;

/** What stands on the shelves, by collection name, in walking order. Trial: two sections. */
export const SHOP_3D_SECTIONS: { title: string; collection: string }[] = [
    { title: "Gaming", collection: "Gaming" },
    { title: "CCTV & security", collection: "CCTV & Security Setup" },
];

/** The most pieces of one product sent to the 3D shop: a shelf holds no more, and the full stock count stays ours. */
export const SHOP_3D_MAX_PIECES = 24;

/** Photo widths asked from Cloudinary: in the list, on the shelf, and in the customer's hand. */
export const SHOP_3D_LIST_PHOTO_PX = 400;
export const SHOP_3D_SHELF_PHOTO_PX = 700;
export const SHOP_3D_HAND_PHOTO_PX = 1200;
