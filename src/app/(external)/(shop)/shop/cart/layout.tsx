import type { Metadata } from "next";

// The page is a client component, so its metadata lives here. A cart is
// personal — nothing a searcher could use.
export const metadata: Metadata = { title: "Shopping cart", robots: { index: false, follow: true } };

export default function CartLayout({ children }: { children: React.ReactNode }) {
    return children;
}
