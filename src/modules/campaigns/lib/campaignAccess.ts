import { requireAnyPermission, requirePermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { sidebarChildPermissionId } from "@/shared/lib/auth/sidebarModules";

/** Reading and writing campaigns rides the Campaigns sidebar link (sending is campaigns:send). */
export const requireCampaignsPage = () => requireAnyPermission(sidebarChildPermissionId("campaigns", "campaigns"));

/** Posts ride the Compose or the Social Media Calendar sidebar tick — either one opens them. */
export const requirePostsPage = () =>
    requireAnyPermission(sidebarChildPermissionId("campaigns", "compose"), sidebarChildPermissionId("campaigns", "social-media-calendar"));

/** Due Reminders' rules page. `settings:manage` too, from when it lived under Settings. */
export const requireDueRemindersPage = () =>
    requireAnyPermission(sidebarChildPermissionId("crm", "due-reminders"), "settings:manage");

/** The Scheduled list — and its Remove, which only edits the due-reminder Never remind list. */
export const requireScheduledPage = () =>
    requireAnyPermission(sidebarChildPermissionId("administration", "scheduled"), sidebarChildPermissionId("campaigns", "scheduled"), sidebarChildPermissionId("crm", "due-reminders"), "settings:manage");

/** Reading the Google connection: the Channels page, or anyone who posts (Post to Google shows it). */
export const requireGoogleStatus = () =>
    requireAnyPermission(
        sidebarChildPermissionId("campaigns", "channels"),
        sidebarChildPermissionId("campaigns", "compose"),
        sidebarChildPermissionId("campaigns", "social-media-calendar"),
        PERMISSIONS.CAMPAIGNS_GOOGLE_CONNECT,
    );

/** Connecting, picking the listing and disconnecting Google — its own tick. */
export const requireGoogleConnect = () => requirePermission(PERMISSIONS.CAMPAIGNS_GOOGLE_CONNECT);

/** Reading the Facebook connection: the Channels page, or anyone who posts (Post to Facebook shows it). */
export const requireFacebookStatus = () =>
    requireAnyPermission(
        sidebarChildPermissionId("campaigns", "channels"),
        sidebarChildPermissionId("campaigns", "compose"),
        sidebarChildPermissionId("campaigns", "social-media-calendar"),
        PERMISSIONS.CAMPAIGNS_FACEBOOK_CONNECT,
    );

/** Connecting, picking the page and disconnecting Facebook — its own tick. */
export const requireFacebookConnect = () => requirePermission(PERMISSIONS.CAMPAIGNS_FACEBOOK_CONNECT);

/**
 * Reading the blog setup: the Channels page, or anyone who posts (Post to Blog
 * shows it). Nothing to connect here — the keys live on Settings → App Settings.
 */
export const requireBlogStatus = () =>
    requireAnyPermission(
        sidebarChildPermissionId("campaigns", "channels"),
        sidebarChildPermissionId("campaigns", "compose"),
        sidebarChildPermissionId("campaigns", "social-media-calendar"),
    );

/** Reading the Consent page: its own sidebar tick. */
export const requireConsentPage = () => requireAnyPermission(sidebarChildPermissionId("campaigns", "consent"));

/** Taking an address off the email unsubscribe list — its own tick. */
export const requireConsentEdit = () => requirePermission(PERMISSIONS.CAMPAIGNS_CONSENT_EDIT);

/** Building, changing and deleting audiences: the Audiences sidebar tick (id kept as `segments`). */
export const requireAudiencesPage = () => requireAnyPermission(sidebarChildPermissionId("campaigns", "segments"));

/** Reading audiences and segments: the Audiences page, or Broadcast (the `campaigns` tick), which picks an audience. */
export const requireAudiencesRead = () =>
    requireAnyPermission(
        sidebarChildPermissionId("campaigns", "segments"),
        sidebarChildPermissionId("campaigns", "campaigns"),
        sidebarChildPermissionId("campaigns", "whatsapp-broadcast"),
    );

/** WhatsApp Broadcast: its own sidebar tick (sending also needs campaigns:send). */
export const requireWaBroadcastPage = () => requireAnyPermission(sidebarChildPermissionId("campaigns", "whatsapp-broadcast"));

/** Newsletter: its own sidebar tick (sending also needs campaigns:send). */
export const requireNewsletterPage = () => requireAnyPermission(sidebarChildPermissionId("campaigns", "newsletter"));

/** The shop product list for pickers: posts (Compose / Calendar) and the Newsletter's product cards. */
export const requireProductPickRead = () =>
    requireAnyPermission(
        sidebarChildPermissionId("campaigns", "compose"),
        sidebarChildPermissionId("campaigns", "social-media-calendar"),
        sidebarChildPermissionId("campaigns", "newsletter"),
    );

/** Reading the Automations page and its dry run: its own sidebar tick. */
export const requireAutomationsPage = () => requireAnyPermission(sidebarChildPermissionId("campaigns", "automations"));

/** Switching a rule on / off and changing it — its own tick, since an On rule messages customers by itself. */
export const requireAutomationsEdit = () => requirePermission(PERMISSIONS.CAMPAIGNS_AUTOMATIONS_EDIT);
