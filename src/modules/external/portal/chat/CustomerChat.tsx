"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import axios from "axios";
import { toast } from "sonner";
import { CheckCheck, FileText, Loader2, MessageCircle, Paperclip, Send, X } from "lucide-react";
import { extractApiError } from "@/shared/lib/api";
import { putToSignedUrl } from "@/shared/lib/storage/signedUpload";
import { cn } from "@/shared/lib/format/utils";
import {
    APP_CHAT_FILE_MAX_BYTES,
    APP_CHAT_FILE_TYPES,
    APP_CHAT_POLL_MS,
    APP_CHAT_TEXT_MAX,
} from "@/shared/lib/constants/appChat";
import type { AppChatMessage } from "@/modules/message/lib/appChat";
import { setChatUnread } from "./chatUnread";

type Msg = AppChatMessage & { pending?: boolean };

function timeOf(iso: string): string {
    const d = new Date(iso);
    const t = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    return d.toDateString() === new Date().toDateString() ? t : `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${t}`;
}

/** Same rule as the server (appChat.ts checkCustomerMedia) — said before the upload. */
function fileProblem(f: File): string | null {
    if (!(APP_CHAT_FILE_TYPES as readonly string[]).includes(f.type)) return "Only photos (JPG, PNG) and PDF files can be sent.";
    if (f.size > APP_CHAT_FILE_MAX_BYTES) return `File is too large (max ${Math.round(APP_CHAT_FILE_MAX_BYTES / 1024 / 1024)} MB).`;
    return null;
}

/**
 * The customer's "Chat with us" — the same screen in the shop app and the
 * portal. Messages go to the shop's inbox (CRM → Messages, channel APP); staff
 * replies come back here and as a notification. New replies are fetched every
 * APP_CHAT_POLL_MS, and only while the screen is on view.
 */
