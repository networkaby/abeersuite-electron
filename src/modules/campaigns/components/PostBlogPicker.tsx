"use client";

import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import type { BlogArticle } from "@/modules/campaigns/lib/post";

// One read per page: the list only changes when the blog does (5-minute cache server side).
let listOnce: Promise<BlogArticle[]> | null = null;
function loadBlogArticles(): Promise<BlogArticle[]> {
    listOnce ??= axios
        .get<{ articles: BlogArticle[] }>("/api/campaigns/posts/blog-articles")
        .then((r) => r.data.articles)
        .catch((e) => {
            listOnce = null;
            throw e;
        });
    return listOnce;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Pick one of the company blog's published articles, to share it on the social channels. */
export default function PostBlogPicker({
    open,
    onOpenChange,
    onPick,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onPick: (a: BlogArticle) => void;
}) {
    const [articles, setArticles] = useState<BlogArticle[] | null>(null);
    const [failed, setFailed] = useState<string | null>(null);
    const [query, setQuery] = useState("");

    useEffect(() => {
        if (!open || articles) return;
        loadBlogArticles()
            .then(setArticles)
            .catch((e) => setFailed(extractApiError(e, "Failed to load the blog")));
    }, [open, articles]);

    const rows = useMemo(() => {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        const all = articles ?? [];
        return words.length ? all.filter((a) => words.every((w) => `${a.title} ${a.summary}`.toLowerCase().includes(w))) : all;
    }, [articles, query]);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Share a blog post</DialogTitle>
                </DialogHeader>
                <Input autoFocus value={query} placeholder="Search by title…" onChange={(e) => setQuery(e.target.value)} />
                <div className="h-[60vh] overflow-y-auto">
                    {failed ? (
                        <p className="py-10 text-center text-sm text-destructive">{failed}</p>
                    ) : !articles ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">Loading the blog…</p>
                    ) : rows.length === 0 ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">{articles.length ? "No article matches." : "The blog has no published articles yet."}</p>
                    ) : (
                        <ul className="divide-y">
                            {rows.map((a) => (
                                <li key={a.slug}>
                                    <button type="button" className="flex w-full items-center gap-3 px-1 py-2 text-left hover:bg-muted/50" onClick={() => onPick(a)}>
                                        {a.imageUrl ? (
                                            // eslint-disable-next-line @next/next/no-img-element -- Sanity's own CDN, already sized
                                            <img src={a.imageUrl.replace("w=1200&h=630", "w=192&h=108")} alt="" className="h-12 w-20 shrink-0 rounded border object-cover" />
                                        ) : (
                                            <span className="h-12 w-20 shrink-0 rounded border bg-muted" />
                                        )}
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-sm font-medium">{a.title}</span>
                                            <span className="block truncate text-xs text-muted-foreground">
                                                {day(a.publishedAt)}
                                                {a.summary ? ` · ${a.summary}` : ""}
                                                {a.imageUrl ? "" : " · no cover photo"}
                                            </span>
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
