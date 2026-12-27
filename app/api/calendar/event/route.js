import { loadWeek } from "../../../lib/newsletter/weekData";
import { eventCalendar } from "../../../lib/newsletter/calendarFile";
import { mondayOfWeekKey } from "../../../lib/weekProgram";

// Lien « Adaugă în calendar » de la newsletter : un événement annoncé dans une
// semaine, avec toutes ses dates, au format que tous les téléphones ouvrent.
// Public, comme les événements eux-mêmes ; les heures sont relues à chaque
// appui, un changement de dernière minute est donc pris en compte.
export async function GET(request) {
    const params = new URL(request.url).searchParams;
    const weekKey = String(params.get("week") || "").toUpperCase();
    const key = String(params.get("event") || "");
    const home = new URL("/ro#evenimente", request.url);
    if (!mondayOfWeekKey(weekKey) || !key) return Response.redirect(home, 302);

    try {
        const week = await loadWeek(weekKey);
        const group = week.eventGroups.find((g) => g.key === key);
        // Événement renommé ou retiré depuis l'envoi : la page des événements.
        if (!group) return Response.redirect(home, 302);
        return new Response(eventCalendar(weekKey, group), {
            headers: {
                "content-type": "text/calendar; charset=utf-8",
                "content-disposition": 'inline; filename="bethel-dworp.ics"',
                "cache-control": "public, s-maxage=300",
            },
        });
    } catch (err) {
        console.error("calendar event failed:", err);
        return Response.redirect(home, 302);
    }
}
