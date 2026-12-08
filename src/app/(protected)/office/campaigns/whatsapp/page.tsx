import { CheckCircle2, CircleDashed, RadioTower } from "lucide-react";
import PlannedPage from "@/modules/campaigns/components/PlannedPage";
import { PLANNED_PAGES } from "@/modules/campaigns/lib/plannedPages";
import { isTemplateApiConfigured } from "@/shared/lib/whatsapp/metaTemplates";

const page = PLANNED_PAGES.whatsapp;
export const metadata = { title: page.title };

/**
 * WhatsApp Broadcast — its own page, apart from App Notifications, because
 * Meta lets a business message customers first only with an approved template,
 * and offers need the MARKETING category (owner, 2026-12-08). Not wired yet:
 * the page says what is ready and what is still missing.
 */
export default async function WhatsAppBroadcastPage() {
    const numberReady = await isTemplateApiConfigured().catch(() => false);
    const steps = [
        {
            done: numberReady,
            title: "WhatsApp number connected",
            sub: numberReady ? "The number switched to “Use for bills” sends." : "Settings → WhatsApp numbers: connect one and switch on “Use for bills”.",
        },
        { done: true, title: "STOP replies honoured", sub: "A customer who replies STOP is recorded on the Consent page and left out." },
        {
            done: false,
            title: "Marketing templates",
            sub: "Settings → WhatsApp templates sends every template to Meta as UTILITY (bills). Offers need a MARKETING template, written and approved here.",
        },
        { done: false, title: "Sending to many customers", sub: "A gentle batch sender with the cost shown before Send, and delivered / read counts after." },
    ];
    return (
        <PlannedPage icon={RadioTower} {...page}>
            <section className="rounded-xl border">
                <div className="border-b px-4 py-3">
                    <h2 className="text-sm font-semibold">What is ready</h2>
                    <p className="text-xs text-muted-foreground">Sending opens once every line is ticked. App notifications are free and need no approval.</p>
                </div>
                <div className="divide-y">
                    {steps.map((s) => (
                        <div key={s.title} className="flex items-start gap-3 px-4 py-2.5">
                            {s.done ? (
                                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                            ) : (
                                <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                            )}
                            <div className="min-w-0">
                                <p className="text-sm">{s.title}</p>
                                <p className="text-xs text-muted-foreground">{s.sub}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </section>
        </PlannedPage>
    );
}
