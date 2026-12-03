import { create } from "zustand";

export type BasicIdentity = {
    id: number;
    name: string;
    phone?: string | null;
    type: "customer" | "company";
    accountId: number | null;
    linkedCompanies?: { id: number; name: string; accountId: number | null }[];
};

// New Ticket is one step since 2026-12-01 (customer + details on one form), so
// the store keeps only who the ticket is for and which pipeline it opens on.
interface QuickTicketStore {
    open: boolean;
    identity: BasicIdentity | null;
    billingAccountId: number | null;
    initialPipelineId: string | null;
    setOpen: (open: boolean) => void;
    setIdentity: (identity: BasicIdentity | null) => void;
    setBillingAccountId: (id: number | null) => void;
    setInitialPipelineId: (id: string | null) => void;
    reset: () => void;
}

const defaults = {
    open: false,
    identity: null,
    billingAccountId: null as number | null,
    initialPipelineId: null as string | null,
};

export const useQuickTicketStore = create<QuickTicketStore>((set) => ({
    ...defaults,
    setOpen: (open) => set({ open }),
    setIdentity: (identity) => set({ identity }),
    setBillingAccountId: (billingAccountId) => set({ billingAccountId }),
    setInitialPipelineId: (initialPipelineId) => set({ initialPipelineId }),
    reset: () => set(defaults),
}));
