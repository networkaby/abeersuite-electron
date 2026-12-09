import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { hasPermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import {
    AUTOMATION_RUN_LIMIT,
    AUTOMATION_SEND_FROM_HOUR,
    AUTOMATION_SEND_UNTIL_HOUR,
    AUTOMATION_WEEKLY_CAP,
} from "@/shared/lib/constants/campaigns";
import { isTemplateApiConfigured } from "@/shared/lib/whatsapp/metaTemplates";
import { listEmailTemplates } from "@/shared/lib/email/emailTemplateStore";
import { emailKindLabel, isMarketingKind } from "@/shared/lib/email/emailTemplates";
import { requireAutomationsEdit, requireAutomationsPage } from "@/modules/campaigns/lib/campaignAccess";
import { AUTOMATION_KEYS, AUTOMATION_MAX_STEPS } from "@/modules/campaigns/lib/automation";
import { automationStats, listAutomationRules, previewAutomations, saveAutomationRule } from "@/modules/campaigns/lib/automationServer";
import { marketingTemplates } from "@/modules/campaigns/lib/waBroadcastServer";

/**
 * Campaigns → Automations.
 *
 * GET — every rule, the dry run (who each would message now — reads only,
 *       sends nothing), the last 30 days' sent / failed, coupons and approved
 *       WhatsApp marketing templates and marketing email templates to pick, and whether this user may edit.
 * PUT {key, enabled, audienceId, festivals[], steps[]} — save one rule and its steps
 *       (`campaigns:automations:edit`); a step left out is removed. The communications job
 *       sends what is due.
 */

const stepSchema = z.object({
    id: z.number().int().positive().nullable(),
    afterHours: z.number().int().min(-24 * 120).max(24 * 400),
    channel: z.enum(["PUSH", "WHATSAPP", "EMAIL"]),
    title: z.string().trim().max(120),
    body: z.string().trim().max(1000),
    url: z.string().trim().max(500).nullable(),
    couponId: z.number().int().positive().nullable(),
    waTemplateKind: z.string().trim().max(80).nullable(),
    emailTemplateKind: z.string().trim().max(80).nullable(),
});

const putSchema = z.object({
    key: z.enum(AUTOMATION_KEYS),
    enabled: z.boolean(),
    audienceId: z.number().int().positive().nullable(),
    festivals: z
        .array(z.object({ name: z.string().trim().min(1).max(60), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
        .max(60),
    steps: z.array(stepSchema).max(AUTOMATION_MAX_STEPS),
});

/** What is missing before a step can go, in staff's words; null = fine. */
function stepProblem(s: z.infer<typeof stepSchema>, n: number): string | null {
    if (s.channel === "PUSH" && !s.title) return `Step ${n}: write a title`;
    if (s.channel === "WHATSAPP" && !s.waTemplateKind) return `Step ${n}: pick a WhatsApp template`;
    if (s.channel === "EMAIL" && !s.emailTemplateKind) return `Step ${n}: pick an email template`;
    return null;
}

export async function GET() {
    const { user, response } = await requireAutomationsPage();
    if (response) return response;
    try {
        const now = new Date();
        const [rules, preview, stats, coupons, waReady, emailAll, audiences] = await Promise.all([
            listAutomationRules(),
            previewAutomations(now),
            automationStats(),
            prisma.coupon.findMany({
                where: { isActive: true, code: { not: null }, ownerAccountId: null, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
                select: { id: true, code: true, name: true },
                orderBy: { name: "asc" },
            }),
            isTemplateApiConfigured(),
            listEmailTemplates(),
            prisma.customerFilter.findMany({ where: { kind: "AUDIENCE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
        ]);
        const emailTemplates = emailAll
            .filter((t) => isMarketingKind(t.kind))
            .map((t) => ({ kind: t.kind, name: emailKindLabel(t.kind, t.name), enabled: t.enabled, subject: t.draft.subject, body: t.draft.body }));
        const templates = waReady ? (await marketingTemplates()).map((t) => ({ kind: t.kind, name: t.name, body: t.body })) : [];
        return NextResponse.json({
            rules,
            preview,
            stats,
            coupons,
            templates,
            emailTemplates,
            audiences,
            limits: { from: AUTOMATION_SEND_FROM_HOUR, until: AUTOMATION_SEND_UNTIL_HOUR, weeklyCap: AUTOMATION_WEEKLY_CAP, runLimit: AUTOMATION_RUN_LIMIT },
            canEdit: hasPermission(user!, PERMISSIONS.CAMPAIGNS_AUTOMATIONS_EDIT),
        });
    } catch (e) {
        return handleApiError(e, "Failed to load automations");
    }
}

export async function PUT(req: Request) {
    const { user, response } = await requireAutomationsEdit();
    if (response) return response;
    const { data, error } = await validateRequest(req, putSchema);
    if (error) return error;
    if (data.enabled) {
        if (!data.steps.length) return NextResponse.json({ error: "Add a step before switching it on" }, { status: 400 });
        const problem = data.steps.map((s, i) => stepProblem(s, i + 1)).find(Boolean);
        if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    }
    try {
        await saveAutomationRule(data, user!.id);
        return NextResponse.json({ ok: true });
    } catch (e) {
        return handleApiError(e, "Failed to save the automation");
    }
}
