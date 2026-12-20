"use client";

import ShopRemoteImage from "@/modules/external/shop/ShopRemoteImage";
import { useState } from "react";
import { Maximize2 } from "lucide-react";
import { cn } from "@/shared/lib/format/utils";
import { ImageViewer } from "@/shared/components/ImageViewer";
import { viewerPhotoUrl } from "@/shared/lib/cloudinaryImage";

export default function ProductGallery({ urls, alt }: { urls: string[]; alt: string }) {
    const safe = urls.filter(Boolean);
    const [i, setI] = useState(0);
    const [viewing, setViewing] = useState(false);
    const main = safe[i] ?? safe[0];

    if (safe.length === 0) {
        return (
            <div className="flex aspect-square items-center justify-center rounded-2xl border border-dashed border-border bg-muted/40 text-muted-foreground text-sm">
                No images
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
            {/* Desktop: the thumb column takes the main photo's height and scrolls
                inside it (absolute list), so it can never stretch the row and
                turn the square main frame into a tall one. */}
            <div className="shrink-0 lg:relative lg:w-[100px]">
                <div className="flex gap-2 overflow-x-auto pb-1 lg:absolute lg:inset-0 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto lg:p-1 lg:[scrollbar-width:thin]">
                    {safe.map((u, idx) => (
                        <button
                            key={`${u}-${idx}`}
                            type="button"
                            onClick={() => setI(idx)}
                            className={cn(
                                "relative size-16 shrink-0 overflow-hidden rounded-xl border-2 transition-colors lg:size-20",
                                i === idx ? "border-primary ring-2 ring-primary/20" : "border-transparent hover:border-border"
                            )}
                        >
                            <ShopRemoteImage src={u} alt={`${alt} — photo ${idx + 1}`} fill frame="square" className="object-cover" sizes="80px" />
                        </button>
                    ))}
                </div>
            </div>
            {/* Square on every breakpoint so the CSS frame and the Cloudinary
                aspect ratio agree — otherwise the browser re-crops on mobile.
                Click → full-screen viewer with zoom. */}
            <button
                type="button"
                onClick={() => setViewing(true)}
                className="group relative aspect-square min-w-0 flex-1 cursor-zoom-in overflow-hidden rounded-2xl border border-border/80 bg-muted/20"
                aria-label="View photo full screen"
            >
                {main ? (
                    <ShopRemoteImage
                        src={main}
                        alt={alt}
                        fill
                        priority
                        frame="square"
                        className="object-cover"
                        sizes="(max-width: 1024px) 100vw, 45vw"
                    />
                ) : null}
                <span className="absolute bottom-3 right-3 flex size-9 items-center justify-center rounded-full bg-background/85 text-foreground shadow-sm opacity-80 transition-opacity group-hover:opacity-100">
                    <Maximize2 className="size-4" />
                </span>
            </button>
            {viewing && (
                <ImageViewer
                    srcs={safe.map(viewerPhotoUrl)}
                    startIndex={i}
                    alt={alt}
                    tools={false}
                    closeOnBack
                    onClose={() => setViewing(false)}
                />
            )}
        </div>
    );
}
