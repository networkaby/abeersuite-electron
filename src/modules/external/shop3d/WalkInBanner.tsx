import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SHOP_3D_INVITE } from "@/shared/lib/constants/shop3d";

/** The way into the 3D shop from Home. Shown only when `shop3dOnShow()` says so. */
export default function WalkInBanner({ href }: { href: string }) {
    return (
        // No prefetch: the 3D page reads every shelf product, and most visitors only scroll past.
        <Link href={href} prefetch={false} className="relative block aspect-[2/1] overflow-hidden rounded-xl bg-slate-900 text-white active:opacity-90 sm:aspect-[4/1]">
            {/* A still of our own 3D shop, cropped where no price is readable: prices change. A phone sees the end with our sign. */}
            <Image src="/banners/walk-in-shop.webp" alt="" fill sizes="(max-width:1152px) 100vw, 1152px" className="object-cover object-[90%_50%]" />
            <span className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-linear-to-t from-black/85 to-transparent px-4 pb-3 pt-10 sm:px-6 sm:pb-5">
                <span className="text-lg font-bold leading-tight sm:text-2xl">{SHOP_3D_INVITE}</span>
                <span className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-slate-900">
                    Enter <ArrowRight className="size-4" />
                </span>
            </span>
        </Link>
    );
}
