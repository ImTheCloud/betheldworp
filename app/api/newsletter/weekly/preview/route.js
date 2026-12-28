import { NextResponse } from "next/server";
import { getAdminContext } from "../../../../lib/adminAuth";
import { buildNewsletter, collectWarnings } from "../../../../lib/newsletter/build";

// Aperçu de la newsletter d'une semaine, généré à partir des données du site.
// Brevo n'est lu que pour une correction (la version déjà envoyée).
export async function POST(request) {
    const admin = await getAdminContext(request);
    if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const payload = await request.json().catch(() => ({}));
    try {
        const built = await buildNewsletter(payload, { token: admin.token });
        if (built.error) return NextResponse.json({ error: built.error }, { status: 400 });
        const { weekKey, week, rendered, previewHash, correction } = built;
        return NextResponse.json({
            ok: true,
            weekKey,
            range: week.range,
            year: week.year,
            html: rendered.html,
            subject: rendered.subject,
            preheader: rendered.preheader,
            headlineKey: rendered.headlineKey,
            headlineOptions: rendered.headlineOptions,
            verseShown: !!rendered.verseKey,
            image: rendered.heroImage,
            contentHash: rendered.contentHash,
            previewHash,
            changes: week.changes.length,
            // Jours changés trouvés ; null si la comparaison n'a pas pu se faire.
            correctionDays: correction ? correction.days?.length ?? null : undefined,
            warnings: await collectWarnings(week, rendered),
        });
    } catch (err) {
        console.error("weekly preview failed:", err);
        return NextResponse.json({ error: "server_error" }, { status: 500 });
    }
}
