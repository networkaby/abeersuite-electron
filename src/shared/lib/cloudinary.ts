import { createHash } from "crypto";
import { appSetting } from "@/shared/lib/settings/appSettings.server";
import { productPhotoMetaFor } from "@/shared/lib/shop/photoNaming";

// Shared Cloudinary upload-signature builder, used by both the staff
// (/api/upload-signature) and portal (/api/portal/upload-signature)
// endpoints. Signs an upload to a whitelisted folder; returns null when the
// Cloudinary env vars aren't configured.

// Every folder an upload field asks for must be listed — an unlisted one is not
// refused, it lands in "avatars" (brand logos and banners once did).
const ALLOWED_FOLDERS = [
    "avatars",
    "shop/products",
    "shop/brands",
    "shop/groups",
    "shop/categories",
    "shop/home/hero",
    "shop/home/banners",
    "shop/ads",
] as const;
export type CloudinaryFolder = (typeof ALLOWED_FOLDERS)[number];

export interface CloudinarySignature {
    timestamp: number;
    signature: string;
    apiKey: string;
    cloudName: string;
    folder: string;
    /** Set when the upload is signed to be stored as JPG (see storeAsJpg). */
    format?: "jpg";
    /** Further signed upload fields (public_id, context, tags — photoNaming.ts); send each as it is. */
    extra?: Record<string, string>;
}

/**
 * `storeAsJpg` signs `format=jpg`, so Cloudinary saves the upload as a JPG. The
 * client asks for it only for a HEIC/HEIF photo (iPhones, some Androids): a stored
 * .heic shows nowhere a raw link is used — Chromium/the desktop app, WhatsApp, a
 * print. Everything else keeps its own format, so a PNG logo keeps its transparency.
 */
export async function cloudinarySignature(rawFolder?: string | null, storeAsJpg = false, productId?: number | null): Promise<CloudinarySignature | null> {
    // Settings → App Settings, else .env. The cloud name is NEXT_PUBLIC (built into the site).
    const apiKey = await appSetting("CLOUDINARY_API_KEY");
    const apiSecret = await appSetting("CLOUDINARY_API_SECRET");
    const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    if (!apiKey || !apiSecret || !cloudName) return null;

    const folder: CloudinaryFolder =
        rawFolder && (ALLOWED_FOLDERS as readonly string[]).includes(rawFolder)
            ? (rawFolder as CloudinaryFolder)
            : "avatars";

    // A product photo gets a readable name + its own meta (photoNaming.ts).
    const meta = folder === "shop/products" && productId ? await productPhotoMetaFor(productId) : null;
    const extra: Record<string, string> | undefined = meta
        ? { public_id: meta.publicId, context: meta.context, tags: meta.tags, overwrite: "false" }
        : undefined;

    const timestamp = Math.round(Date.now() / 1000);
    // Cloudinary signature: every signed param, alphabetical, joined with &, then the secret, SHA1.
    const signed: Record<string, string> = { folder, timestamp: String(timestamp), ...(storeAsJpg ? { format: "jpg" } : {}), ...extra };
    const toSign = Object.keys(signed).sort().map((k) => `${k}=${signed[k]}`).join("&");
    const signature = createHash("sha1").update(`${toSign}${apiSecret}`).digest("hex");

    return { timestamp, signature, apiKey, cloudName, folder, ...(storeAsJpg ? { format: "jpg" as const } : {}), ...(extra ? { extra } : {}) };
}

/**
 * Server side: store a file in one of our Cloudinary folders — `file` is a link
 * Cloudinary fetches itself, or the bytes. Null when Cloudinary is not set up or
 * refused it. Claude's photo edits and ad artwork both come in this way.
 */
export async function uploadToCloudinary(file: string | Blob, folder: CloudinaryFolder, productId?: number): Promise<string | null> {
    const sig = await cloudinarySignature(folder, false, productId);
    if (!sig) return null;
    const form = new FormData();
    form.append("file", file);
    form.append("api_key", sig.apiKey);
    form.append("timestamp", String(sig.timestamp));
    form.append("signature", sig.signature);
    form.append("folder", sig.folder);
    for (const [k, v] of Object.entries(sig.extra ?? {})) form.append(k, v);
    try {
        const res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`, { method: "POST", body: form, signal: AbortSignal.timeout(30_000) });
        if (!res.ok) return null;
        return ((await res.json()) as { secure_url?: string }).secure_url ?? null;
    } catch {
        return null;
    }
}
