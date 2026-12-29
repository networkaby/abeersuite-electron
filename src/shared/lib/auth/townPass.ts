import "server-only";

/**
 * The pass for the game in the 3D town: "this is player so-and-so", signed by us, good for five minutes.
 * It never carries the phone number. The player number is made from it with our secret, so the same phone is
 * always the same player, and nobody can go back from the number to the phone. No Person or Account is made:
 * a player is not a customer.
 *
 * TOWN_LOGIN_KEY (32 random bytes, base64url) signs. The game's server knows only the public half, so a thief
 * there cannot make passes. Never change the key: every player would become a new one.
 */

import { createHash, createHmac, createPrivateKey, randomUUID, sign, type KeyObject } from "crypto";
import { TOWN_PASS_TTL_MS, TOWN_SERVER, TOWN_TEST_SERVER } from "@/shared/lib/constants/townLogin";

/** What `node:crypto` wants before the 32 bytes of an Ed25519 key. */
const PKCS8 = Buffer.from("302e020100300506032b657004220420", "hex");
const inDev = () => process.env.NODE_ENV === "development";

/** While developing without a key: a known one, which only the test server on this PC believes. */
function seed(): Buffer | null {
    const own = Buffer.from(process.env.TOWN_LOGIN_KEY?.trim() ?? "", "base64url");
    if (own.length === 32) return own;
    return inDev() ? createHash("sha256").update("abhayapuri-town-test").digest() : null;
}

export const isTownLoginReady = () => seed() !== null;

function signed(what: Record<string, unknown>, from: Buffer): string {
    const key: KeyObject = createPrivateKey({ key: Buffer.concat([PKCS8, from]), format: "der", type: "pkcs8" });
    const body = Buffer.from(JSON.stringify({ ...what, j: randomUUID(), e: Date.now() + TOWN_PASS_TTL_MS })).toString("base64url");
    return `${body}.${sign(null, Buffer.from(body), key).toString("base64url")}`;
}

/** `mobile`: 10 digits out of a verified ticket, never typed. `state`: what the town made for this login. */
export function makeTownPass(mobile: string, state: string): string | null {
    const from = seed();
    if (!from) return null;
    const player = createHmac("sha256", from).update(`town-player:${mobile}`).digest("base64url").slice(0, 22);
    return signed({ t: "in", p: player, s: state }, from);
}

/** May one more code be sent for the game today? The game's server counts; without its answer: no. */
export async function mayGetTownCode(): Promise<boolean> {
    const from = seed();
    if (!from) return false;
    try {
        const res = await fetch(`${inDev() ? TOWN_TEST_SERVER : TOWN_SERVER}/me/code`, {
            method: "POST", body: signed({ t: "code" }, from), signal: AbortSignal.timeout(5000), cache: "no-store",
        });
        // An older game server says 200 to everything, but not this.
        const said = (await res.json().catch(() => null)) as { ok?: boolean } | null;
        return res.ok && said?.ok === true;
    } catch (e) {
        console.error("Town code count failed:", e);
        return false;
    }
}
