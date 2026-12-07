// Construit la newsletter d'une semaine à partir du corps d'une requête admin.
// Partagé par les routes aperçu, test et envoi : l'e-mail envoyé est
// exactement celui que l'admin a vu dans l'aperçu.

import { loadWeek } from "./weekData";
import { renderNewsletter, verseKeyOf } from "./render";
import { listDocuments } from "../firestoreRest";
import { getBrusselsWeekRange, mondayOfWeekKey, weekKeyOf, addDaysUTC } from "../weekProgram";

const MAX_MESSAGE = 4000;

/**
 * Semaine proposée par défaut : la semaine prochaine du jeudi au dimanche
 * (on prépare l'envoi du week-end), la semaine en cours du lundi au mercredi
 * (l'envoi du dimanche a pu être oublié).
 */
export function defaultWeekKey(now = new Date()) {
    const { start } = getBrusselsWeekRange(now);
    const dow = (now.getUTCDay() + 6) % 7; // lundi = 0
    return weekKeyOf(dow >= 3 ? addDaysUTC(start, 7) : start);
}

export function parseOptions(payload) {
    const weekKey = String(payload?.week || "").trim().toUpperCase() || defaultWeekKey();
    if (!mondayOfWeekKey(weekKey)) return { error: "invalid_week" };
    return {
        weekKey,
        options: {
            message: String(payload?.message || "").slice(0, MAX_MESSAGE),
            headlineKey: String(payload?.headlineKey || "").slice(0, 200),
            subject: String(payload?.subject || "").replace(/[\r\n]+/g, " ").slice(0, 200),
            preheader: String(payload?.preheader || "").replace(/[\r\n]+/g, " ").slice(0, 300),
            verse: ["show", "hide"].includes(payload?.verse) ? payload.verse : "auto",
        },
    };
}

/**
 * @param token jeton de l'admin, pour lire les envois passés (newsletter_issues)
 */
export async function buildNewsletter(payload, { token } = {}) {
    const parsed = parseOptions(payload);
    if (parsed.error) return parsed;
    const week = await loadWeek(parsed.weekKey);
    const { verse } = parsed.options;
    const showVerse = verse === "show" || (verse === "auto" && !(await verseAlreadySent(parsed.weekKey, verseKeyOf(week.verse), token)));
    const rendered = renderNewsletter(week, { ...parsed.options, showVerse });
    return { weekKey: parsed.weekKey, week, rendered };
}

/**
 * Le verset du mois a t il déjà été montré dans la newsletter d'une semaine
 * précédente ? Quand l'admin change le verset, il apparaît dans la newsletter
 * suivante, une seule fois (demande du 7 déc 2026). Les envois de la semaine
 * même ne comptent pas : un deuxième envoi aux nouveaux abonnés garde le verset.
 * Sans jeton ou si la lecture échoue, le verset est montré.
 */
async function verseAlreadySent(weekKey, key, token) {
    if (!key || !token) return !key;
    try {
        const issues = await listDocuments("newsletter_issues", token);
        return issues.some((issue) => String(issue.weekKey || issue.id || "") < weekKey &&
            (Array.isArray(issue.history) ? issue.history : []).some((h) => h?.verseKey === key));
    } catch (err) {
        console.error("newsletter_issues list failed:", err);
        return false;
    }
}

// Une image de plusieurs mégaoctets se charge mal sur un téléphone en 4G et
// alourdit le message au point que certains clients la masquent.
const HEAVY_IMAGE = 600 * 1024;

export async function collectWarnings(week, rendered) {
    const warnings = [];
    await Promise.all(rendered.images.map(async (src) => {
        try {
            const res = await fetch(src, { method: "HEAD", cache: "no-store" });
            if (!res.ok) {
                warnings.push(`Imaginea nu se încarcă (${res.status}): ${decodeURI(src)}`);
                return;
            }
            const size = Number(res.headers.get("content-length") || 0);
            if (size > HEAVY_IMAGE) {
                warnings.push(`Imagine grea (${(size / 1024 / 1024).toFixed(1)} MB), se va încărca greu pe telefon: ${decodeURI(src.split("/").pop())}`);
            }
        } catch {
            warnings.push(`Imaginea nu a putut fi verificată: ${decodeURI(src)}`);
        }
    }));
    week.eventGroups.forEach((g) => {
        if (!g.description) warnings.push(`Evenimentul „${g.title}” nu are text în română.`);
    });

    // Règle de l'église : la Cina Domnului est un jour de jeûne, le programme
    // du soir est toujours annulé. Un oubli dans Program Overrides afficherait
    // le culte du soir comme d'habitude, sur le site et dans l'e-mail.
    week.eventGroups
        .filter((g) => /cina domnului/i.test(g.title))
        .forEach((g) => g.occurrences.forEach((o) => {
            if (o.dayIndex !== 6) return;
            const evening = week.days[6].rows.find((r) => r.key === "sun_pm");
            if (evening && evening.status !== "cancelled" && evening.status !== "movedFrom") {
                warnings.push("Cina Domnului: programul de seară de duminică nu este anulat. Anulează-l în Program Overrides (Sunday PM, Cancelled).");
            }
        }));
    const sundayEnd = addDaysUTC(week.sunday, 1);
    if (sundayEnd < new Date()) warnings.push("Această săptămână s-a încheiat deja.");
    return warnings;
}
