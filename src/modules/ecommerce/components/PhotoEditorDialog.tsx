"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { StyleSheetManager } from "styled-components";
import { toast } from "sonner";
import { uploadImageToCloudinary } from "@/shared/lib/uploadToCloudinary";
import { withoutAdjust } from "@/shared/lib/cloudinaryImage";
import { isAiSkipped, setAiSkipped } from "@/shared/lib/shop/photoMark";

// Konva touches `window` on import, so the editor only ever loads in the browser.
// Never import anything else from the package statically (not even TABS / TOOLS) —
// that pulls Konva into server rendering, where it wants the native `canvas` module.
const FilerobotImageEditor = dynamic(() => import("react-filerobot-image-editor"), { ssr: false });

// Filerobot's styled buttons pass styling-only props (e.g. `active`) through to the
// real <button>, and React warns once per toolbar button. Stop those at HTML tags;
// library components still receive them.
const STYLE_ONLY_PROPS = new Set(["active"]);
const forwardToDom = (prop: string, target: unknown) =>
    typeof target !== "string" || !STYLE_ONLY_PROPS.has(prop);

/** Cloudinary's per-image upload limit (free plan) — stay under it. */
const UPLOAD_LIMIT_BYTES = 10 * 1024 * 1024;

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
    new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));

/**
 * An edit must never cost quality: the stored copy is lossless PNG (transparency
 * kept), and customers still get a light file because delivery is f_auto/q_auto.
 * Only a photo whose PNG would break the upload limit falls back to JPEG at 100%,
 * on white so a cut-out background does not turn black.
 */
async function canvasToLosslessFile(canvas: HTMLCanvasElement): Promise<File> {
    const png = await toBlob(canvas, "image/png");
    if (!png) throw new Error("empty canvas");
    if (png.size <= UPLOAD_LIMIT_BYTES) return new File([png], "edited.png", { type: "image/png" });

    const flat = document.createElement("canvas");
    flat.width = canvas.width;
    flat.height = canvas.height;
    const ctx = flat.getContext("2d");
    if (!ctx) throw new Error("no 2d context");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, flat.width, flat.height);
    ctx.drawImage(canvas, 0, 0);
    const jpg = await toBlob(flat, "image/jpeg", 1);
    if (!jpg) throw new Error("empty canvas");
    return new File([jpg], "edited.jpg", { type: "image/jpeg" });
}

/**
 * Full photo editor (Filerobot, MIT, runs in the browser): free crop, rotate,
 * flip, light and colour, filters, text / shapes / blur, resize.
 *
 * Unlike Adjust (a Cloudinary URL transform that never touches the original),
 * Save here bakes the edit into a NEW uploaded image and replaces the gallery
 * slot. The old image stays in Cloudinary, so nothing is lost. Framing set by
 * Adjust is dropped — the editor works on the original pixels.
 */
export default function PhotoEditorDialog({
    url,
    onClose,
    onSave,
    productId,
}: {
    url: string;
    onClose: () => void;
    onSave: (nextUrl: string) => void;
    /** Saved product: the new photo gets its readable name + meta (photoNaming.ts). */
    productId?: number;
}) {
    const [saving, setSaving] = useState(false);

    const save = async (canvas: HTMLCanvasElement | undefined) => {
        if (!canvas) {
            toast.error("Could not read the edited photo");
            return;
        }
        setSaving(true);
        try {
            const file = await canvasToLosslessFile(canvas);
            const uploaded = await uploadImageToCloudinary(file, "/api/upload-signature", "shop/products", productId);
            onSave(isAiSkipped(url) ? setAiSkipped(uploaded, true) : uploaded);
            toast.success("Edited photo saved");
            onClose();
        } catch (err) {
            console.error("Edited photo upload failed:", err);
            toast.error("Could not upload the edited photo");
        } finally {
            setSaving(false);
        }
    };

    return (
        // A modal over the product page (the page stays visible behind), not a full-screen takeover.
        // A backdrop click does nothing — it would throw away unsaved edits; close with the editor's ✕.
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-2 sm:p-4">
            <div
                className="relative flex h-[94vh] w-full max-w-[1600px] flex-col overflow-hidden rounded-lg border bg-background shadow-2xl"
                role="dialog"
                aria-modal="true"
                aria-label="Edit photo"
            >
            {saving ? (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/70 text-sm">
                    Uploading edited photo…
                </div>
            ) : null}
            <div className="min-h-0 flex-1">
                <StyleSheetManager shouldForwardProp={forwardToDom}>
                <FilerobotImageEditor
                    source={withoutAdjust(url)}
                    tabsIds={["Adjust", "Finetune", "Filters", "Annotate", "Resize"]}
                    defaultTabId="Adjust"
                    defaultToolId="Crop"
                    Crop={{ ratio: "custom" }}
                    defaultSavedImageType="png"
                    defaultSavedImageQuality={1}
                    savingPixelRatio={1}
                    previewPixelRatio={typeof window === "undefined" ? 1 : window.devicePixelRatio}
                    showBackButton={false}
                    avoidChangesNotSavedAlertOnLeave
                    disableSaveIfNoChanges
                    // Skip the library's own name/format dialog — save straight away.
                    onBeforeSave={() => false}
                    onSave={(data) => void save(data.imageCanvas)}
                    onClose={() => onClose()}
                />
                </StyleSheetManager>
            </div>
            </div>
        </div>
    );
}
