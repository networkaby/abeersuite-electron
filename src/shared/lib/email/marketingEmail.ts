import "server-only";
import { sendEmail, type OutgoingEmail } from "./sendEmail";

/**
 * Every marketing (bulk) email — the Newsletter — goes out through here, never
 * straight through sendEmail. Today that is Resend on the free plan with the
 * normal EMAIL_FROM sender (owner, 2026-12-08). When the list grows the plan is
 * Amazon SES on a separate news. sender: only this function changes, picked by
 * a setting, and no page or job needs touching.
 */
export async function sendMarketingEmail(msg: OutgoingEmail): Promise<void> {
    await sendEmail(msg);
}
