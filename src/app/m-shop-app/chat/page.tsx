import MobileHeader from "@/modules/mobile/components/MobileHeader";
import CustomerChat from "@/modules/external/portal/chat/CustomerChat";
import { requireAppCustomer } from "@/modules/external/shopApp/appSession";
import { APP } from "@/modules/external/shopApp/appPaths";

/** Chat with us — the shop's inbox in the app, free instead of WhatsApp (same chat as /portal/chat). */
export default async function CustomerAppChatPage() {
    await requireAppCustomer(`${APP}/chat`);
    return (
        <div className="flex h-dvh flex-col">
            <MobileHeader title="Chat with us" back={`${APP}/account`} menu={false} />
            <CustomerChat profileHref={`${APP}/profile`} />
        </div>
    );
}
