"use client";

import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { X, Plus, Check, ShieldCheck, ShieldAlert } from "lucide-react";
import { phoneError, emailError } from "@/shared/components/PartySearchAndCreate";
import { extractApiError } from "@/shared/lib/api";
import { parseAliasInput, formatAliasInput } from "@/modules/accountancy/lib/accountAlias";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AddressBook from "@/shared/components/address/AddressBook";
import { BirthdayInput, birthdayFromText, birthdayText } from "@/shared/components/BirthdayInput";
import type { Birthday } from "@/shared/lib/person/birthday";

// verifiedAt: null = a portal self-add the customer has not proved by OTP yet.
// Optional because some callers' row types predate the field.
interface PhoneRow { id: number; phone: string; label: string | null; isPrimary: boolean; verifiedAt?: string | null }
interface EmailRow { id: number; email: string; label: string | null; isPrimary: boolean; verifiedAt?: string | null }

/** Same Verified / Not verified chip the customer sees on /portal/profile. */
function VerifiedChip({ verified }: { verified: boolean }) {
    return verified ? (
        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-emerald-500/40 px-1.5 text-[10px] text-emerald-600 dark:text-emerald-400">
            <ShieldCheck size={10} /> Verified
        </span>
    ) : (
        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-500/40 px-1.5 text-[10px] text-amber-600 dark:text-amber-400">
            <ShieldAlert size={10} /> Not verified
        </span>
    );
}

export interface PersonProfile {
    id: number;
    accountId: number;
    name: string;
    address: string | null;
    aliases: string[];
    phones: PhoneRow[];
    emails: EmailRow[];
    /** Day + month, year optional; null = not known. */
    birthday?: Birthday | null;
}

interface Props {
    profile: PersonProfile;
    /** Called after any save so the parent can re-fetch the detail. */
    onSaved: () => void;
}

