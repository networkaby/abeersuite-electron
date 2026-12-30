"use client";

import { useEffect, useState } from "react";
import { UserPlus, ShieldCheck, Wrench, Building2, User } from "lucide-react";
import axios from "axios";
import { useRealtimeTopics } from "@/shared/hooks/useRealtimeTopics";
import { toast } from "sonner";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { useValueChange } from "@/shared/hooks/useValueChange";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod/v3";
import { useRouter } from "next/navigation";
import { useCanOpenPage } from "@/shared/hooks/useCanOpenPage";
import { useSession } from "next-auth/react";
import { useQuickTicketStore, type BasicIdentity } from "@/store/quickTicketStore";
import { extractApiError } from "@/shared/lib/api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { TallyDateInput } from "@/shared/components/TallyDateInput";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
    PartySearchAndCreate,
    type PickedParty,
} from "@/shared/components/PartySearchAndCreate";
import { FieldError } from "@/shared/components/FieldError";
import { ticketLabel } from "@/shared/lib/format/ticketLabel";
import { loadWaSendInfo, type WaSendInfo } from "@/shared/hooks/useWhatsAppSend";
import { waSendHint } from "@/shared/lib/whatsapp/billTemplates";

type Priority = { id: string; label: string };
type PipelineOption = { id: string; label: string; color: string; isDefault: boolean };
type LinkedCompany = { id: number; name: string; accountId: number | null };

// Job Type (Paid Repair / Warranty Claim) + its warranty fields are hidden for
// now. Flip to true to bring the warranty-claim intake flow back.
const SHOW_JOB_TYPE = false;

const ticketSchema = z.object({
    deviceType: z.string().min(1, "Device type is required"),
    brand: z.string().min(1, "Brand is required"),
    model: z.string().min(1, "Model is required"),
    problem: z.string().min(1, "Problem is required"),
    accessories: z.string().optional(),
    priority: z.string(),
    notes: z.string().optional(),
    accessInfo: z.string().optional(),
    estimatedCost: z.string().optional(),
    warrantyRef: z.string().optional(),
    purchaseDate: z.string().optional(),
});

type TicketFormData = z.infer<typeof ticketSchema>;

function FieldLabel({ children, required = false }: { children: string; required?: boolean }) {
    return (
        <Label className="flex items-center gap-1.5">
            <span>{children}</span>
            {required && <span className="text-sm font-semibold text-destructive">*</span>}
        </Label>
    );
}

function invalidFieldClass(hasError?: boolean) {
    return hasError ? "border-destructive focus-visible:ring-destructive/20" : "";
}

