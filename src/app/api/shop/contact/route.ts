import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/shared/lib/api";
import { COMPANY_DETAILS } from "@/shared/lib/constants/companyDetails";
import { sendEmail } from "@/shared/lib/email/sendEmail";

/**
 * Contact form of the company site (networkservice.in, a separate repo). That
 * site's server action posts here, and the message is emailed to the shop's
 * contact address with Reply-To set to the visitor, so staff answer from their
 * inbox. Anonymous and public, like /api/shop/site-info: no database write.
 *
 * Spam guard: `website` is a hidden honeypot field a person never fills, and a
 * form submitted under 3 s after it was opened (`openedAt`) is a bot. Both get
 * a fake success so the bot learns nothing.
 */
const Body = z
    .object({
        name: z.string().trim().min(2).max(80),
        phone: z.string().trim().max(20).optional().default(""),
        email: z.string().trim().max(120).optional().default(""),
        message: z.string().trim().min(5).max(3000),
        website: z.string().optional().default(""),
        openedAt: z.number().optional(),
    })
    .refine((b) => b.phone.replace(/\D/g, "").length >= 10 || z.string().email().safeParse(b.email).success, {
        message: "Give a phone number or an email address so we can reply.",
    });

export async function POST(req: Request) {
    try {
        const parsed = Body.safeParse(await req.json().catch(() => null));
        if (!parsed.success) {
            return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid message" }, { status: 400 });
        }
        const b = parsed.data;
        const tooFast = b.openedAt !== undefined && Date.now() - b.openedAt < 3000;
        if (b.website || tooFast) return NextResponse.json({ ok: true });

        const validEmail = z.string().email().safeParse(b.email).success;
        await sendEmail({
            to: COMPANY_DETAILS.contact.email,
            subject: `Website message from ${b.name}`,
            text: [
                `Name: ${b.name}`,
                `Phone: ${b.phone || "-"}`,
                `Email: ${b.email || "-"}`,
                "",
                b.message,
                "",
                `Sent from the contact form on ${COMPANY_DETAILS.sites.company}/contact`,
            ].join("\n"),
            ...(validEmail ? { headers: { "Reply-To": b.email } } : {}),
        });
        return NextResponse.json({ ok: true });
    } catch (e) {
        return handleApiError(e, "Could not send your message");
    }
}
