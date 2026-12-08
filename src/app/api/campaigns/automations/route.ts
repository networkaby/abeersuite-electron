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
import { requireAutomationsEdit, requireAutomationsPage } from "@/modules/campaigns/lib/campaignAccess";
import { AUTOMATION_KEYS } from "@/modules/campaigns/lib/automation";
import { automationStats, listAutomationRules, previewAutomations } from "@/modules/campaigns/lib/automationServer";
import { marketingTemplates } from "@/modules/campaigns/lib/waBroadcastServer";

/**
 * Campaigns → Automations.
 *
 * GET — every rule, the dry run (who each would message now — reads only,
 *       sends nothing), the last 30 days' sent / failed, coupons and approved
 *       WhatsApp marketing templates to pick, and whether this user may edit.
 * PUT {key, enabled, channel, title, body, url, couponId, waTemplateKind} —
 *       save one rule (`campaigns:automations:edit`). The communications job
 *       sends what is due.
 */

const putSchema = z.object({
    key: z.enum(AUTOMATION_KEYS),
    enabled: z.boolean(),
    channel: z.enum(["PUSH", "WHATSAPP"]),
    title: z.string().trim().max(120),
    body: z.string().trim().max(1000),
    url: z.string().trim().max(500).nullable(),
    couponId: z.number().int().positive().nullable(),
    waTemplateKind: z.string().trim().max(80).nullable(),
});

export async function GET() {
    const { user, response } = await requireAutomationsPage();
    if (response) return response;
    try {
        const now = new Date();
        const [rules, preview, stats, coupons, waReady] = await Promise.all([
            listAutomationRules(),
            previewAutomations(now),
            automationStats(),
            prisma.coupon.findMany({
                where: { isActive: true, code: { not: null }, ownerAccountId: null, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
                select: { id: true, code: true, name: true },
                orderBy: { name: "asc" },
            }),
            isTemplateApiConfigured(),
        ]);
        const templates = waReady ? (await marketingTemplates()).map((t) => ({ kind: t.kind, name: t.name, body: t.body })) : [];
        return NextResponse.json({
            rules,
            preview,
            stats,
            coupons,
            templates,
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
    if (data.enabled && data.channel === "PUSH" && !data.title) return NextResponse.json({ error: "Write a title before switching it on" }, { status: 400 });
    if (data.enabled && data.channel === "WHATSAPP" && !data.waTemplateKind) return NextResponse.json({ error: "Pick a WhatsApp template before switching it on" }, { status: 400 });
    try {
        const { key, ...rest } = data;
        const row = { ...rest, url: rest.url || null, updatedById: user!.id };
        await prisma.campaignAutomation.upsert({ where: { key }, create: { key, ...row }, update: row });
        return NextResponse.json({ ok: true });
    } catch (e) {
        return handleApiError(e, "Failed to save the automation");
    }
}
