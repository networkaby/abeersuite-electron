"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { MessageCircle } from "lucide-react";
import { cn } from "@/shared/lib/format/utils";
import { useChatUnread } from "./chatUnread";

/**
 * "Chat with us" in a top bar — the shop app's tab screens and the portal
 * header. A red dot while a staff reply is waiting. Signed out, the chat page
 * itself asks for the sign-in.
 */
export default function ChatHeaderButton({ href, className }: { href: string; className?: string }) {
    const kind = (useSession().data?.user as { kind?: string } | undefined)?.kind;
    const unread = useChatUnread(kind === "customer");
    return (
        <Link
            href={href}
            aria-label={unread > 0 ? `Chat with us, ${unread} new` : "Chat with us"}
            className={cn("relative flex size-10 shrink-0 items-center justify-center rounded-full", className)}
        >
            <MessageCircle className="size-5" />
            {unread > 0 && <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-red-500 ring-2 ring-background" />}
        </Link>
    );
}

/** The count beside the Account tab's "Chat with us" row. */
export function ChatUnreadCount() {
    const kind = (useSession().data?.user as { kind?: string } | undefined)?.kind;
    const unread = useChatUnread(kind === "customer");
    if (unread <= 0) return null;
    return (
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground">
            {unread > 99 ? "99+" : unread}
        </span>
    );
}
