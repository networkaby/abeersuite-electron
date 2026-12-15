import "server-only";
import { unstable_cache, revalidateTag } from "next/cache";
import { prisma } from "@/shared/lib/prisma/prismaClient";
import { WORKFLOW_ROLES, isWorkflowRole, type WorkflowRoleMap } from "@/shared/lib/constants/workflow";

const WORKFLOW_ROLES_TAG = "workflow-roles";

/**
 * role → status ids, from TicketStatus.workflowRoles. Cached (one small read per
 * 5 min); a status save calls `refreshWorkflowRoles()` so the change shows at once.
 */
export const getWorkflowRoleMap = unstable_cache(
    async (): Promise<WorkflowRoleMap> => {
        const rows = await prisma.ticketStatus.findMany({
            where: { workflowRoles: { isEmpty: false } },
            select: { id: true, workflowRoles: true },
        });
        const map = Object.fromEntries(WORKFLOW_ROLES.map((r) => [r.id, [] as string[]])) as WorkflowRoleMap;
        for (const row of rows) {
            for (const role of row.workflowRoles) if (isWorkflowRole(role)) map[role].push(row.id);
        }
        return map;
    },
    [WORKFLOW_ROLES_TAG],
    { tags: [WORKFLOW_ROLES_TAG], revalidate: 300 },
);

export function refreshWorkflowRoles(): void {
    revalidateTag(WORKFLOW_ROLES_TAG, { expire: 0 });
}
