import type { PlannedSection } from "@/modules/campaigns/components/PlannedPage";

/**
 * Sample content for the Campaigns pages that are drawn but not wired yet
 * (owner, 2026-10-23). Each entry is what the page will hold once built; the
 * bracketed values are placeholders, never real figures. Delete a page's entry
 * when it is wired.
 */
export const PLANNED_PAGES: Record<string, { title: string; description: string; sections: PlannedSection[]; footnote?: string }> = {
    media: {
        title: "Media Library",
        description: "Product photos, logo, brand colours and saved post templates in one place.",
        sections: [
            { heading: "Photos", note: "From the product gallery (Cloudinary) and uploads", rows: [
                { title: "HP 15s — front", sub: "Product #[id] · 4:3", right: "Used in 2 posts" },
                { title: "Diwali banner", sub: "Upload · 9:16", right: "Used in 1 post" },
                { title: "Shop front", sub: "Upload · 1:1", right: "—" },
            ] },
            { heading: "Templates", note: "Start a post from a saved layout", rows: [
                { title: "New stock arrived", sub: "Photo + specs + price + shop link" },
                { title: "Festival greeting", sub: "Banner + one line" },
                { title: "Service camp", sub: "Date, place, call button" },
            ] },
        ],
    },
    whatsapp: {
        title: "WhatsApp Broadcast",
        description: "Offers to customers on WhatsApp. Meta allows this only with a marketing template it has approved, and charges for every message.",
        sections: [
            { heading: "Compose", note: "Pick an approved template, fill its blanks", rows: [
                { title: "Template", sub: "Only marketing templates Meta approved are listed" },
                { title: "Blanks", sub: "Offer, product, date — the [brackets] in the template" },
                { title: "Photo header", sub: "Optional, when the template has one" },
                { title: "Cost before sending", sub: "[#] customers × Meta's marketing rate", right: "₹[amount]" },
            ] },
            { heading: "Sent", rows: [
                { title: "Diwali offer", sub: "[#] customers", right: "[delivered] · [read]" },
                { title: "New stock — printers", sub: "Scheduled [date]", right: "—" },
            ] },
        ],
        footnote: "Customers who replied STOP, or whom you stopped on the Consent page, are always left out.",
    },
    newsletter: {
        title: "Newsletter",
        description: "Email to customers who asked for offers — blocks for products, coupon, posts and a button.",
        sections: [
            { heading: "Blocks", rows: [
                { title: "Heading + text" },
                { title: "Products", sub: "Photo, name, price, link — picked from the shop" },
                { title: "Coupon", sub: "From Retention → Coupons" },
                { title: "This week's posts" },
                { title: "Button", sub: "Link to a shop page" },
            ] },
            { heading: "Sent", rows: [
                { title: "Weekly offers — October", sub: "[#] subscribers", right: "[open rate]" },
                { title: "Diwali deals", sub: "Draft", right: "—" },
            ] },
        ],
    },
    automations: {
        title: "Automations",
        description: "Messages that send by themselves on any channel when something happens.",
        sections: [
            { heading: "Rules", rows: [
                { title: "Google review request", sub: "Day after a sale · WhatsApp", right: "Off" },
                { title: "Welcome", sub: "First purchase · app + WhatsApp", right: "Off" },
                { title: "Birthday coupon", sub: "On the day · WhatsApp", right: "Off" },
                { title: "Win back", sub: "No visit in 90 days · coupon", right: "Off" },
                { title: "Service / warranty due", sub: "From the warranty end date", right: "Off" },
                { title: "Abandoned cart", sub: "Online shop, after 2 hours", right: "Off" },
                { title: "Festival greeting", sub: "Indian festival calendar", right: "Off" },
            ] },
            { heading: "Safety", rows: [
                { title: "Never twice", sub: "Each rule sends once per customer per event" },
                { title: "Respects opt-outs, quiet hours and the weekly cap" },
            ] },
        ],
    },
};
