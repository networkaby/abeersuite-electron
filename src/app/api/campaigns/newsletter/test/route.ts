import { NextResponse } from "next/server";
import { z } from "zod";
import { validateRequest } from "@/shared/lib/api";
import { isEmailConfigured } from "@/shared/lib/email/sendEmail";
import { requireNewsletterPage } from "@/modules/campaigns/lib/campaignAccess";
import { newsletterSchema } from "@/modules/campaigns/lib/newsletter";
import { sendNewsletterTest } from "@/modules/campaigns/lib/newsletterServer";

const schema = newsletterSchema.extend({ to: z.string().trim().email("Type your email") });

/**
 * POST /api/campaigns/newsletter/test — send the newsletter as it stands in the
 * form (saved or not) to one address, the staff member's own, with a sample customer name; subject marked
 * [Test]. Nothing is logged and no customer gets it.
 */
export async function POST(req: Request) {
    const { response } = await requireNewsletterPage();
    if (response) return response;
    const { data, error } = await validateRequest(req, schema);
    if (error) return error;
    if (!(await isEmailConfigured())) return NextResponse.json({ error: "Email sending is not set up on this server." }, { status: 422 });
    try {
        await sendNewsletterTest({ title: data.subject, body: data.body, url: data.url, productIds: data.productIds }, data.to, "Rahul Sharma");
        return NextResponse.json({ ok: true });
    } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : "Send failed" }, { status: 502 });
    }
}
