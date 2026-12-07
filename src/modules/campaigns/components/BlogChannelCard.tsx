"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import axios from "axios";
import { Check, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { extractApiError } from "@/shared/lib/api/extractApiError";

type Status = { ready: boolean; canList: boolean; projectSet: boolean; tokenSet: boolean; dataset: string; blogUrl: string; studioUrl: string };

/**
 * Campaigns → Channels: the company site's blog (Sanity). Nothing to sign in
 * to — the project ID and an Editor token go on Settings → App Settings
 * (Blog (Sanity)); then a post's Post to Blog, and the communications job at
 * its time, publish it as an article.
 */
export default function BlogChannelCard() {
    const [status, setStatus] = useState<Status | null>(null);
    const [failed, setFailed] = useState<string | null>(null);

    useEffect(() => {
        axios
            .get<Status>("/api/campaigns/blog")
            .then((r) => setStatus(r.data))
            .catch((e) => setFailed(extractApiError(e, "Could not read the blog setup")));
    }, []);

    const line = failed
        ? failed
        : !status
          ? "Loading…"
          : status.ready
            ? `Posts publish as articles on ${status.blogUrl} (dataset ${status.dataset}). "From a blog post" shares an article on the other channels.`
            : status.canList
              ? "Articles can be shared (\"From a blog post\"), but posts cannot publish yet — add the Sanity write token."
              : "Not set up — add the Sanity project ID and write token on Settings → App Settings → Blog (Sanity).";

    return (
        <section className="rounded-xl border">
            <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                    <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                        {status?.ready && <Check className="h-4 w-4 text-emerald-600" />}
                        Blog — company site
                    </h2>
                    <p className={`text-xs ${failed ? "text-destructive" : "text-muted-foreground"}`}>{line}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {status && !status.ready && (
                        <Button asChild size="sm">
                            <Link href="/office/settings/app-settings">Set up</Link>
                        </Button>
                    )}
                    {status && (
                        <Button asChild size="sm" variant="outline">
                            <a href={status.blogUrl} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="mr-1 h-3.5 w-3.5" /> Open blog
                            </a>
                        </Button>
                    )}
                </div>
            </div>
        </section>
    );
}
