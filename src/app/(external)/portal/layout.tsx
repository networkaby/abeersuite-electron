import PortalAppShell from "@/modules/external/portal/PortalAppShell";
import { loadLoyaltyOn } from "@/modules/external/portal/portalWallet";

export default async function PortalSectionLayout({ children }: { children: React.ReactNode }) {
    // My Wallet leaves the sidebar while loyalty is off (one cached row, a minute).
    return <PortalAppShell loyaltyOn={await loadLoyaltyOn()}>{children}</PortalAppShell>;
}
