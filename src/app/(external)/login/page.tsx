import { Suspense } from "react";
import type { Metadata } from "next";
import CustomerLoginForm from "@/modules/external/portal/CustomerLoginForm";

// Every shop page's Sign in link carries ?callbackUrl=<page>, so without this
// Google indexes one "Customer portal" result per shop page. Not a robots.txt
// block: Google must read this tag to drop the ones already indexed.
export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function CustomerLoginPage() {
    return (
        <Suspense
            fallback={
                <div className="flex min-h-dvh items-center justify-center px-4 py-10 text-sm text-muted-foreground">
                    Loading…
                </div>
            }
        >
            <CustomerLoginForm />
        </Suspense>
    );
}
