"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

/** The coupon code, large, and the whole box copies it. */
export default function CopyCouponCode({ code }: { code: string }) {
    const [copied, setCopied] = useState(false);

    async function copy() {
        try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            toast.error("Couldn't copy the code");
        }
    }

    return (
        <button
            type="button"
            onClick={copy}
            aria-label={`Copy code ${code}`}
            className="my-1 flex w-full items-center justify-between gap-2 rounded-lg border-2 border-dashed border-primary/60 bg-primary/5 px-3 py-2 text-left text-primary"
        >
            <span className="min-w-0 break-all font-mono text-lg font-bold tracking-wider">{code}</span>
            <span className="flex shrink-0 items-center gap-1 text-xs font-medium">
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                {copied ? "Copied" : "Copy"}
            </span>
        </button>
    );
}
