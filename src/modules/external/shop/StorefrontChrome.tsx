import ShopHeader from "@/modules/external/shop/ShopHeader";
import ShopFooter from "@/modules/external/shop/ShopFooter";

/**
 * The storefront's outer shell — sticky header, page body, footer.
 *
 * Every customer-facing storefront section wears this: the store home
 * (`(store)/layout.tsx`), the catalog and its sub-pages (`shop/layout.tsx`),
 * and the root-level slug pages (`[slug]/layout.tsx`). It lives here rather
 * than in `(external)/layout.tsx` because the portal and login pages sit under
 * that same group and bring their own chrome.
 *
 * Tracking codes (Settings → Tracking Codes) load one level up, in the
 * (external) layout, so sign-in, /app and portal pages are counted too.
 *
 * Each of those layouts keeps its OWN `metadata` export — the shell is the
 * markup they share, not their titles.
 */
export default function StorefrontChrome({ children, walkIn = false }: { children: React.ReactNode; /** Link the 3D shop in the menu (`shop3dOnShow`). */ walkIn?: boolean }) {
    return (
        <div className="min-h-screen flex flex-col bg-background text-foreground">
            <ShopHeader walkIn={walkIn} />
            <div className="flex-1">{children}</div>
            <ShopFooter />
        </div>
    );
}