export default function CustomerChat({ profileHref, enterSends = false }: {
    /** My Profile — where a customer with no mobile number adds one. */
    profileHref: string;
    /** Enter sends (a computer); on a phone Enter is a new line. */
    enterSends?: boolean;
}) {
    const [messages, setMessages] = useState<Msg[]>([]);
    const [hasPhone, setHasPhone] = useState<boolean | null>(null);
    const [draft, setDraft] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [sending, setSending] = useState(false);
    const lastId = useRef(0);
    const bottomRef = useRef<HTMLDivElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);

    const load = useCallback(async () => {
        const after = lastId.current;
        const { data } = await axios.get<{ hasPhone: boolean; messages: AppChatMessage[] }>("/api/portal/chat", {
            params: after ? { after } : undefined,
        });
        setHasPhone(data.hasPhone);
        if (data.messages.length) {
            lastId.current = data.messages[data.messages.length - 1].id;
            setMessages((prev) => {
                const known = new Set(prev.map((m) => m.id));
                return [...prev.filter((m) => !m.pending), ...data.messages.filter((m) => !known.has(m.id)), ...prev.filter((m) => m.pending)];
            });
        }
        // Opening (and polling) the chat marks staff replies read.
        setChatUnread(0);
    }, []);

    useEffect(() => {
        let alive = true;
        const tick = () => { if (alive && document.visibilityState === "visible") void load().catch(() => null); };
        load().catch((e) => { if (alive) { setHasPhone(true); toast.error(extractApiError(e, "Could not load the chat")); } });
        const timer = setInterval(tick, APP_CHAT_POLL_MS);
        document.addEventListener("visibilitychange", tick);
        return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
    }, [load]);

    useEffect(() => { bottomRef.current?.scrollIntoView({ block: "end" }); }, [messages.length]);

    const pickFile = (f: File | null) => {
        if (!f) return;
        const bad = fileProblem(f);
        if (bad) { toast.error(bad); return; }
        setFile(f);
    };

    const send = async () => {
        const text = draft.trim();
        const f = file;
        if ((!text && !f) || sending) return;
        setSending(true);
        const localUrl = f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null;
        const temp: Msg = {
            id: -Date.now(), at: new Date().toISOString(), mine: true, text, sentBy: null, seen: false, pending: true,
            mediaUrl: localUrl, mediaType: f?.type ?? null, fileName: f?.name ?? null,
        };
        setMessages((m) => [...m, temp]);
        setDraft("");
        setFile(null);
        try {
            let media: { key: string; type: string; name: string; size: number } | null = null;
            if (f) {
                const { data } = await axios.post<{ key: string; putUrl: string }>("/api/portal/chat/upload-url", { name: f.name, type: f.type, size: f.size });
                await putToSignedUrl(data.putUrl, f, f.type);
                media = { key: data.key, type: f.type, name: f.name, size: f.size };
            }
            await axios.post("/api/portal/chat", { text, media });
            setMessages((m) => m.filter((x) => x !== temp));
            await load();
        } catch (e) {
            setMessages((m) => m.filter((x) => x !== temp));
            setDraft(text);
            setFile(f);
            toast.error(extractApiError(e, "Message not sent"));
        } finally {
            if (localUrl) setTimeout(() => URL.revokeObjectURL(localUrl), 60_000);
            setSending(false);
        }
    };

    if (hasPhone === null) {
        return <div className="flex flex-1 items-center justify-center py-20"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>;
    }
    if (!hasPhone) {
        return (
            <div className="flex flex-1 flex-col items-center gap-3 px-8 py-16 text-center">
                <span className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary"><MessageCircle className="size-8" /></span>
                <p className="text-base font-semibold">Add your mobile number to chat with us</p>
                <p className="text-sm text-muted-foreground">We keep your chat with your number, so our staff know who you are.</p>
                <Link href={profileHref} className="mt-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground">Open My Profile</Link>
            </div>
        );
    }

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3">
                {messages.length === 0 && (
                    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                        <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary"><MessageCircle className="size-7" /></span>
                        <p className="font-semibold">Ask us anything</p>
                        <p className="text-sm text-muted-foreground">Repairs, orders, prices or a product you need. Our staff reply here during shop hours, and you get a notification.</p>
                    </div>
                )}
                {messages.map((m) => (
                    <div key={m.id} className={cn("flex", m.mine ? "justify-end" : "justify-start")}>
                        <div className={cn(
                            "max-w-[80%] rounded-2xl px-3 py-2 text-[15px]",
                            m.mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-muted",
                            m.pending && "opacity-70",
                        )}>
                            {m.mediaUrl && m.mediaType?.startsWith("image/") ? (
                                <a href={m.mediaUrl} target="_blank" rel="noreferrer">
                                    {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived R2 link */}
                                    <img src={m.mediaUrl} alt={m.fileName ?? "Photo"} className="mb-1 max-h-60 rounded-lg object-cover" />
                                </a>
                            ) : m.fileName ? (
                                <a href={m.mediaUrl ?? undefined} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-2 underline">
                                    <FileText className="size-4 shrink-0" /><span className="truncate">{m.fileName}</span>
                                </a>
                            ) : null}
                            {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                            <p className={cn("mt-0.5 flex items-center justify-end gap-1 text-[11px]", m.mine ? "text-primary-foreground/75" : "text-muted-foreground")}>
                                {!m.mine && m.sentBy && <span>{m.sentBy} ·</span>}
                                {m.pending ? "Sending…" : timeOf(m.at)}
                                {m.mine && !m.pending && <CheckCheck className="size-3" />}
                            </p>
                        </div>
                    </div>
                ))}
                <div ref={bottomRef} />
            </div>

            <div className="shrink-0 border-t bg-background px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                {file && (
                    <div className="mb-1.5 inline-flex max-w-full items-center gap-1 rounded-md border bg-muted px-2 py-0.5 text-xs">
                        <Paperclip className="size-3 shrink-0" />
                        <span className="truncate">{file.name}</span>
                        <button type="button" onClick={() => setFile(null)} aria-label="Remove file" className="ml-1"><X className="size-3" /></button>
                    </div>
                )}
                <div className="flex items-end gap-1.5">
                    <input
                        ref={fileRef}
                        type="file"
                        className="hidden"
                        accept={APP_CHAT_FILE_TYPES.join(",")}
                        onChange={(e) => { pickFile(e.target.files?.[0] ?? null); e.target.value = ""; }}
                    />
                    <button type="button" onClick={() => fileRef.current?.click()} disabled={sending} aria-label="Attach a photo or PDF" className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground active:bg-muted">
                        <Paperclip className="size-5" />
                    </button>
                    <textarea
                        value={draft}
                        onChange={(e) => setDraft(e.target.value.slice(0, APP_CHAT_TEXT_MAX))}
                        onKeyDown={(e) => { if (enterSends && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
                        rows={1}
                        placeholder={file ? "Add a caption (optional)" : "Type a message"}
                        className="max-h-32 min-h-10 flex-1 resize-none rounded-2xl border bg-background px-3 py-2 text-[15px] outline-none focus:border-primary"
                    />
                    <button
                        type="button"
                        onClick={() => void send()}
                        disabled={sending || (!draft.trim() && !file)}
                        aria-label="Send"
                        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"
                    >
                        {sending ? <Loader2 className="size-5 animate-spin" /> : <Send className="size-5" />}
                    </button>
                </div>
            </div>
        </div>
    );
}
