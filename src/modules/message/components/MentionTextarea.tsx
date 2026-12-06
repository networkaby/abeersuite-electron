"use client";

import { useEffect, useRef, useState } from "react";
import { Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/shared/lib/format/utils";
import { useCanOpenPage } from "@/shared/hooks/useCanOpenPage";
import { QUICK_REPLIES_PAGE, fillQuickReply, type QuickReplyOption } from "../lib/quickReplyText";
import { ensureQuickReplies, useQuickReplies } from "../lib/quickReplyStore";
import { loadDirectory, type Staff, type StaffGroup } from "./StaffPickerDialog";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** "@Name" as a whole mention — so "@All" does not fire inside "@Allen". */
const mentions = (text: string, name: string) =>
    new RegExp(`(^|\\s)@${escapeRe(name)}(?=$|[\\s.,!?;:])`, "i").test(text);

/**
 * Who a text @mentions — people by full name, and @All / @Department /
 * @Branch expanded to their members. A text with any mention is a STAFF
 * NOTE, never sent to the customer.
 */
export async function mentionedStaff(text: string): Promise<{ people: Staff[]; groups: StaffGroup[] }> {
    if (!text.includes("@")) return { people: [], groups: [] };
    const { staff, groups } = await loadDirectory();
    const hitGroups = groups.filter((g) => mentions(text, g.name));
    const ids = new Set(staff.filter((s) => mentions(text, s.name)).map((s) => s.id));
    for (const g of hitGroups) for (const id of g.memberIds) ids.add(id);
    return { people: staff.filter((s) => ids.has(s.id)), groups: hitGroups };
}

/**
 * What a draft's mentions mean for the sender `me`: null = no mention (a
 * normal reply); otherwise the colleagues the note goes to (never `me`) and a
 * label for the toast — "Service (4 people)" for a group. `ids` empty = the
 * mention named only the sender, or a group with nobody else in it.
 */
export async function mentionTargets(text: string, me: number | null): Promise<{ ids: number[]; label: string } | null> {
    const { people, groups } = await mentionedStaff(text);
    if (!people.length && !groups.length) return null;
    const others = people.filter((m) => m.id !== me);
    const label = groups.length
        ? `${groups.map((g) => g.name).join(", ")} (${others.length} ${others.length === 1 ? "person" : "people"})`
        : others.map((m) => m.name).join(", ");
    return { ids: others.map((m) => m.id), label };
}

type Suggestion ={ key: string; name: string; tag: string };
const GROUP_TAG = { all: "All", department: "Department", branch: "Branch" } as const;
const MAX_QUICK_HITS = 8;

/** The "@word" being typed at the caret, if any. */
function mentionQuery(text: string, caret: number): { start: number; q: string } | null {
    const m = /(^|\s)@([^\s@]*)$/.exec(text.slice(0, caret));
    return m ? { start: caret - m[2].length - 1, q: m[2].toLowerCase() } : null;
}

/** The "/word" being typed at the caret, if any — a quick-reply shortcut. */
function slashQuery(text: string, caret: number): { start: number; q: string } | null {
    const m = /(^|\s)\/([^\s/]*)$/.exec(text.slice(0, caret));
    return m ? { start: caret - m[2].length - 1, q: m[2].toLowerCase() } : null;
}

/** Shortcuts that start with what was typed first, then any that contain it (shortcut or text). */
function quickHits(list: QuickReplyOption[], q: string): QuickReplyOption[] {
    if (!q) return list.slice(0, MAX_QUICK_HITS);
    const starts = list.filter((r) => r.shortcut.startsWith(q));
    const rest = list.filter((r) => !r.shortcut.startsWith(q) && (r.shortcut.includes(q) || r.body.toLowerCase().includes(q)));
    return [...starts, ...rest].slice(0, MAX_QUICK_HITS);
}

/**
 * A reply box that offers staff names after "@". Enter / Tab picks the first
 * suggestion while the list is open; otherwise keys pass to `onKeyDown`.
 *
 * With `quickReplies`, "/" (or the ⚡ button) also offers the team's saved
 * replies, like WhatsApp Business: ↑ ↓ choose, Enter / Tab put the text in the
 * box — `{name}` becomes the customer's first name — Esc closes. Nothing is sent
 * by itself.
 */
export default function MentionTextarea({ value, onChange, onKeyDown, className, quickReplies, ...rest }: {
    value: string;
    onChange: (text: string) => void;
    onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
    placeholder?: string;
    className?: string;
    disabled?: boolean;
    /** Turn on "/" quick replies; `customerName` fills `{name}`. Customer chats only. */
    quickReplies?: { customerName?: string | null };
}) {
    const ref = useRef<HTMLTextAreaElement>(null);
    const [options, setOptions] = useState<Suggestion[]>([]);
    const [query, setQuery] = useState<{ start: number; q: string } | null>(null);
    const [slash, setSlash] = useState<{ start: number; q: string } | null>(null);
    const [active, setActive] = useState(0);
    const saved = useQuickReplies();
    const canOpen = useCanOpenPage();

    useEffect(() => {
        if (!query || options.length) return;
        loadDirectory().then(({ staff, groups }) => setOptions([
            // Groups first; a group nobody in it could answer is not offered.
            ...groups.filter((g) => g.memberIds.length).map((g) => ({ key: `${g.kind}:${g.id}`, name: g.name, tag: GROUP_TAG[g.kind] })),
            ...staff.map((s) => ({ key: `u:${s.id}`, name: s.name, tag: s.position || "Staff" })),
        ])).catch(() => {});
    }, [query, options.length]);

    const hits = query ? options.filter((s) => s.name.toLowerCase().includes(query.q)).slice(0, 8) : [];
    const quick = slash ? quickHits(saved, slash.q) : [];

    const placeCaret = (pos: number) =>
        requestAnimationFrame(() => { ref.current?.focus(); ref.current?.setSelectionRange(pos, pos); });

    const pickStaff = (s: Suggestion) => {
        if (!query) return;
        const caret = ref.current?.selectionStart ?? value.length;
        const next = `${value.slice(0, query.start)}@${s.name} ${value.slice(caret)}`;
        onChange(next);
        setQuery(null);
        placeCaret(query.start + s.name.length + 2);
    };

    const pickQuick = (r: QuickReplyOption) => {
        if (!slash) return;
        const caret = Math.max(slash.start, ref.current?.selectionStart ?? value.length);
        const text = fillQuickReply(r.body, quickReplies?.customerName);
        onChange(`${value.slice(0, slash.start)}${text}${value.slice(caret)}`);
        setSlash(null);
        placeCaret(slash.start + text.length);
    };

    /** The ⚡ button: the same list, put in at the caret without typing "/". */
    const openQuick = () => {
        const caret = ref.current?.selectionStart ?? value.length;
        ensureQuickReplies();
        setQuery(null);
        setActive(0);
        setSlash({ start: caret, q: "" });
        ref.current?.focus();
    };

    useEffect(() => {
        if (!value && ref.current) {
            ref.current.style.height = "auto";
        }
    }, [value]);

    return (
        <div className="relative flex flex-1 items-end gap-1">
            {hits.length > 0 && (
                <div className="absolute bottom-full left-0 z-10 mb-1 w-72 rounded-md border bg-background py-1 shadow-lg">
                    <p className="px-2 pb-1 text-[11px] text-muted-foreground">Mention = staff note, not sent to the customer</p>
                    {hits.map((s, i) => (
                        <button
                            key={s.key}
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); pickStaff(s); }}
                            className={cn("flex w-full items-baseline gap-2 px-2 py-1 text-left text-sm hover:bg-muted", i === 0 && "bg-muted/60")}
                        >
                            <span className="truncate">@{s.name}</span>
                            <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{s.tag}</span>
                        </button>
                    ))}
                </div>
            )}
            {slash && (
                <div className="absolute bottom-full left-0 z-10 mb-1 w-80 max-w-[calc(100vw-2rem)] rounded-md border bg-background py-1 shadow-lg">
                    <p className="px-2 pb-1 text-[11px] text-muted-foreground">Quick replies · ↑ ↓ choose · Enter puts it in the box</p>
                    <div className="max-h-64 overflow-y-auto">
                        {quick.map((r, i) => (
                            <button
                                key={r.id}
                                type="button"
                                onMouseDown={(e) => { e.preventDefault(); pickQuick(r); }}
                                onMouseEnter={() => setActive(i)}
                                className={cn("block w-full px-2 py-1 text-left hover:bg-muted", i === active && "bg-muted/60")}
                            >
                                <span className="text-sm font-medium">/{r.shortcut}</span>
                                <span className="line-clamp-2 whitespace-pre-wrap break-words text-xs text-muted-foreground">{r.body}</span>
                            </button>
                        ))}
                        {!quick.length && (
                            <p className="px-2 py-1 text-xs text-muted-foreground">
                                {saved.length ? `No quick reply matches "/${slash.q}".` : "No quick replies yet."}
                            </p>
                        )}
                    </div>
                    {canOpen(QUICK_REPLIES_PAGE) && (
                        <button
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); window.open(QUICK_REPLIES_PAGE, "_blank"); setSlash(null); }}
                            className="mt-1 w-full border-t px-2 pt-1 text-left text-[11px] text-primary hover:underline"
                        >
                            Manage quick replies
                        </button>
                    )}
                </div>
            )}
            <Textarea
                ref={ref}
                value={value}
                rows={1}
                className={cn("min-h-9 max-h-32 flex-1 resize-none py-2 text-sm", className)}
                onInput={(e) => {
                    const el = e.currentTarget;
                    el.style.height = "auto";
                    el.style.height = `${Math.min(128, el.scrollHeight)}px`;
                }}
                onChange={(e) => {
                    const text = e.target.value;
                    const caret = e.target.selectionStart;
                    onChange(text);
                    setQuery(mentionQuery(text, caret));
                    const s = quickReplies ? slashQuery(text, caret) : null;
                    if (s) ensureQuickReplies();
                    if (s?.q !== slash?.q) setActive(0);
                    setSlash(s);
                }}
                onBlur={() => { setQuery(null); setSlash(null); }}
                onKeyDown={(e) => {
                    if (slash) {
                        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                            e.preventDefault();
                            if (quick.length) setActive((i) => (i + (e.key === "ArrowDown" ? 1 : quick.length - 1)) % quick.length);
                            return;
                        }
                        // With no match, Enter only closes the list — a half-typed "/pri" is never sent by mistake.
                        if (e.key === "Enter" || e.key === "Tab") {
                            e.preventDefault();
                            if (quick.length) pickQuick(quick[Math.min(active, quick.length - 1)]);
                            else setSlash(null);
                            return;
                        }
                        if (e.key === "Escape") { e.preventDefault(); setSlash(null); return; }
                    }
                    if (hits.length && (e.key === "Enter" || e.key === "Tab")) { e.preventDefault(); pickStaff(hits[0]); return; }
                    if (hits.length && e.key === "Escape") { e.preventDefault(); setQuery(null); return; }
                    onKeyDown?.(e);
                }}
                {...rest}
            />
            {quickReplies && (
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9 shrink-0"
                    disabled={rest.disabled}
                    title="Quick replies (or type /)"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={openQuick}
                >
                    <Zap className="size-4" />
                </Button>
            )}
        </div>
    );
}
