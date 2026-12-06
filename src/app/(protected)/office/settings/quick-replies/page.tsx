import { ScrollArea } from "@/components/ui/scroll-area";
import { QuickRepliesManager } from "@/modules/settings/components/QuickRepliesManager";

export const metadata = { title: "Quick Replies" };

export default function QuickRepliesPage() {
    return (
        <ScrollArea className="h-full" type="always">
        <div className="space-y-6 px-6 pt-3 pb-6">
            <div>
                <h1 className="text-xl font-semibold">Quick Replies</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Saved replies for customer chats, like WhatsApp Business. In CRM → Messages, the
                    phone app&apos;s Inbox or the new-message popup, type <strong>/</strong> (or press ⚡)
                    and pick one — the text goes into the box for you to check and send. One list for
                    the whole team; the order here is the order in the list.
                </p>
            </div>
            <QuickRepliesManager />
        </div>
        </ScrollArea>
    );
}
