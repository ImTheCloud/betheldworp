import { NextResponse } from "next/server";
import { getAdminContext } from "../../../lib/adminAuth";
import { blockedActiveEmails } from "../../../lib/newsletter/sending";

// Les abonnés actifs sur le site à qui Brevo n'envoie plus rien. Sans eux, la
// page Newsletter annonçait un abonné de plus que la page Weekly email.
// Ne modifie rien.
export async function POST(request) {
    const admin = await getAdminContext(request);
    if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

    try {
        return NextResponse.json({ ok: true, blocked: await blockedActiveEmails(admin.token) });
    } catch (err) {
        console.error("newsletter blocked read failed:", err);
        return NextResponse.json({ error: "brevo_failed" }, { status: 502 });
    }
}
