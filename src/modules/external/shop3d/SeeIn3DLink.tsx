import Link from "next/link";
import { Box } from "lucide-react";
import { SHOP_3D_SEE_IT, shop3DAt } from "@/shared/lib/constants/shop3d";
import { cn } from "@/shared/lib/format/utils";

/** Product page → the 3D shop with this product in hand. Drawn only when `standsIn3D()` says so. */
export default function SeeIn3DLink({ page, productId, className }: { /** The 3D page: the website's or the app's. */ page: string; productId: number; className?: string }) {
    return (
        <Link
            href={shop3DAt(page, productId)}
            prefetch={false}
            className={cn("flex h-12 w-full items-center justify-center gap-2 border border-primary px-4 text-[15px] font-semibold text-primary active:bg-primary/10", className)}
        >
            <Box className="size-5" /> {SHOP_3D_SEE_IT}
        </Link>
    );
}