export default function PersonProfileEdit({ profile, onSaved }: Props) {
    const [name, setName] = useState(profile.name);
    const [aliases, setAliases] = useState(() => formatAliasInput(profile.aliases));
    const [birthday, setBirthday] = useState(() => birthdayText(profile.birthday ?? null));
    const [phones, setPhones] = useState<PhoneRow[]>(profile.phones);
    const [emails, setEmails] = useState<EmailRow[]>(profile.emails);
    const [saving, setSaving] = useState(false);
    const [addingPhone, setAddingPhone] = useState(false);
    const [newPhone, setNewPhone] = useState("");
    const [addingEmail, setAddingEmail] = useState(false);
    const [newEmail, setNewEmail] = useState("");

    const dirty = name !== profile.name
        || aliases !== formatAliasInput(profile.aliases)
        || JSON.stringify(birthday) !== JSON.stringify(birthdayText(profile.birthday ?? null));

    // Derived — recomputed on each render, no extra state needed.
    // phoneError/emailError return null for empty strings so no guard needed.
    const phoneInputError = phoneError(newPhone.trim());
    const emailInputError = emailError(newEmail.trim());

    const saveBasic = async () => {
        if (!name.trim()) { toast.error("Name is required"); return; }
        const b = birthdayFromText(birthday);
        if ((birthday.day || birthday.month) && !b) { toast.error("Pick both the day and the month of the birthday"); return; }
        setSaving(true);
        try {
            await Promise.all([
                axios.put(`/api/person/${profile.id}`, {
                    name: name.trim(),
                    birthday: b,
                }),
                axios.patch(`/api/accountancy/ledgers/${profile.accountId}`, {
                    aliases: parseAliasInput(aliases),
                }),
            ]);
            toast.success("Saved");
            onSaved();
        } catch (e) {
            toast.error(extractApiError(e, "Save failed"));
        } finally {
            setSaving(false);
        }
    };

    const addPhone = async () => {
        const val = newPhone.trim();
        if (!val) return;
        const err = phoneError(val);
        if (err) { toast.error(err); return; }
        try {
            const { data } = await axios.post<PhoneRow>(`/api/person/${profile.id}/phones`, { value: val });
            setPhones(prev => [...prev, data]);
            setNewPhone("");
            setAddingPhone(false);
        } catch (e) {
            toast.error(extractApiError(e, "Failed to add phone"));
        }
    };

    const deletePhone = async (phoneId: number) => {
        try {
            await axios.delete(`/api/person/${profile.id}/phones/${phoneId}`);
            setPhones(prev => prev.filter(p => p.id !== phoneId));
        } catch {
            toast.error("Failed to remove phone");
        }
    };

    const makePhonePrimary = async (phoneId: number) => {
        try {
            await axios.patch(`/api/person/${profile.id}/phones/${phoneId}`, { isPrimary: true });
            setPhones(prev => prev.map(p => ({ ...p, isPrimary: p.id === phoneId })));
        } catch (e) {
            toast.error(extractApiError(e, "Failed to set primary phone"));
        }
    };

    const addEmail = async () => {
        const val = newEmail.trim();
        if (!val) return;
        const err = emailError(val);
        if (err) { toast.error(err); return; }
        try {
            const { data } = await axios.post<EmailRow>(`/api/person/${profile.id}/emails`, { value: val });
            setEmails(prev => [...prev, data]);
            setNewEmail("");
            setAddingEmail(false);
        } catch (e) {
            toast.error(extractApiError(e, "Failed to add email"));
        }
    };

    const deleteEmail = async (emailId: number) => {
        try {
            await axios.delete(`/api/person/${profile.id}/emails/${emailId}`);
            setEmails(prev => prev.filter(e => e.id !== emailId));
        } catch {
            toast.error("Failed to remove email");
        }
    };

    const makeEmailPrimary = async (emailId: number) => {
        try {
            await axios.patch(`/api/person/${profile.id}/emails/${emailId}`, { isPrimary: true });
            setEmails(prev => prev.map(e => ({ ...e, isPrimary: e.id === emailId })));
        } catch (e) {
            toast.error(extractApiError(e, "Failed to set primary email"));
        }
    };

    return (
        <div className="space-y-6">
            {/* ── Name + Address ── */}
            <div className="space-y-3">
                <div className="space-y-1.5">
                    <Label htmlFor="pe-name">Name</Label>
                    <Input id="pe-name" value={name} onChange={e => setName(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="pe-aliases">
                        Keywords <span className="font-normal text-muted-foreground">— optional, comma separated</span>
                    </Label>
                    <Input
                        id="pe-aliases"
                        value={aliases}
                        onChange={e => setAliases(e.target.value)}
                        placeholder="Alternate names to find this customer by"
                    />
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="pe-birthday">
                        Birthday <span className="font-normal text-muted-foreground">— optional; year not needed. Used by the Birthday coupon automation.</span>
                    </Label>
                    <BirthdayInput id="pe-birthday" value={birthday} onChange={setBirthday} />
                </div>
                {dirty && (
                    <Button size="sm" onClick={() => void saveBasic()} disabled={saving}>
                        {saving ? "Saving…" : "Save changes"}
                    </Button>
                )}
            </div>

            {/* ── Addresses ── the main one is what bills print (Person.address). */}
            <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Addresses</p>
                <AddressBook apiBase={`/api/person/${profile.id}/addresses`} emptyText="No address added." onChanged={onSaved} />
            </div>

            {/* ── Phones ── */}
            <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Phones</p>
                {phones.length === 0 && !addingPhone && (
                    <p className="text-sm text-muted-foreground">No phones added.</p>
                )}
                {phones.map(p => (
                    <div key={p.id} className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm">
                        <span className="flex-1 font-medium">{p.phone}</span>
                        <VerifiedChip verified={p.verifiedAt != null} />
                        {p.isPrimary ? (
                            <span className="shrink-0 text-[10px] text-primary">Primary</span>
                        ) : (
                            phones.length > 1 && (
                                <button
                                    type="button"
                                    onClick={() => void makePhonePrimary(p.id)}
                                    className="shrink-0 text-[10px] text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
                                >
                                    Make primary
                                </button>
                            )
                        )}
                        {p.label && <span className="shrink-0 text-xs text-muted-foreground">{p.label}</span>}
                        <Button
                            onClick={() => void deletePhone(p.id)}
                            variant="ghost"
                            size="icon-xs"
                            className="shrink-0 text-muted-foreground/65 hover:text-destructive"
                        >
                            <X size={13} />
                        </Button>
                    </div>
                ))}
                {addingPhone ? (
                    <div className="space-y-1">
                        <div className="flex gap-2">
                            <Input
                                value={newPhone}
                                onChange={e => setNewPhone(e.target.value)}
                                onKeyDown={e => {
                                    if (e.key === "Enter") { void addPhone(); }
                                    if (e.key === "Escape") { setAddingPhone(false); setNewPhone(""); }
                                }}
                                placeholder="Phone number"
                                autoFocus
                                className={`flex-1 ${phoneInputError ? "border-destructive focus-visible:ring-destructive" : ""}`}
                            />
                            <Button
                                onClick={() => void addPhone()}
                                size="sm"
                                disabled={!newPhone.trim() || !!phoneInputError}
                            >
                                <Check size={13} />
                            </Button>
                            <Button onClick={() => { setAddingPhone(false); setNewPhone(""); }} variant="ghost" size="icon-sm">
                                <X size={14} />
                            </Button>
                        </div>
                        {phoneInputError && (
                            <p className="text-xs text-destructive">{phoneInputError}</p>
                        )}
                    </div>
                ) : (
                    <Button onClick={() => setAddingPhone(true)} variant="link" size="xs" className="h-auto p-0 text-xs">
                        <Plus size={13} /> Add phone
                    </Button>
                )}
            </div>

            {/* ── Emails ── */}
            <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Emails</p>
                {emails.length === 0 && !addingEmail && (
                    <p className="text-sm text-muted-foreground">No emails added.</p>
                )}
                {emails.map(em => (
                    <div key={em.id} className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm">
                        <span className="flex-1">{em.email}</span>
                        <VerifiedChip verified={em.verifiedAt != null} />
                        {em.isPrimary ? (
                            <span className="shrink-0 text-[10px] text-primary">Primary</span>
                        ) : (
                            emails.length > 1 && (
                                <button
                                    type="button"
                                    onClick={() => void makeEmailPrimary(em.id)}
                                    className="shrink-0 text-[10px] text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
                                >
                                    Make primary
                                </button>
                            )
                        )}
                        {em.label && <span className="shrink-0 text-xs text-muted-foreground">{em.label}</span>}
                        <Button
                            onClick={() => void deleteEmail(em.id)}
                            variant="ghost"
                            size="icon-xs"
                            className="shrink-0 text-muted-foreground/65 hover:text-destructive"
                        >
                            <X size={13} />
                        </Button>
                    </div>
                ))}
                {addingEmail ? (
                    <div className="space-y-1">
                        <div className="flex gap-2">
                            <Input
                                value={newEmail}
                                onChange={e => setNewEmail(e.target.value)}
                                onKeyDown={e => {
                                    if (e.key === "Enter") { void addEmail(); }
                                    if (e.key === "Escape") { setAddingEmail(false); setNewEmail(""); }
                                }}
                                placeholder="Email address"
                                autoFocus
                                className={`flex-1 ${emailInputError ? "border-destructive focus-visible:ring-destructive" : ""}`}
                            />
                            <Button
                                onClick={() => void addEmail()}
                                size="sm"
                                disabled={!newEmail.trim() || !!emailInputError}
                            >
                                <Check size={13} />
                            </Button>
                            <Button onClick={() => { setAddingEmail(false); setNewEmail(""); }} variant="ghost" size="icon-sm">
                                <X size={14} />
                            </Button>
                        </div>
                        {emailInputError && (
                            <p className="text-xs text-destructive">{emailInputError}</p>
                        )}
                    </div>
                ) : (
                    <Button onClick={() => setAddingEmail(true)} variant="link" size="xs" className="h-auto p-0 text-xs">
                        <Plus size={13} /> Add email
                    </Button>
                )}
            </div>
        </div>
    );
}
