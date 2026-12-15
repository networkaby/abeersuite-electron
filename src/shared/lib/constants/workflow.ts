/**
 * Workflow roles — what a repair status DOES beyond its own name: which buttons
 * show at it and which counts include it.
 *
 * The mapping (which status carries which role) lives on the status itself,
 * `TicketStatus.workflowRoles`, ticked on Settings → Workflow → Statuses
 * (owner, 2026-12-15 — was a constant here until then). This file keeps only the
 * list of roles and their names; the server reads the mapping through
 * `getWorkflowRoleMap()` (modules/repairing/lib/workflowRoles.server.ts).
 *
 * A role ticked on NO status is treated as "not set up" and is on at every
 * status, so a button never silently disappears.
 */

export const WORKFLOW_ROLES = [
    { id: "shipToService", label: "Create Shipping Slip", hint: "Offer the service-centre shipping slip at this status" },
    { id: "atServiceCentre", label: "At Service Centre", hint: "Device is out at a service centre — counted on the Repairs dashboard and Device Location" },
    { id: "readyToBill", label: "Generate Bill", hint: "Show the Generate Bill button (opens POS)" },
    { id: "repairReceived", label: "WhatsApp: Repair received", hint: "Show the manual “Repair received” WhatsApp button" },
    { id: "repairReady", label: "WhatsApp: Repair ready", hint: "Show the manual “Repair ready” WhatsApp button" },
] as const;

export type WorkflowStatusRole = (typeof WORKFLOW_ROLES)[number]["id"];

/** role → the status ids that carry it. */
export type WorkflowRoleMap = Record<WorkflowStatusRole, string[]>;

const ROLE_IDS = new Set<string>(WORKFLOW_ROLES.map((r) => r.id));

export function isWorkflowRole(v: string): v is WorkflowStatusRole {
    return ROLE_IDS.has(v);
}

/**
 * True when `statusId` carries the role. A role ticked on no status returns
 * true, so the feature stays visible until it is set up.
 */
export function statusHasWorkflowRole(
    map: WorkflowRoleMap,
    role: WorkflowStatusRole,
    statusId: string | null | undefined,
): boolean {
    const ids = map[role];
    if (ids.length === 0) return true;
    return statusId != null && ids.includes(statusId);
}

/** Every role on at this status — what the ticket page receives. */
export function workflowRolesAt(map: WorkflowRoleMap, statusId: string | null | undefined): WorkflowStatusRole[] {
    return WORKFLOW_ROLES.map((r) => r.id).filter((role) => statusHasWorkflowRole(map, role, statusId));
}
