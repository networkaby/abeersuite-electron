import { redirect } from "next/navigation";
import { auth } from "@/auth";
import CustomerChat from "@/modules/external/portal/chat/CustomerChat";

/** Chat with us — the shop's inbox on the website (same chat as the app's /m-shop-app/chat). */
export default async function PortalChatPage() {
    const session = await auth();
    const kind = (session?.user as { kind?: string } | undefined)?.kind;
    if (!session?.user || kind !== "customer") redirect("/login?callbackUrl=/portal/chat");

    return (
        <main className="px-3 py-4 sm:px-4 sm:py-6 md:px-6">
            {/* Fills the screen under the header (h-14) and, on a phone, above the tab bar (h-16). */}
            <div className="mx-auto flex h-[calc(100dvh-9.5rem-env(safe-area-inset-bottom))] max-w-3xl flex-col overflow-hidden rounded-2xl border bg-background md:h-[calc(100dvh-6.5rem)]">
                <div className="border-b px-4 py-3">
                    <h1 className="text-base font-semibold">Chat with us</h1>
                    <p className="text-xs text-muted-foreground">Our staff reply here during shop hours. Free — no WhatsApp needed.</p>
                </div>
                <CustomerChat profileHref="/portal/profile" enterSends />
            </div>
        </main>
    );
}