export default function QuickTicketButton() {
    const router = useRouter();
    const canOpen = useCanOpenPage();
    const { data: session } = useSession();
    const {
        open, identity, billingAccountId,
        setIdentity, setBillingAccountId,
        initialPipelineId, setInitialPipelineId, reset,
    } = useQuickTicketStore();
    const [priorities, setPriorities] = useState<Priority[]>([]);
    const [pipelines, setPipelines] = useState<PipelineOption[]>([]);
    const [selectedPipelineId, setSelectedPipelineId] = useState<string>("P1");
    const [isWarranty, setIsWarranty] = useState(false);
    const [dataLoaded, setDataLoaded] = useState(false);
    const [waInfo, setWaInfo] = useState<WaSendInfo | null>(null);
    // null = staff have not touched the tick, so it follows the template's Auto send.
    const [messageTick, setMessageTick] = useState<boolean | null>(null);
    const [printSlip, setPrintSlip] = useState(true);
    const [printEngineerCopy, setPrintEngineerCopy] = useState(false);
    const receivedState = waInfo?.states.REPAIR_RECEIVED;
    const canMessage = receivedState === "ready";
    const sendMessage = canMessage && (messageTick ?? Boolean(waInfo?.repairReceivedAuto));
    const messageHint = waSendHint(receivedState) ?? (waInfo && !receivedState ? "Could not check the message template" : null);
    const linkedCompanies: LinkedCompany[] =
        identity?.type === "customer" ? identity.linkedCompanies ?? [] : [];

    const ticketForm = useForm<TicketFormData>({
        resolver: zodResolver(ticketSchema) as Resolver<TicketFormData>,
        defaultValues: { priority: "MEDIUM" },
    });
    const selectedPriority = useWatch({ control: ticketForm.control, name: "priority" }) ?? "MEDIUM";
    const purchaseDate = useWatch({ control: ticketForm.control, name: "purchaseDate" });

    // Each open starts clean. The dialog's own fields reset while rendering, so the
    // last ticket's choices never paint; the form and the store are reset below.
    if (useValueChange(open, false) && open) {
        setIsWarranty(false);
        setMessageTick(null);
        setPrintSlip(true);
        setPrintEngineerCopy(false);
        if (initialPipelineId) setSelectedPipelineId(initialPipelineId);
    }

    useEffect(() => {
        if (!open) return;
        ticketForm.reset({ priority: "MEDIUM" });
        setBillingAccountId(null);

        const pendingPipelineId = useQuickTicketStore.getState().initialPipelineId;
        if (pendingPipelineId) setInitialPipelineId(null);

        void loadWaSendInfo().then(setWaInfo); // cached a minute, shared with the send menus

        // Load the pickers each time the dialog opens (only the first time per latch).
        void Promise.all([
            !dataLoaded ? axios.get<Priority[]>("/api/priorities") : Promise.resolve(null),
            !dataLoaded ? axios.get<PipelineOption[]>("/api/pipelines") : Promise.resolve(null),
        ]).then(([prioRes, pipeRes]) => {
            if (prioRes) setPriorities(prioRes.data);
            if (pipeRes) {
                const fetched = pipeRes.data as PipelineOption[];
                setPipelines(fetched);
                setDataLoaded(true);
                if (!pendingPipelineId) {
                    const def = fetched.find((p) => p.isDefault) ?? fetched[0];
                    if (def) setSelectedPipelineId(def.id);
                }
            } else if (!pendingPipelineId) {
                const def = pipelines.find((p) => p.isDefault) ?? pipelines[0];
                if (def) setSelectedPipelineId(def.id);
            }
        });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load the pickers each time the dialog opens
    }, [open]);

    // `dataLoaded` is a once-per-session latch, so a pipeline or priority added
    // today would never be offered again in this window. Dropping the latch on
    // the signal makes the NEXT open refetch — deliberately not a refetch now,
    // which would swap the option lists under a ticket being filled in.
    useRealtimeTopics(["tickets"], () => { setDataLoaded(false); }, !open);

    const closeModal = () => reset();

    const handlePartyPicked = (p: PickedParty) => {
        const picked: BasicIdentity = {
            id: p.id,
            name: p.name,
            phone: p.phone,
            type: p.kind,
            accountId: p.accountId,
            linkedCompanies: p.linkedCompanies,
        };
        setIdentity(picked);
        setBillingAccountId(picked.accountId);
        toast.success(`Picked: ${picked.name}`);
    };

    const createTicket = async (data: TicketFormData) => {
        if (!identity) {
            toast.error("Customer or company is required");
            return;
        }

        try {
            const res = await axios.post("/api/tickets", {
                ...data,
                isWarranty,
                // Left out while the template cannot send, so the server's own rules apply.
                ...(canMessage ? { notifyReceived: sendMessage } : {}),
                ...(identity.type === "customer" ? { personId: identity.id } : { companyId: identity.id }),
                billingAccountId: billingAccountId ?? identity.accountId,
                createdBy: session?.user?.id,
                pipelineId: selectedPipelineId,
            });
            toast.success(`Ticket ${ticketLabel(res.data.id, res.data.ticketNo)} created!`);
            closeModal();
            // One window for both: browsers block a second popup, so the slip's page
            // moves on to the engineer copy itself (?then=engineer).
            const receiptHref = `/receipt/${res.data.id}`;
            if (printSlip) window.open(printEngineerCopy ? `${receiptHref}?then=engineer` : receiptHref, "_blank");
            else if (printEngineerCopy) window.open(`${receiptHref}?copy=engineer`, "_blank");
            // Open the new ticket — unless the page lock (pageAccess.ts) keeps this
            // person out of Repair; a ticked slip has already opened either way.
            const ticketHref = `/office/repairing/tickets/${res.data.id}`;
            if (canOpen(ticketHref)) router.push(ticketHref);
        } catch (err) {
            toast.error(extractApiError(err, "Failed to create ticket"));
        }
    };

    return (
        <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) closeModal(); }}>
            <DialogContent className="max-w-3xl gap-0 p-0 sm:max-w-3xl">
                <DialogHeader className="border-b border-border px-5 py-3 pr-12">
                    <DialogTitle>New Ticket</DialogTitle>
                    <DialogDescription className="sr-only">
                        Pick or create a customer and capture the ticket details.
                    </DialogDescription>
                </DialogHeader>

                <div className="max-h-[85vh] overflow-y-auto px-5 py-3">
                    <form onSubmit={ticketForm.handleSubmit(createTicket)} className="space-y-3">
                        <div className="space-y-1">
                            <FieldLabel required>Customer</FieldLabel>
                            {!identity ? (
                                <PartySearchAndCreate
                                    onPicked={handlePartyPicked}
                                    autoFocus
                                    // A repair ticket always bills to a customer.
                                    partyGroup="Sundry Debtors"
                                    exactPhoneOnly
                                />
                            ) : (
                                <div className="flex items-center gap-2 rounded-md border border-border bg-muted/60 px-3 py-1.5 text-sm text-foreground">
                                    <UserPlus size={15} />
                                    <span><strong>{identity.name}</strong> {identity.phone && `— ${identity.phone}`}</span>
                                    <Button
                                        type="button"
                                        variant="link"
                                        className="ml-auto h-auto px-0 text-xs text-muted-foreground"
                                        onClick={() => {
                                            setIdentity(null);
                                            setBillingAccountId(null);
                                        }}
                                    >
                                        Change
                                    </Button>
                                </div>
                            )}
                        </div>

                            {identity && linkedCompanies.length > 0 && (
                                <div className="space-y-1">
                                    <FieldLabel>Bill To</FieldLabel>
                                    <div className="flex flex-wrap gap-2">
                                        <Button
                                            type="button"
                                            variant={billingAccountId === identity.accountId ? "default" : "outline"}
                                            className="gap-2"
                                            onClick={() => setBillingAccountId(identity.accountId)}
                                        >
                                            <User size={14} className="shrink-0" />
                                            <span>{identity.name} <span className="text-xs opacity-70">(personal)</span></span>
                                        </Button>
                                        {linkedCompanies.map((lc) => (
                                            <Button
                                                key={lc.id}
                                                type="button"
                                                variant={billingAccountId === lc.accountId ? "default" : "outline"}
                                                className="gap-2"
                                                onClick={() => setBillingAccountId(lc.accountId)}
                                            >
                                                <Building2 size={14} className="shrink-0" />
                                                <span>{lc.name}</span>
                                            </Button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="grid grid-cols-3 gap-3">
                                <div className="space-y-1">
                                    <FieldLabel required>Device Type</FieldLabel>
                                    <Input
                                        {...ticketForm.register("deviceType")}
                                        placeholder="Laptop, Printer..."
                                        className={invalidFieldClass(Boolean(ticketForm.formState.errors.deviceType))}
                                    />
                                    <FieldError message={ticketForm.formState.errors.deviceType?.message} />
                                </div>
                                <div className="space-y-1">
                                    <FieldLabel required>Brand</FieldLabel>
                                    <Input
                                        {...ticketForm.register("brand")}
                                        placeholder="HP, Dell..."
                                        className={invalidFieldClass(Boolean(ticketForm.formState.errors.brand))}
                                    />
                                    <FieldError message={ticketForm.formState.errors.brand?.message} />
                                </div>
                                <div className="space-y-1">
                                    <FieldLabel required>Model</FieldLabel>
                                    <Input
                                        {...ticketForm.register("model")}
                                        placeholder="Model number"
                                        className={invalidFieldClass(Boolean(ticketForm.formState.errors.model))}
                                    />
                                    <FieldError message={ticketForm.formState.errors.model?.message} />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <FieldLabel required>Problem Description</FieldLabel>
                                <Textarea
                                    {...ticketForm.register("problem")}
                                    rows={2}
                                    // SL Search finds a ticket by the SL no written here — there
                                    // is no separate serial box on a repair ticket.
                                    placeholder="Describe the issue — include the SL no if the unit has one"
                                    className={invalidFieldClass(Boolean(ticketForm.formState.errors.problem))}
                                />
                                <FieldError message={ticketForm.formState.errors.problem?.message} />
                            </div>

                            <div className="space-y-1">
                                <FieldLabel>Accessories Received</FieldLabel>
                                <Textarea
                                    {...ticketForm.register("accessories")}
                                    rows={1}
                                    className="min-h-9"
                                    placeholder="Items handed in with the device — e.g. bag, charger, cover, SIM..."
                                />
                            </div>

                            {/* Job Type + Warranty — hidden for now. Flip SHOW_JOB_TYPE
                                to bring the Paid Repair / Warranty Claim flow back. */}
                            {SHOW_JOB_TYPE && (
                                <>
                                    <div className="space-y-1">
                                        <FieldLabel>Job Type</FieldLabel>
                                        <div className="grid grid-cols-2 gap-2">
                                            <Button
                                                type="button"
                                                variant={!isWarranty ? "default" : "outline"}
                                                className="justify-center"
                                                onClick={() => {
                                                    setIsWarranty(false);
                                                    ticketForm.setValue("warrantyRef", "");
                                                    ticketForm.setValue("purchaseDate", "");
                                                }}
                                            >
                                                <Wrench size={14} /> Paid Repair
                                            </Button>
                                            <Button
                                                type="button"
                                                variant={isWarranty ? "default" : "outline"}
                                                className="justify-center"
                                                onClick={() => setIsWarranty(true)}
                                            >
                                                <ShieldCheck size={14} /> Warranty Claim
                                            </Button>
                                        </div>
                                    </div>

                                    {isWarranty && (
                                        <div className="grid grid-cols-2 gap-3 border-2 border-secondary/50 bg-secondary/30 p-4">
                                            <div className="space-y-1">
                                                <FieldLabel>Serial / Purchase Ref</FieldLabel>
                                                <Input {...ticketForm.register("warrantyRef")} placeholder="Serial or receipt ref" />
                                            </div>
                                            <div className="space-y-1">
                                                <FieldLabel>Purchase Date</FieldLabel>
                                                <TallyDateInput
                                                    value={purchaseDate ?? ""}
                                                    onValueChange={(iso) => ticketForm.setValue("purchaseDate", iso, { shouldValidate: true })}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}

                            <div className="grid grid-cols-3 gap-3">
                                <div className="space-y-1">
                                    <FieldLabel>Priority</FieldLabel>
                                    <Select
                                        value={selectedPriority}
                                        onValueChange={(value) => ticketForm.setValue("priority", value, { shouldValidate: true })}
                                    >
                                        <SelectTrigger className="w-full">
                                            <SelectValue placeholder="Select priority" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {priorities.map((priority) => (
                                                <SelectItem key={priority.id} value={priority.id}>
                                                    {priority.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1">
                                    <FieldLabel>Access Info</FieldLabel>
                                    <Input {...ticketForm.register("accessInfo")} placeholder="Device PIN or password" />
                                </div>
                                <div className="space-y-1">
                                    <FieldLabel>Estimated Cost</FieldLabel>
                                    <Input {...ticketForm.register("estimatedCost")} type="text" inputMode="decimal" placeholder="0.00" />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <FieldLabel>Notes</FieldLabel>
                                <Textarea {...ticketForm.register("notes")} rows={1} className="min-h-9" placeholder="Internal notes..." />
                            </div>

                            <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                                    <Label className="flex items-center gap-2 font-normal">
                                        <Checkbox checked={sendMessage} disabled={!canMessage} onCheckedChange={(v) => setMessageTick(v === true)} />
                                        <span className={canMessage ? undefined : "text-muted-foreground"}>Send &quot;Repair received&quot; message to customer</span>
                                    </Label>
                                    <Label className="flex items-center gap-2 font-normal">
                                        <Checkbox checked={printSlip} onCheckedChange={(v) => setPrintSlip(v === true)} />
                                        <span>Print customer slip</span>
                                    </Label>
                                    <Label className="flex items-center gap-2 font-normal">
                                        <Checkbox checked={printEngineerCopy} onCheckedChange={(v) => setPrintEngineerCopy(v === true)} />
                                        <span>Print engineer copy</span>
                                    </Label>
                                </div>
                                {messageHint && <p className="pl-6 text-xs text-muted-foreground">{messageHint}</p>}
                            </div>

                            <div className="flex gap-3 pt-1">
                                <Button type="button" variant="outline" className="flex-1" onClick={closeModal}>
                                    Cancel
                                </Button>
                                <Button type="submit" className="flex-1" disabled={ticketForm.formState.isSubmitting}>
                                    {ticketForm.formState.isSubmitting ? "Creating..." : "Create Ticket"}
                                </Button>
                            </div>
                        </form>
                </div>
            </DialogContent>
        </Dialog>
    );
}
