import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Crown } from "lucide-react";
import PortalSectionHeader from "@/modules/external/portal/PortalSectionHeader";
import PortalTierStatusView from "@/modules/external/portal/PortalTierStatusView";
import { loadPortalTierStatus } from "@/modules/external/portal/portalTierStatus";
import { resolveActivePortalAccount } from "@/shared/lib/auth/portalActiveAccount";

/** My Status — spend-tier title, "up to" % and next targets of the profile in use
 *  (portalTierStatus.ts). No tiers for this customer → back to the portal home. */
export default async function PortalStatusPage() {
    const session = await auth();
    const user = session?.user as { kind?: string; customerId?: string } | undefined;
    const customerId = Number.parseInt(user?.customerId ?? "", 10);
    if (user?.kind !== "customer" || !Number.isFinite(customerId)) redirect("/login?callbackUrl=/portal/status");
    const context = await resolveActivePortalAccount(customerId);
    if (!context) redirect("/portal");
    const status = await loadPortalTierStatus(context.active.accountId);
    if (!status) redirect("/portal");

    return (
        <main className="px-3 py-4 sm:px-4 sm:py-6 md:px-6 md:py-8">
            <div className="mx-auto max-w-xl space-y-5">
                <PortalSectionHeader title="My Status" description="Your title, your discount and your next target." icon={Crown} />
                <PortalTierStatusView status={status} />
            </div>
        </main>
    );
}
