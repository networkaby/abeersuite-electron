import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, validateRequest } from "@/shared/lib/api";
import { readTicket, TICKET_COOKIE } from "@/shared/lib/auth/otpChallenge";
import { makeTownPass } from "@/shared/lib/auth/townPass";
import { TOWN_STATE } from "@/shared/lib/constants/townLogin";

const bodySchema = z.object({ state: z.string().regex(TOWN_STATE) });

/**
 * A verified mobile → the pass for the game in the 3D town. The number comes only out of the ticket cookie that
 * `/api/portal/otp/verify` gave, and the ticket is used up. No database.
 */
export async function POST(req: NextRequest) {
    try {
        const { data, error } = await validateRequest(req, bodySchema);
        if (error) return error;
        const who = readTicket(req.cookies.get(TICKET_COOKIE)?.value);
        if (who?.channel !== "mobile") return NextResponse.json({ error: "Please get a new code on your mobile." }, { status: 401 });
        const pass = makeTownPass(who.identity, data.state);
        if (!pass) return NextResponse.json({ error: "Login for the town is not set up yet." }, { status: 503 });
        const res = NextResponse.json({ pass }, { headers: { "Cache-Control": "no-store" } });
        res.cookies.delete(TICKET_COOKIE);
        return res;
    } catch (e) {
        return handleApiError(e, "Could not log you in. Please try again.");
    }
}
