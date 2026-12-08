import { Crown, Heart, LayoutDashboard, MapPin, MessageCircle, Percent, Receipt, ShoppingBag, Ticket, UserRound, Wallet } from "lucide-react";

/** In-app chat with the shop (CRM → Messages, channel APP). The app's Account
 *  tab lists it in its help card instead of the screen list. */
export const PORTAL_CHAT_HREF = "/portal/chat";

/** Every portal screen — the portal sidebar and the customer app's Account tab
 *  both list from here, so a new screen shows up in both. */
export const PORTAL_NAV_ITEMS = [
    { href: "/portal", label: "Dashboard", icon: LayoutDashboard },
    { href: "/portal/status", label: "My Status", icon: Crown },
    { href: "/portal/orders", label: "My Online Orders", icon: ShoppingBag },
    { href: "/portal/bills", label: "My Bills", icon: Receipt },
    { href: "/portal/repairs", label: "My Repairs", icon: Ticket },
    { href: PORTAL_CHAT_HREF, label: "Chat with us", icon: MessageCircle },
    { href: "/portal/coupons", label: "My Coupons", icon: Percent },
    { href: "/portal/wallet", label: "My Wallet", icon: Wallet },
    { href: "/portal/wishlist", label: "Wishlist", icon: Heart },
    { href: "/portal/profile", label: "My Profile", icon: UserRound },
    { href: "/portal/addresses", label: "Addresses", icon: MapPin },
] as const;

/** The list a customer sees: My Wallet only while the loyalty programme is on
 *  (`loadLoyaltyOn()` in portalWallet.ts). */
export const portalNavItems = (loyaltyOn: boolean) => PORTAL_NAV_ITEMS.filter((i) => loyaltyOn || i.href !== "/portal/wallet");
