import { redirect } from "next/navigation";

// Segments became Audiences (owner, 2026-12-08): segments are now a tab of it.
export default function OldCampaignsSegmentsPage() {
    redirect("/office/campaigns/audiences");
}
