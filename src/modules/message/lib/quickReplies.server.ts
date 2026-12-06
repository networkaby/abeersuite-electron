import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";
import { z } from "zod";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { requireAnyPermission } from "@/shared/lib/auth/permissions";
import { sidebarChildPermissionId } from "@/shared/lib/auth/sidebarModules";
import {
    QUICK_REPLY_BODY_MAX, QUICK_REPLY_SHORTCUT_RE, normaliseShortcut, type QuickReplyOption,
} from "./quickReplyText";

export const QUICK_REPLIES_TAG = "messages:quick-replies";

/**
 * The active list the chat box offers after "/". Plain `prisma`, so a counter
 * answers from its replica (no Supabase read); the office answers from Supabase,
 * kept a minute and dropped at once by a save (`revalidateTag`).
 */
export const loadActiveQuickReplies = unstable_cache(
    (): Promise<QuickReplyOption[]> =>
        prisma.quickReply.findMany({
            where: { active: true },
            orderBy: [{ sortOrder: "asc" }, { shortcut: "asc" }],
            select: { id: true, shortcut: true, body: true },
        }),
    [QUICK_REPLIES_TAG],
    { revalidate: 60, tags: [QUICK_REPLIES_TAG] },
);

/** Staff gate for every settings call: the page's own sidebar tick (admin:bypass passes). */
export const requireQuickReplyEditor = () => requireAnyPermission(sidebarChildPermissionId("settings", "quick-replies"));

export const SHORTCUT_TAKEN = "Another quick reply already uses that shortcut.";

const shortcutField = z
    .string()
    .transform(normaliseShortcut)
    .refine((s) => QUICK_REPLY_SHORTCUT_RE.test(s), "Shortcut: small letters, numbers, - or _ only (up to 30).");
const bodyField = z.string().trim().min(1, "Write the reply text.").max(QUICK_REPLY_BODY_MAX);

export const quickReplyCreateSchema = z.object({ shortcut: shortcutField, body: bodyField, active: z.boolean().optional() });
export const quickReplyUpdateSchema = quickReplyCreateSchema.partial();

export const quickReplyRowSelect = {
    id: true, shortcut: true, body: true, sortOrder: true, active: true, updatedById: true, updatedAt: true,
} as const;

/** Rows with the name of whoever saved each last — one user read for the lot. */
export async function withEditorNames<T extends { updatedById: number | null }>(rows: T[]) {
    const ids = [...new Set(rows.map((r) => r.updatedById).filter((id): id is number => id != null))];
    const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    const names = new Map(users.map((u) => [u.id, u.name]));
    return rows.map((r) => ({ ...r, updatedBy: r.updatedById != null ? names.get(r.updatedById) ?? null : null }));
}

/** Drop the cached chat-box list after any save, so the next "/" sees it. */
export function quickRepliesChanged(): void {
    revalidateTag(QUICK_REPLIES_TAG, { expire: 0 });
}
