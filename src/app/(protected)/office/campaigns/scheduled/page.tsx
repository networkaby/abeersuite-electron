import { redirect } from "next/navigation";

// Scheduled moved to Administration (owner, 2026-12-08): it covers every
// scheduled thing in the project, not only Campaigns. Old links land there.
export default function OldCampaignsScheduledPage() {
    redirect("/office/administration/scheduled");
}
