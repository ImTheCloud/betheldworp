// Fichier de calendrier (.ics, RFC 5545) d'un événement de la newsletter.

import { addDaysUTC, isoDateOf } from "../weekProgram";
import { SITE } from "./weekData";

const CHURCH = "Biserica Bethel Dworp, Alsembergsesteenweg 572B, 1653 Beersel";

/** L'instant UTC d'une date et d'une heure écrites à l'heure de Bruxelles. */
export function brusselsToUTC(iso, time) {
    const [h, m] = time.split(":").map(Number);
    const wall = new Date(`${iso}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);
    const shown = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Brussels", hour: "2-digit", hourCycle: "h23" }).format(wall);
    const offset = (Number(shown) - wall.getUTCHours() + 24) % 24;
    return new Date(wall.getTime() - offset * 3600000);
}

const stamp = (date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");
const day = (date) => isoDateOf(date).replace(/-/g, "");
const escapeText = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// Une ligne ne dépasse pas 75 octets ; la suite commence par une espace.
function fold(line) {
    const out = [];
    let current = "", size = 0;
    for (const char of line) {
        const bytes = Buffer.byteLength(char);
        if (size + bytes > 74) {
            out.push(current);
            current = " ";
            size = 1;
        }
        current += char;
        size += bytes;
    }
    return [...out, current].join("\r\n");
}

export function eventCalendar(weekKey, group, now = new Date()) {
    const entries = group.occurrences.flatMap((o) => {
        const iso = isoDateOf(o.date);
        const ranges = o.times.map((t) => t.match(/^(\d{1,2}:\d{2})(?:-(\d{1,2}:\d{2}))?$/)).filter(Boolean);
        // Sans heure lisible : toute la journée.
        if (!ranges.length) return [[`DTSTART;VALUE=DATE:${day(o.date)}`, `DTEND;VALUE=DATE:${day(addDaysUTC(o.date, 1))}`]];
        return ranges.map(([, from, to]) => {
            const start = brusselsToUTC(iso, from);
            let end = to ? brusselsToUTC(iso, to) : new Date(start.getTime() + 90 * 60000);
            // Une fin avant le début est après minuit.
            if (end <= start) end = addDaysUTC(end, 1);
            return [`DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`];
        });
    });
    const location = group.place ? [group.place, group.address].filter(Boolean).join(", ") : CHURCH;
    return [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Bethel Dworp//Newsletter//RO",
        "METHOD:PUBLISH",
        ...entries.flatMap((times) => [
            "BEGIN:VEVENT",
            // Stable : un deuxième appui met à jour au lieu de doubler.
            `UID:${weekKey}-${group.key.replace(/[^a-z0-9]+/g, "-")}-${times[0].replace(/\D/g, "")}@betheldworp.be`,
            `DTSTAMP:${stamp(now)}`,
            ...times,
            `SUMMARY:${escapeText(group.title)}`,
            `LOCATION:${escapeText(location)}`,
            `DESCRIPTION:${escapeText(`${SITE}/ro#evenimente`)}`,
            "END:VEVENT",
        ]),
        "END:VCALENDAR",
        "",
    ].map(fold).join("\r\n");
}
