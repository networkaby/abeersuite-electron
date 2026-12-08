import { redirect } from "next/navigation";
import MobileHeader from "@/modules/mobile/components/MobileHeader";
import PortalProfileSwitch from "@/modules/external/portal/PortalProfileSwitch";
import PortalTierStatusView from "@/modules/external/portal/PortalTierStatusView";
import { loadPortalTierStatus } from "@/modules/external/portal/portalTierStatus";
import { requireAppCustomerProfile } from "@/modules/external/shopApp/appSession";
import { APP } from "@/modules/external/shopApp/appPaths";

/** My Status in the app — the same screen as the portal's /portal/status.
 *  No tiers for this customer → back to Account. */
export default async function CustomerAppStatusPage() {
    const { active } = await requireAppCustomerProfile(`${APP}/status`);
    const status = await loadPortalTierStatus(active.accountId);
    if (!status) redirect(`${APP}/account`);
    return (
        <>
            <MobileHeader title="My status" back={`${APP}/account`} actions={<PortalProfileSwitch className="mr-1" />} />
            <div className="p-3">
                <PortalTierStatusView status={status} />
            </div>
        </>
    );
}
