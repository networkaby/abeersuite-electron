"use client";

/**
 * Shared "search a party or create one" surface used by POS and the
 * QuickTicket dialog. Owns:
 *  - in-memory search of the whole party list, with arrow-key / enter navigation
 *  - a hit dropdown with a "New customer: {q}" CTA
 *  - the create dialog (Person + optional Company with state / PIN / GSTIN,
 *    smart focus, address mirroring, Indian + intl phone / email / PIN validation)
 *
 * Both POS and the new-ticket dialog consume it via `onPicked`; the caller
 * decides what to do next (fetch a customer snapshot, advance a wizard step…).
 *
 * Validators (phoneError, emailError, pinError, isPhoneLike) and the picked-
 * party shape are exported for callers that want to reuse them inline.
 */

import {
    forwardRef,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent as ReactKeyboardEvent,
    type MouseEvent as ReactMouseEvent,
    type ReactNode,
} from "react";
import { extractApiError } from "@/shared/lib/api/extractApiError";
import axios from "axios";
import { toast } from "sonner";
import { Building2, ChevronDown, Search, User, UserPlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { usePartySearch, usePartyList, toPartyHit, type PartyHit } from "@/shared/hooks/usePartySearch";
import { separatingField } from "@/shared/lib/parties/partySearch";
import { browseParties, invalidateParties, MAX_HITS } from "@/shared/lib/parties";
import { FieldError } from "@/shared/components/FieldError";
import { focusWhenReady } from "@/shared/lib/ui/focusWhenReady";

export type PickedParty = {
    kind: "customer" | "company";
    id: number;
    name: string;
    phone: string | null;
    accountId: number | null;
    linkedCompanies?: { id: number; name: string; accountId: number | null }[];
};

export type PartySearchAndCreateHandle = {
    /** Focus the search input. */
    focus: () => void;
    /** Reset the input + close the dialog. */
    clear: () => void;
    /** Open the create dialog directly (used by standalone "New customer" buttons). */
    openNew: () => void;
};

export type PartySearchAndCreateProps = {
    onPicked: (party: PickedParty) => void;
    /** Show the input as readOnly (e.g. POS locks once a party is chosen). */
    locked?: boolean;
    /** Auto-focus the input on mount. */
    autoFocus?: boolean;
    /**
     * Pre-fill the search box on mount. Lets a caller carry over text the user
     * already typed elsewhere (e.g. Front Office searched, found nothing, and
     * opened this widget to register) so they don't retype — the
     * "New customer: …" row is immediately available, just like POS.
     */
    initialQuery?: string;
    /** Override the default placeholder. */
    placeholder?: string;
    /** Extra render slot inside the hit dropdown's footer (rarely used). */
    footerSlot?: ReactNode;
    /** Optional className for the outer wrapper. */
    className?: string;
    /** Notified when the internal create dialog opens / closes. */
    onDialogOpenChange?: (open: boolean) => void;
    /**
     * The party group this picker represents — drives BOTH the default search
     * filter AND where the auto-created ledger lands. Pass `null` for an
     * "all parties" picker that creates under Sundry Debtors (legacy default).
     *
     *   POS / Sale / CN  → "Sundry Debtors"   (customers)
     *   Purchase / DN     → "Sundry Creditors" (suppliers)
     */
    partyGroup?: "Sundry Debtors" | "Sundry Creditors" | null;
    /**
     * Render a small "Include Sundry <other> too" checkbox under the search
     * input so the user can temporarily widen the search across the aisle.
     * Useful in Sale (a long-time customer may also be a supplier) and
     * Purchase (vice versa). Defaults to false — POS / CN / DN stay strict.
     */
    allowIncludeOther?: boolean;
    /**
     * Hide the optional Company section in the inline create dialog when only
     * a Person row makes sense. Defaults to true.
     */
    allowCompanyCreate?: boolean;
    /**
     * When true, opening the create dialog pre-fills the Company Name field
     * (instead of Person Name) and focuses it. Useful for purchase contexts
     * where suppliers are almost always companies.
     */
    defaultToCompany?: boolean;
    /**
     * A full mobile number (10+ digits, nothing else) shows only the party that
     * owns that exact number — no near misses — so the counter never bills the
     * wrong person; no owner leaves just "New customer". Compared on the last
     * 10 digits, so +91 / 0 prefixes match. POS pickers set it.
     */
    exactPhoneOnly?: boolean;
};

/** The last 10 digits of a query that is only a phone number, else null. */
function fullMobileOf(q: string): string | null {
    if (!/^[+\d\s-]+$/.test(q)) return null;
    const d = q.replace(/\D/g, "");
    return d.length >= 10 ? d.slice(-10) : null;
}

// ── Validators ──────────────────────────────────────────────────────────────

const RE_INDIAN_PHONE = /^[6-9]\d{9}$/;
const RE_INTL_PHONE = /^\+\d{1,3}[\s-]?\d{6,14}$/;
export function phoneError(raw: string): string | null {
    const v = raw.trim().replace(/\s+/g, " ");
    if (!v) return null;
    if (RE_INDIAN_PHONE.test(v.replace(/\s|-/g, ""))) return null;
    if (RE_INTL_PHONE.test(v)) return null;
    return "10-digit Indian (6/7/8/9 first) or +CC…";
}

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function emailError(raw: string): string | null {
    const v = raw.trim();
    if (!v) return null;
    if (RE_EMAIL.test(v)) return null;
    return "Looks invalid";
}

const RE_PIN = /^[1-9]\d{5}$/;
export function pinError(raw: string): string | null {
    const v = raw.trim();
    if (!v) return null;
    if (RE_PIN.test(v)) return null;
    return "6 digits";
}

export function isPhoneLike(q: string): boolean {
    const trimmed = q.trim();
    if (trimmed.length < 4) return false;
    const digits = trimmed.replace(/\D/g, "").length;
    const letters = trimmed.replace(/[^a-zA-Z]/g, "").length;
    return digits >= 4 && letters === 0;
}

// ── Component ───────────────────────────────────────────────────────────────

// A row in the dropdown is either a direct search hit (person/company) or a
// company surfaced under a person because that person is linked to it — a
// customer may bill to himself OR to any of his companies.
type LinkedCompanyRef = { id: number; name: string; accountId: number | null };
type DisplayRow =
    | { kind: "hit"; hit: PartyHit }
    | { kind: "linked"; company: LinkedCompanyRef; via: string };

const EMPTY_NEW_PARTY = {
    name: "", phone: "", email: "", address: "",
    companyName: "", companyPhone: "", companyEmail: "", companyAddress: "",
    companyState: "", companyPinCode: "", companyGstin: "",
};

export const PartySearchAndCreate = forwardRef<
    PartySearchAndCreateHandle,
    PartySearchAndCreateProps
>(function PartySearchAndCreate(
    {
        onPicked, locked = false, autoFocus = false, placeholder, footerSlot, className,
        onDialogOpenChange, partyGroup = null, allowIncludeOther = false, allowCompanyCreate = true,
        defaultToCompany = false, initialQuery = "", exactPhoneOnly = false,
    },
    ref,
) {
    // Seed from initialQuery so callers can carry over text the user already
    // typed. Radix unmounts dialog content on close, so a fresh mount re-seeds.
    const [query, setQuery] = useState(initialQuery);
    /** The row the user moved to; null = nobody moved, so the default for these rows. */
    const [movedTo, setMovedTo] = useState<number | null>(null);
    const listRef = useRef<HTMLUListElement>(null);
    const movedByKey = useRef(false);
    const [includeOther, setIncludeOther] = useState(false);
    const [isFocused, setIsFocused] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    // Effective group filter — strict to `partyGroup` unless the user opted to
    // widen the search via the "Include Sundry <other> too" checkbox.
    const effectiveGroup = partyGroup && !includeOther ? partyGroup : undefined;
    const { hits, loading, guessIds } = usePartySearch(query, { enabled: !locked, group: effectiveGroup });
    const { parties } = usePartyList();
    // Auto-create lands in the picker's `partyGroup` (or default Sundry Debtors).
    const createUnderGroup = partyGroup ?? undefined;
    const otherGroup: "Sundry Debtors" | "Sundry Creditors" | null =
        partyGroup === "Sundry Debtors" ? "Sundry Creditors"
        : partyGroup === "Sundry Creditors" ? "Sundry Debtors"
        : null;

    // Browse-on-focus: show the group's own list whenever the input is active and
    // empty (initial focus, or after backspace/delete clears the field). Read
    // straight from the held list — this used to ask `/api/person?lookup=` with
    // an empty query, which ranked nothing and therefore answered `[]` every
    // single time, so the feature never once worked.
    const browseHits = useMemo<PartyHit[]>(() => {
        if (!isFocused || query.trim() || locked || !partyGroup) return [];
        return browseParties(parties, { group: partyGroup, limit: MAX_HITS }).map(toPartyHit);
    }, [isFocused, query, locked, partyGroup, parties]);

    // activeHits: use the browse list when the query is empty, search hits otherwise.
    const fullMobile = exactPhoneOnly ? fullMobileOf(query.trim()) : null;
    const exactPhoneHits = useMemo<PartyHit[] | null>(() => {
        if (!fullMobile) return null;
        return parties
            .filter((p) => (!effectiveGroup || p.accountGroup === effectiveGroup)
                && p.phones.some((ph) => ph.replace(/\D/g, "").slice(-10) === fullMobile))
            .map(toPartyHit);
    }, [fullMobile, parties, effectiveGroup]);
    const activeHits = !query.trim() ? browseHits : (exactPhoneHits ?? hits);

    // Flatten hits into the navigable list, expanding each person's linked
    // companies into their own selectable sub-rows. A company that is already a
    // top-level hit (matched directly by name/phone) is not repeated, and each
    // linked company shows once even if two persons link to it.
    const displayRows = useMemo<DisplayRow[]>(() => {
        const rows: DisplayRow[] = [];
        const shownCompanyIds = new Set<number>(
            activeHits.filter((h) => h.type === "company").map((h) => h.id),
        );
        for (const hit of activeHits) {
            rows.push({ kind: "hit", hit });
            if (hit.type !== "customer") continue;
            for (const lc of hit.linkedCompanies ?? []) {
                if (shownCompanyIds.has(lc.id)) continue;
                shownCompanyIds.add(lc.id);
                rows.push({ kind: "linked", company: lc, via: hit.name });
            }
        }
        return rows;
    }, [activeHits]);

    // Which field would best narrow this list — the question worth asking next.
    // With several people still matching, the cashier should be told what
    // separates them ("which area?" vs "last four digits?") instead of reading
    // every row to work it out. Leading the second line with that field is enough:
    // the eye lands on the thing that differs.
    const leadWith = useMemo(() => separatingField(activeHits), [activeHits]);

    // Back to the default row, at the top of the list, when the visible rows change
    useEffect(() => {
        setMovedTo(null);
        listRef.current?.scrollTo({ top: 0 });
    }, [displayRows]);

    // ── Create dialog state ─────────────────────────────────────────────────
    const [openDialog, setOpenDialog] = useState(false);
    useEffect(() => { onDialogOpenChange?.(openDialog); }, [openDialog, onDialogOpenChange]);
    const [openedAsPhoneQuery, setOpenedAsPhoneQuery] = useState(false);
    const [newParty, setNewParty] = useState(EMPTY_NEW_PARTY);
    const [companyAddressTouched, setCompanyAddressTouched] = useState(false);
    const [creating, setCreating] = useState(false);
    // Surface server-side errors (e.g. "phone already used") inline so the user
    // can fix the offending field without scanning toasts that may have already
    // disappeared. `field` highlights the input that triggered the error.
    const [serverError, setServerError] = useState<{ message: string; field?: string } | null>(null);

    const nameRef = useRef<HTMLInputElement>(null);
    const phoneRef = useRef<HTMLInputElement>(null);
    const addressRef = useRef<HTMLTextAreaElement>(null);
    const companyNameRef = useRef<HTMLInputElement>(null);
    const companyPhoneRef = useRef<HTMLInputElement>(null);
    const companyAddressRef = useRef<HTMLTextAreaElement>(null);

    // Latest openNewParty reference (closure over current `query`). Read via ref
    // from the imperative handle so consumers' "New customer" buttons always see
    // the up-to-date query.
    const openNewPartyRef = useRef<() => void>(() => { });
    useImperativeHandle(ref, () => ({
        focus: () => { focusWhenReady(() => inputRef.current); },
        clear: () => {
            setQuery("");
            setOpenDialog(false);
        },
        openNew: () => openNewPartyRef.current(),
    }), []);

    // Smart focus on dialog open + reset any stale banner from a prior attempt.
    useEffect(() => {
        if (!openDialog) return;
        setServerError(null);
        const t = setTimeout(() => {
            if (defaultToCompany && !openedAsPhoneQuery)
                companyNameRef.current?.focus();
            else
                (openedAsPhoneQuery ? nameRef.current : phoneRef.current)?.focus();
        }, 50);
        return () => clearTimeout(t);
    }, [openDialog, openedAsPhoneQuery, defaultToCompany]);

    // Clear the banner the moment the user touches any field — they're
    // fixing the input, the error is no longer current.
    useEffect(() => {
        if (!serverError) return;
        setServerError(null);
    // intentionally NOT depending on serverError to avoid a clear-loop;
    // any newParty mutation clears the banner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [newParty]);

    // Mirror person address → company address until user edits it
    useEffect(() => {
        if (companyAddressTouched) return;
        if (!newParty.companyName.trim()) return;
        if (newParty.companyAddress === newParty.address) return;
        setNewParty((s) => ({ ...s, companyAddress: s.address }));
    }, [newParty.address, newParty.companyName, newParty.companyAddress, companyAddressTouched]);

    const showCompanySection = newParty.companyName.trim().length > 0;
    // A person needs name + at least one contact (phone or email). A company
    // can be created without contact info. The rule mirrors the "person without
    // a phone or email is unreachable" policy enforced UI-side.
    const wantsPerson = newParty.name.trim().length > 0;
    const wantsCompany = newParty.companyName.trim().length > 0;
    const personHasContact = !!(newParty.phone.trim() || newParty.email.trim());
    const personValid = !wantsPerson || personHasContact;
    const canSubmitCreate = (wantsPerson || wantsCompany) && personValid;

    // ── Pick handlers ───────────────────────────────────────────────────────

    const pickHit = (hit: PartyHit) => {
        if (hit.accountId == null) {
            toast.error(`${hit.name} has no ledger account yet`);
            return;
        }
        setQuery(hit.name);
        onPicked({
            kind: hit.type,
            id: hit.id,
            name: hit.name,
            phone: hit.phone,
            accountId: hit.accountId,
            linkedCompanies: hit.linkedCompanies,
        });
    };

    // Pick a company that surfaced as a person's linked-company sub-row — the
    // customer is billing to his company, not to himself. We only have the
    // company's ledger from the search payload (no phone), which is enough for
    // the voucher to hit the right party.
    const pickCompany = (company: { id: number; name: string; accountId: number | null }) => {
        if (company.accountId == null) {
            toast.error(`${company.name} has no ledger account yet`);
            return;
        }
        setQuery(company.name);
        onPicked({
            kind: "company",
            id: company.id,
            name: company.name,
            phone: null,
            accountId: company.accountId,
        });
    };

    const openNewParty = () => { doOpenNewParty(); };
    // Keep ref in sync each render so the imperative handle's closure isn't stale.
    openNewPartyRef.current = () => { doOpenNewParty(); };

    function doOpenNewParty() {
        const q = query.trim();
        // Defensive re-check before opening: only auto-pick on an EXACT name
        // match. Prefix matches (e.g. "datamat" → "datamation465") must fall
        // through so the user can still create a similarly-named party.
        //
        // Read over the whole held list rather than the ranked hits: the dropdown
        // shows eight rows, and the party whose name this exactly is may be the
        // ninth. Missing it is how a duplicate party gets created.
        if (q.length >= 2) {
            const qLower = q.toLowerCase();
            const exact = parties.find((p) =>
                p.name.trim().toLowerCase() === qLower
                && (!effectiveGroup || p.accountGroup === effectiveGroup),
            );
            if (exact) {
                pickHit(toPartyHit(exact));
                return;
            }
        }
        const phoneLike = isPhoneLike(q);
        setOpenedAsPhoneQuery(phoneLike);
        const toCompany = defaultToCompany && !phoneLike;
        setNewParty({
            ...EMPTY_NEW_PARTY,
            companyName: toCompany ? q : "",
            name:        toCompany ? "" : (phoneLike ? "" : q),
            phone:       phoneLike ? q : "",
        });
        setCompanyAddressTouched(false);
        setOpenDialog(true);
    };

    // "New customer" shows whenever the query is long enough to allow creation.
    // Its place says how sure the list is: BELOW the rows when even one of them
    // genuinely matched (the highlight starts on the first match, Enter picks it),
    // ABOVE them when all are guesses or there are none (the highlight starts on
    // it, Enter opens it). It sticks to its end of the list, so it needs no scroll.
    // Arrow nav, Enter and the rendered highlight all read `highlighted`.
    const showNewCustomerRow = !locked && query.trim().length >= 2;
    const isGuess = (hit: PartyHit) => !exactPhoneHits && guessIds.has(`${hit.type}:${hit.id}`);
    const newOnTop = showNewCustomerRow && activeHits.every(isGuess);
    const newCustomerIndex = newOnTop ? -1 : displayRows.length;
    const firstIndex = newOnTop ? newCustomerIndex : 0;
    const lastIndex = showNewCustomerRow && !newOnTop ? newCustomerIndex : displayRows.length - 1;
    const highlighted = movedTo ?? firstIndex;
    /** Rows scroll into view clear of the sticky row. On the list, not the rows:
     *  Chrome ignores a row's own scroll margin once the row is inside the box. */
    const scrollGap = newOnTop ? "scroll-pt-10" : "scroll-pb-10";
    /** Exactly one real match left — the moment the cashier can greet by name. */
    const soleMatch = displayRows.length === 1 && !newOnTop;

    // The list is taller than its box: keep the row the arrows reach in view.
    useEffect(() => {
        if (!movedByKey.current) return;
        movedByKey.current = false;
        listRef.current?.querySelector("[data-highlighted=true]")?.scrollIntoView({ block: "nearest" });
    }, [highlighted]);

    const moveHighlight = (to: number) => {
        if (to === highlighted) return;
        movedByKey.current = true;
        setMovedTo(to);
    };

    // Only a mouse that really moved takes the highlight. The list opening or
    // scrolling under a resting one also fires mouse events, and Enter would then
    // act on the row that happens to be there.
    const highlightOnMove = (index: number) => (e: ReactMouseEvent) => {
        if (e.movementX || e.movementY) setMovedTo(index);
    };

    const pickRow = (row: DisplayRow) => {
        if (row.kind === "hit") pickHit(row.hit);
        else pickCompany(row.company);
    };

    const onSearchKeyDown = async (e: ReactKeyboardEvent<HTMLInputElement>) => {
        if (e.key === "ArrowDown") {
            if (displayRows.length === 0) return;
            e.preventDefault();
            moveHighlight(Math.min(highlighted + 1, lastIndex));
        } else if (e.key === "ArrowUp") {
            if (displayRows.length === 0) return;
            e.preventDefault();
            moveHighlight(Math.max(highlighted - 1, firstIndex));
        } else if (e.key === "Enter") {
            if (query.trim().length < 2) return;
            e.preventDefault();
            // Explicit "New customer" row → open the create dialog. doOpenNewParty
            // still does an exact-match safety check before opening.
            if (showNewCustomerRow && highlighted === newCustomerIndex) {
                openNewParty();
                return;
            }
            if (displayRows.length > 0) {
                const row = displayRows[highlighted] ?? displayRows[0];
                if (row) pickRow(row);
                return;
            }
            // No hits yet (debounce may not have fired) — fall through to the
            // create dialog; doOpenNewParty handles the exact-match re-check.
            openNewParty();
        } else if (e.key === "Escape" && query) {
            // Clearing the search is this press's whole job — marked so the screen
            // behind does not also act on it (see useEscape). An empty box lets Esc through.
            e.preventDefault();
            setQuery("");
        }
    };

    const submitCreate = async () => {
        setServerError(null);                       // clear any prior banner
        const hasPerson = newParty.name.trim().length > 0;
        const hasCompany = newParty.companyName.trim().length > 0;
        if (!hasPerson && !hasCompany) {
            toast.error("Need at least a name or a company");
            nameRef.current?.focus();
            return;
        }
        // A person row is unreachable without a contact channel — UI gate
        // mirrors the customer-care policy: "no phone, no email → don't book".
        if (hasPerson && !(newParty.phone.trim() || newParty.email.trim())) {
            toast.error("Add a phone or email for the person");
            phoneRef.current?.focus();
            return;
        }
        const checks: Array<[string | null, string, () => void]> = [
            [phoneError(newParty.phone), "Phone", () => phoneRef.current?.focus()],
            [emailError(newParty.email), "Email", () => { /* tab-skipped */ }],
            [phoneError(newParty.companyPhone), "Company phone", () => companyPhoneRef.current?.focus()],
            [emailError(newParty.companyEmail), "Company email", () => { /* tab-skipped */ }],
            [pinError(newParty.companyPinCode), "PIN code", () => { /* no ref */ }],
        ];
        for (const [err, label, focus] of checks) {
            if (err) { toast.error(`${label}: ${err}`); focus(); return; }
        }
        setCreating(true);
        try {
            let personId: number | null = null;
            let personName = "";
            let personPhone: string | null = null;
            let personAccountId: number | null = null;
            if (hasPerson) {
                const personRes = await axios.post<{
                    id: number;
                    name: string;
                    phone?: string | null;
                    account?: { id: number } | null;
                }>("/api/person", {
                    name: newParty.name.trim(),
                    phones: newParty.phone.trim() ? [newParty.phone.trim()] : [],
                    emails: newParty.email.trim() ? [newParty.email.trim()] : [],
                    address: newParty.address.trim(),
                    ...(createUnderGroup ? { accountGroup: createUnderGroup } : {}),
                });
                personId = personRes.data.id;
                personName = personRes.data.name;
                personPhone = personRes.data.phone ?? (newParty.phone.trim() || null);
                personAccountId = personRes.data.account?.id ?? null;
            }

            let companyId: number | null = null;
            let companyName = "";
            let companyAccountId: number | null = null;
            if (hasCompany) {
                const companyRes = await axios.post<{
                    id: number;
                    name: string;
                    account?: { id: number } | null;
                }>("/api/companies", {
                    name: newParty.companyName.trim(),
                    phones: newParty.companyPhone.trim() ? [newParty.companyPhone.trim()] : [],
                    emails: newParty.companyEmail.trim() ? [newParty.companyEmail.trim()] : [],
                    address: [
                        newParty.companyAddress.trim(),
                        [newParty.companyState.trim(), newParty.companyPinCode.trim()]
                            .filter(Boolean).join(" - "),
                    ].filter(Boolean).join("\n"),
                    taxId: newParty.companyGstin.trim(),
                    ...(createUnderGroup ? { accountGroup: createUnderGroup } : {}),
                });
                companyId = companyRes.data.id;
                companyName = companyRes.data.name;
                companyAccountId = companyRes.data.account?.id ?? null;
            }

            // Link person to company if both were created
            if (personId && companyId) {
                try {
                    await axios.post(`/api/companies/${companyId}/links`, { personId });
                } catch { /* non-fatal; both rows still exist */ }
            }

            // Drop the kept parties so the next search cannot be answered without
            // the server. A brand-new customer is not in the cache — but a cached
            // regular with a similar name IS, and answering from that alone would
            // hide who we just created. Rare enough (a few parties a day) that
            // refilling from the next few lookups costs nothing worth counting.
            void invalidateParties();

            // Pick: company takes precedence when both created (the bill goes to company)
            const linkedCompanies =
                hasCompany && companyId && hasPerson
                    ? [{ id: companyId, name: companyName, accountId: companyAccountId }]
                    : undefined;

            if (hasCompany && companyId) {
                toast.success(
                    hasPerson
                        ? `Added · ${personName} @ ${companyName} — billing to company`
                        : `Added · ${companyName}`,
                );
                setQuery(companyName);
                onPicked({
                    kind: "company",
                    id: companyId,
                    name: companyName,
                    phone: newParty.companyPhone.trim() || null,
                    accountId: companyAccountId,
                });
            } else if (personId) {
                toast.success(`Added · ${personName}`);
                setQuery(personName);
                onPicked({
                    kind: "customer",
                    id: personId,
                    name: personName,
                    phone: personPhone,
                    accountId: personAccountId,
                    linkedCompanies,
                });
            } else {
                toast.error("Created, but no ledger account was returned — try again");
                return;
            }
            setOpenDialog(false);
            // Return focus to the search input after the dialog closes so the
            // user can continue on the form without having to click.
            focusWhenReady(() => inputRef.current);
        } catch (e: unknown) {
            // Server-side errors carry { error, field? } — e.g. 409 with
            // field: "phone" when the value is already used. Surface inline
            // so the user can fix the offending input, and still toast so a
            // closed dialog is noticed.
            const field = axios.isAxiosError(e)
                ? (e.response?.data as { field?: string } | undefined)?.field
                : undefined;
            const finalMessage = extractApiError(e, "Could not create");
            setServerError({ message: finalMessage, field });
            toast.error(finalMessage);
            // Move focus to the offending input when we know which one
            if (field === "phone") phoneRef.current?.focus();
            else if (field === "companyPhone") companyPhoneRef.current?.focus();
            else if (field === "companyName") companyNameRef.current?.focus();
        } finally {
            setCreating(false);
        }
    };

    const onAddressKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (canSubmitCreate) void submitCreate();
        }
    };

    const onAnyEnterToSubmit = (e: ReactKeyboardEvent) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (canSubmitCreate) void submitCreate();
        }
    };

    const showDropdown = !locked && (displayRows.length > 0 || showNewCustomerRow);

    const newCustomerRow = (
        <li className={`sticky z-10 bg-popover ${newOnTop ? "top-0" : "bottom-0"} ${displayRows.length === 0 ? "" : newOnTop ? "border-b border-border" : "border-t border-border"}`}>
            <button
                type="button"
                onClick={openNewParty}
                data-highlighted={highlighted === newCustomerIndex}
                onMouseMove={highlightOnMove(newCustomerIndex)}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-primary ${highlighted === newCustomerIndex ? "bg-muted" : ""}`}
            >
                <UserPlus size={14} />
                New customer{activeHits.length === 0 ? `: "${query.trim()}"` : ""}
                <span className="ml-auto text-[10px] text-muted-foreground">
                    {loading ? "searching…" : highlighted === newCustomerIndex ? "↵" : ""}
                </span>
            </button>
        </li>
    );

    return (
        <div className={`relative ${className ?? ""}`}>
            {/* Inner relative container so the magnifying-glass icon is centered
                ON THE INPUT only — not on the whole wrapper, which also holds
                the "Include … too" checkbox below and would push the icon
                down to the midpoint between input and checkbox. */}
            <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
                <Input
                    ref={inputRef}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={onSearchKeyDown}
                    onFocus={() => setIsFocused(true)}
                    onBlur={() => setTimeout(() => setIsFocused(false), 150)}
                    placeholder={placeholder ?? "Search person or company by name / phone / email · ↵ to pick · ↵ on no-result to create"}
                    className={`pl-9 ${locked ? "bg-muted/50 cursor-default" : ""}`}
                    readOnly={locked}
                    autoFocus={autoFocus}
                    title={locked ? "Locked — clear to search again" : undefined}
                />
            </div>
            {allowIncludeOther && otherGroup && !locked && (
                <label className="mt-1 flex items-center gap-1.5 pl-1 text-[11px] text-muted-foreground select-none cursor-pointer">
                    <input
                        type="checkbox"
                        checked={includeOther}
                        onChange={(e) => setIncludeOther(e.target.checked)}
                        className="h-3 w-3 accent-primary cursor-pointer"
                        tabIndex={-1}
                    />
                    Include {otherGroup} too
                </label>
            )}
            {showDropdown && (
                <ul ref={listRef} className={`absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-md border border-border bg-popover shadow-lg ${showNewCustomerRow ? scrollGap : ""}`}>
                    {newOnTop && newCustomerRow}
                    {displayRows.map((row, i) => {
                        if (row.kind === "linked") {
                            const lc = row.company;
                            return (
                                <li key={`linked-${lc.id}`}>
                                    <button
                                        type="button"
                                        onClick={() => pickCompany(lc)}
                                        data-highlighted={i === highlighted}
                                        onMouseMove={highlightOnMove(i)}
                                        className={`flex w-full items-start gap-3 py-2 pl-9 pr-3 text-left text-sm ${i === highlighted ? "bg-muted" : ""}`}
                                    >
                                        <Building2 size={14} className="mt-0.5 shrink-0 text-muted-foreground" />
                                        <div className="flex min-w-0 flex-1 flex-col">
                                            <div className="flex items-center gap-2">
                                                <span className="min-w-0 flex-1 truncate">{lc.name}</span>
                                                <Badge variant="outline" className="shrink-0 text-[10px]">
                                                    Company
                                                </Badge>
                                            </div>
                                            <div className="truncate text-[11px] text-muted-foreground">
                                                bill to company · via {row.via}
                                            </div>
                                        </div>
                                    </button>
                                </li>
                            );
                        }
                        const c = row.hit;
                        return (
                            <li key={`${c.type}-${c.id}`}>
                                <button
                                    type="button"
                                    onClick={() => pickHit(c)}
                                    data-highlighted={i === highlighted}
                                    onMouseMove={highlightOnMove(i)}
                                    /* Confidence by colour: a row a word of the query really
                                       matched reads normally, a guess — nothing matched outright,
                                       only a typo or letter-pair closeness — reads amber. And a
                                       lone survivor gets a ring, because that is the moment the
                                       cashier can greet by name and it should not need reading
                                       to spot. */
                                    className={`flex w-full items-start gap-3 px-3 py-2 text-left text-sm ${isGuess(c) ? "text-amber-700 dark:text-amber-400" : ""} ${soleMatch
                                        ? "bg-emerald-50 ring-1 ring-inset ring-emerald-400/70 dark:bg-emerald-950/40 dark:ring-emerald-500/50"
                                        : i === highlighted ? "bg-muted" : ""}`}
                                >
                                    {c.type === "company"
                                        ? <Building2 size={14} className="mt-0.5 shrink-0 text-muted-foreground" />
                                        : <User size={14} className="mt-0.5 shrink-0 text-muted-foreground" />}
                                    <div className="flex min-w-0 flex-1 flex-col">
                                        <div className="flex items-center gap-2">
                                            <span className="min-w-0 flex-1 truncate">{c.name}</span>
                                            <Badge variant="secondary" className="shrink-0 text-[10px]">
                                                {c.type === "company" ? "Company" : "Person"}
                                            </Badge>
                                        </div>
                                        {(c.phone || c.address || c.email) && (
                                            <div className="truncate text-[11px] text-muted-foreground">
                                                {(leadWith === "address"
                                                    ? [c.address?.replace(/\s*\n\s*/g, " · "), c.phone, c.email]
                                                    : [c.phone, c.address?.replace(/\s*\n\s*/g, " · "), c.email])
                                                    .filter(Boolean)
                                                    .join(" · ")}
                                            </div>
                                        )}
                                    </div>
                                </button>
                            </li>
                        );
                    })}
                    {showNewCustomerRow && !newOnTop && newCustomerRow}
                    {footerSlot}
                </ul>
            )}

            {/* ── Create dialog ─────────────────────────────────────────── */}
            <Dialog open={openDialog} onOpenChange={setOpenDialog}>
                <DialogContent className={showCompanySection ? "sm:max-w-2xl" : "sm:max-w-md"}>
                    <DialogHeader>
                        <DialogTitle>New customer · ↵ to save</DialogTitle>
                    </DialogHeader>

                    {serverError && (
                        <div
                            role="alert"
                            className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                        >
                            {serverError.message}
                        </div>
                    )}

                    <div className={`grid gap-4 ${showCompanySection ? "sm:grid-cols-2" : ""}`}>
                        {/* Person section */}
                        <div className="space-y-3">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Person {newParty.name.trim() === "" && newParty.companyName.trim() !== "" && <span className="ml-1 text-[10px] normal-case">· skipped</span>}
                            </div>

                            {openedAsPhoneQuery && (
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Phone <span className="text-[10px] text-muted-foreground">— phone or email required</span></Label>
                                        <Input
                                            ref={phoneRef}
                                            value={newParty.phone}
                                            onChange={(e) => setNewParty((s) => ({ ...s, phone: e.target.value }))}
                                            onKeyDown={onAnyEnterToSubmit}
                                            placeholder="10-digit"
                                            inputMode="tel"
                                            aria-invalid={!!phoneError(newParty.phone)}
                                        />
                                        <FieldError message={phoneError(newParty.phone)} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Email <span className="text-[10px] text-muted-foreground">— click to add, Tab skips</span></Label>
                                        <Input
                                            value={newParty.email}
                                            onChange={(e) => setNewParty((s) => ({ ...s, email: e.target.value }))}
                                            onKeyDown={onAnyEnterToSubmit}
                                            placeholder="optional"
                                            inputMode="email"
                                            tabIndex={-1}
                                            aria-invalid={!!emailError(newParty.email)}
                                        />
                                        <FieldError message={emailError(newParty.email)} />
                                    </div>
                                </div>
                            )}

                            <div className="space-y-1.5">
                                <Label>Name {showCompanySection ? <span className="text-[10px] text-muted-foreground">— blank for company-only</span> : "*"}</Label>
                                <Input
                                    ref={nameRef}
                                    value={newParty.name}
                                    onChange={(e) => setNewParty((s) => ({ ...s, name: e.target.value }))}
                                    onKeyDown={onAnyEnterToSubmit}
                                    placeholder="Customer name"
                                />
                            </div>

                            {!openedAsPhoneQuery && (
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Phone <span className="text-[10px] text-muted-foreground">— phone or email required</span></Label>
                                        <Input
                                            ref={phoneRef}
                                            value={newParty.phone}
                                            onChange={(e) => setNewParty((s) => ({ ...s, phone: e.target.value }))}
                                            onKeyDown={onAnyEnterToSubmit}
                                            placeholder="10-digit"
                                            inputMode="tel"
                                            aria-invalid={!!phoneError(newParty.phone)}
                                        />
                                        <FieldError message={phoneError(newParty.phone)} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Email <span className="text-[10px] text-muted-foreground">— click to add, Tab skips</span></Label>
                                        <Input
                                            value={newParty.email}
                                            onChange={(e) => setNewParty((s) => ({ ...s, email: e.target.value }))}
                                            onKeyDown={onAnyEnterToSubmit}
                                            placeholder="optional"
                                            inputMode="email"
                                            tabIndex={-1}
                                            aria-invalid={!!emailError(newParty.email)}
                                        />
                                        <FieldError message={emailError(newParty.email)} />
                                    </div>
                                </div>
                            )}

                            <div className="space-y-1.5">
                                <Label>Address</Label>
                                <Textarea
                                    ref={addressRef}
                                    value={newParty.address}
                                    onChange={(e) => setNewParty((s) => ({ ...s, address: e.target.value }))}
                                    onKeyDown={onAddressKeyDown}
                                    placeholder="optional · ↵ to save · Tab → company"
                                    rows={2}
                                />
                            </div>

                            {allowCompanyCreate && (
                                <div className="space-y-1.5 pt-1">
                                    <Label className="flex items-center gap-1.5 text-muted-foreground">
                                        <ChevronDown size={12} className={showCompanySection ? "rotate-180" : ""} />
                                        Company (optional)
                                    </Label>
                                    <Input
                                        ref={companyNameRef}
                                        value={newParty.companyName}
                                        onChange={(e) => setNewParty((s) => ({ ...s, companyName: e.target.value }))}
                                        onKeyDown={onAnyEnterToSubmit}
                                        placeholder="Company name (leave empty to bill the person)"
                                    />
                                </div>
                            )}
                        </div>

                        {allowCompanyCreate && showCompanySection && (
                            <div className="space-y-3 sm:border-l sm:border-border sm:pl-4">
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                    Company · billing here
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Company phone</Label>
                                        <Input
                                            ref={companyPhoneRef}
                                            value={newParty.companyPhone}
                                            onChange={(e) => setNewParty((s) => ({ ...s, companyPhone: e.target.value }))}
                                            onKeyDown={onAnyEnterToSubmit}
                                            placeholder="own number — no duplicates"
                                            inputMode="tel"
                                            aria-invalid={!!phoneError(newParty.companyPhone)}
                                        />
                                        <FieldError message={phoneError(newParty.companyPhone)} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Company email</Label>
                                        <Input
                                            value={newParty.companyEmail}
                                            onChange={(e) => setNewParty((s) => ({ ...s, companyEmail: e.target.value }))}
                                            onKeyDown={onAnyEnterToSubmit}
                                            placeholder="optional"
                                            inputMode="email"
                                            tabIndex={-1}
                                            aria-invalid={!!emailError(newParty.companyEmail)}
                                        />
                                        <FieldError message={emailError(newParty.companyEmail)} />
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Company address</Label>
                                    <Textarea
                                        ref={companyAddressRef}
                                        value={newParty.companyAddress}
                                        onChange={(e) => {
                                            setCompanyAddressTouched(true);
                                            setNewParty((s) => ({ ...s, companyAddress: e.target.value }));
                                        }}
                                        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (canSubmitCreate) void submitCreate(); } }}
                                        placeholder={`autofilled from person address${companyAddressTouched ? " (edited)" : ""}`}
                                        rows={2}
                                    />
                                </div>
                                <div className="grid grid-cols-[1fr_140px] gap-3">
                                    <div className="space-y-1.5">
                                        <Label>State</Label>
                                        <Input
                                            value={newParty.companyState}
                                            onChange={(e) => setNewParty((s) => ({ ...s, companyState: e.target.value }))}
                                            onKeyDown={onAnyEnterToSubmit}
                                            placeholder="e.g. Assam"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>PIN code</Label>
                                        <Input
                                            value={newParty.companyPinCode}
                                            onChange={(e) => setNewParty((s) => ({ ...s, companyPinCode: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
                                            onKeyDown={onAnyEnterToSubmit}
                                            placeholder="6 digits"
                                            inputMode="numeric"
                                            aria-invalid={!!pinError(newParty.companyPinCode)}
                                        />
                                        <FieldError message={pinError(newParty.companyPinCode)} />
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Company GSTIN</Label>
                                    <Input
                                        value={newParty.companyGstin}
                                        onChange={(e) => setNewParty((s) => ({ ...s, companyGstin: e.target.value.toUpperCase() }))}
                                        onKeyDown={onAnyEnterToSubmit}
                                        placeholder="optional · 15 chars"
                                        className="font-mono"
                                    />
                                </div>
                                <div className="rounded-md border border-border bg-muted/30 p-2 text-xs text-muted-foreground">
                                    The bill goes to the company&apos;s ledger. The person stays as a contact.
                                </div>
                            </div>
                        )}
                    </div>

                    <DialogFooter>
                        <Button variant="ghost" onClick={() => setOpenDialog(false)} disabled={creating}>
                            Cancel
                        </Button>
                        <Button onClick={submitCreate} disabled={creating || !canSubmitCreate}>
                            <UserPlus size={16} /> {creating
                                ? "Creating…"
                                : newParty.name.trim() && showCompanySection ? "Create person + company"
                                    : showCompanySection ? "Create company"
                                        : "Create Person"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
});
