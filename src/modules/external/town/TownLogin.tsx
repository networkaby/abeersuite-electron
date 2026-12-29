"use client";

import { useState } from "react";
import PortalOtpLoginForm from "@/modules/external/portal/PortalOtpLoginForm";
import { TOWN_PASS_KEY } from "@/shared/lib/constants/townLogin";

/** Proves the mobile number, then goes back to the town with a pass. `state` null: they did not come from there. */
export default function TownLogin({ site, state }: { site: string; state: string | null }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const town = `${site}/3d`;

    const back = async () => {
        setBusy(true);
        setError("");
        try {
            const res = await fetch("/api/town/pass", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state }) });
            const body = (await res.json().catch(() => null)) as { pass?: string; error?: string } | null;
            if (!res.ok || !body?.pass) throw new Error(body?.error ?? "Could not log you in. Please try again.");
            window.location.replace(`${town}#${TOWN_PASS_KEY}=${body.pass}`);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Could not log you in. Please try again.");
            setBusy(false);
        }
    };

    return (
        <main className="flex min-h-dvh items-center justify-center px-4 py-10">
            <div className="w-full max-w-sm space-y-5">
                <div className="space-y-2">
                    <h1 className="text-2xl font-semibold">Login for the town game</h1>
                    <p className="text-sm text-muted-foreground">
                        Your name, figure and points are then saved. The game never gets your mobile number, and no shop account is made.
                    </p>
                </div>
                {state ? (
                    <PortalOtpLoginForm onVerified={() => void back()} busy={busy} submitError={error} purpose="town" verifyLabel="Go to the town" />
                ) : (
                    <p className="text-sm">Please open the town and press Login there.</p>
                )}
                <p className="text-sm text-muted-foreground">
                    Under 18? Ask your parent first. We never ask for this code on phone or chat.
                </p>
                <a className="inline-flex min-h-11 items-center text-sm underline" href={town}>Back to the town without login</a>
            </div>
        </main>
    );
}
