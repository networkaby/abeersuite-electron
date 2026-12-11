import type { Metadata } from "next";
import { SITE_TITLE_TEMPLATE } from "@/shared/lib/seo/meta";

// Header/footer come from the `(shop)` group layout, shared with the
// root-level brand slug pages. This layout exists only to name the catalog
// section — a brand page must NOT inherit the "Shop" title.
export const metadata: Metadata = {
    // Bare word on purpose — the template appends the brand. Repeated here so
    // cart / wishlist / compare under /shop keep it (see SITE_TITLE_TEMPLATE).
    title: { default: "Shop", template: SITE_TITLE_TEMPLATE },
    description:
        "Network Service online shop for computers, laptops, printers, CCTV, networking, and PC components, with GST invoices and secure checkout in Indian Rupees.",
};

export default function ShopSectionLayout({ children }: { children: React.ReactNode }) {
    return children;
}
