import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/shared/lib/auth/permissions";
import { PERMISSIONS } from "@/shared/lib/constants/permissions";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { hasScrambleSecret } from "@/shared/lib/security/secretBox";
import { staffName } from "@/modules/campaigns/lib/postServer";
import { incomingStatus, newKey, saveIncoming } from "@/modules/incoming/lib/incomingApi";
import { INCOMING_APIS, type IncomingId } from "@/modules/incoming/lib/incomingCatalog";

// PUT /api/settings/incoming-api/[id] — one caller:
//   { enabled }                         switch on / off
//   { generate: true }                  make a new key; answered ONCE as { key }
//   { secret: "…" }                     keep a pasted secret (Meta's app secret)
//   { secret: "" }                      forget the page's secret (the env var counts again)
//   { settings: { … } }                 a caller with settings below (sent whole)

/** The callers that keep settings, and their shape. */
const SETTINGS: Partial<Record<IncomingId, z.ZodType<Record<string, unknown>>>> = {
    COWORK: z.object({ replyMode: z.enum(["DRAFT", "POST"]), rules: z.string().max(20_000) }),
    SOCIAL_POST: z.object({ postMode: z.enum(["DRAFT", "SCHEDULE"]), postRules: z.string().max(20_000) }),
};

const schema = z.object({
    enabled: z.boolean().optional(),
    generate: z.literal(true).optional(),
    secret: z.string().trim().max(500).optional(),
    settings: z.record(z.string(), z.unknown()).optional(),
});

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
    const { user, response } = await requirePermission(PERMISSIONS.SETTINGS_INCOMING_MANAGE);
    if (response) return response;
    const id = (await ctx.params).id as IncomingId;
    const def = INCOMING_APIS[id];
    if (!def) return NextResponse.json({ error: "Unknown caller" }, { status: 404 });
    const { data, error } = await validateRequest(req, schema);
    if (error) return error;
    if (data.generate && !def.canGenerate) return NextResponse.json({ error: "This secret comes from the other side — paste it." }, { status: 400 });
    let settings: Record<string, unknown> | undefined;
    if (data.settings) {
        const shape = SETTINGS[id];
        if (!shape) return NextResponse.json({ error: `${def.label} has no settings.` }, { status: 400 });
        const parsed = shape.safeParse(data.settings);
        if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid settings" }, { status: 400 });
        settings = parsed.data;
    }
    const secret = data.generate ? newKey() : data.secret;
    if (secret && !hasScrambleSecret()) return NextResponse.json({ error: "SCRAMBLE_KEY_SECRET is not set on this server — it locks saved secrets." }, { status: 503 });
    if (secret !== undefined && secret !== "" && secret.length < 8) return NextResponse.json({ error: "A secret needs at least 8 characters." }, { status: 400 });
    try {
        await saveIncoming(id, { enabled: data.enabled, secret, settings }, await staffName(user.id));
        return NextResponse.json({ ...(await incomingStatus()), ...(data.generate ? { key: secret } : {}) });
    } catch (e) {
        return handleApiError(e, "Failed to save");
    }
}
