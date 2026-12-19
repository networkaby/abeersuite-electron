"use client";

import { useEffect, useRef, useState } from "react";
import { useEscapeLayer } from "./useEscape";

/// Room the popover needs below the trigger (search box + list) before it flips up.
const DROP_SPACE_PX = 320;

/**
 * The open / close behaviour of a hand-made searchable dropdown (SearchableSelect,
 * TreeTickSelect): outside click and Esc close only this list, the search box takes
 * focus on open, and the list opens upwards near the bottom of the screen.
 */
export function useSelectPopover() {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    /// Decided once, on open (e.g. the last row of a dialog opens upwards).
    const [dropUp, setDropUp] = useState(false);
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (!open) return;
        function onDoc(e: MouseEvent) {
            if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
        }
        document.addEventListener("mousedown", onDoc);
        return () => document.removeEventListener("mousedown", onDoc);
    }, [open]);
    // Esc closes only this list — not the dialog around it, nor the page behind.
    useEscapeLayer(open, () => setOpen(false));

    // Focus the search input each time the popover opens. (The query is reset in
    // `toggle` so we don't call setState in an effect.)
    useEffect(() => {
        if (!open) return;
        requestAnimationFrame(() => inputRef.current?.focus());
    }, [open]);

    function toggle() {
        if (!open) {
            setQuery("");
            const r = wrapRef.current?.getBoundingClientRect();
            setDropUp(!!r && window.innerHeight - r.bottom < DROP_SPACE_PX && r.top > window.innerHeight - r.bottom);
        }
        setOpen((o) => !o);
    }

    return { open, setOpen, toggle, query, setQuery, dropUp, wrapRef, inputRef };
}
