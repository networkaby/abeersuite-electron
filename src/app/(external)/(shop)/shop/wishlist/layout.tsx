import type { Metadata } from "next";

// The page is a client component, so its metadata lives here. A wishlist is
// personal — nothing a searcher could use.
export const metadata: Metadata = { title: "Wishlist", robots: { index: false, follow: true } };

export default function WishlistLayout({ children }: { children: React.ReactNode }) {
    return children;
}
