import { redirect } from "next/navigation";
import MobileHeader from "@/modules/mobile/components/MobileHeader";
import PortalProfileSwitch from "@/modules/external/portal/PortalProfileSwitch";
import PortalWalletView from "@/modules/external/portal/PortalWalletView";
import { loadPortalWallet } from "@/modules/external/portal/portalWallet";
import { requireAppCustomerProfile } from "@/modules/external/shopApp/appSession";
import { APP } from "@/modules/external/shopApp/appPaths";

/** My Wallet in the app — reward points and gift cards, the same as the portal.
 *  Loyalty switched off → the screen is off the Account list and sends back there. */
export default async function CustomerAppWalletPage() {
    const { active } = await requireAppCustomerProfile(`${APP}/wallet`);
    const wallet = await loadPortalWallet(active.accountId);
    if (!wallet.loyaltyOn) redirect(`${APP}/account`);
    return (
        <>
            <MobileHeader title="My wallet" back={`${APP}/account`} actions={<PortalProfileSwitch className="mr-1" />} />
            <div className="p-3">
                <PortalWalletView wallet={wallet} profileLabel={active.label} />
            </div>
        </>
    );
}
