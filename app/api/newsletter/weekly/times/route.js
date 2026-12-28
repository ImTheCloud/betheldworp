import { NextResponse } from "next/server";
import { getAdminContext } from "../../../../lib/adminAuth";
import { loadSendTimes } from "../../../../lib/newsletter/sendTimes";

export const maxDuration = 60;

// Ouvertures de chaque newsletter envoyée, avec son jour et son heure.
export async function POST(request) {
    const admin = await getAdminContext(request);
    if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    try {
        return NextResponse.json({ ok: true, ...(await loadSendTimes(admin.token)) });
    } catch (err) {
        console.error("send times failed:", err);
        return NextResponse.json({ error: "server_error" }, { status: 500 });
    }
}
