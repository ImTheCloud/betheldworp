// E-mail de correction : ce qui a changé depuis la newsletter déjà envoyée.
// SERVEUR UNIQUEMENT.
//
// La version envoyée est relue dans Brevo (le HTML de la campagne) et comparée
// jour par jour, sur le texte seul, avec la nouvelle. Rien à garder en plus dans
// Firestore. Si elle est illisible, la correction part sans la liste des
// changements : l'admin est prévenu et peut les écrire lui-même.

import { getCampaignHtml } from "../brevo";
import { programHtml } from "./render";
import { dayMonth } from "./weekData";

/**
 * L'envoi que tout le monde a reçu : la dernière correction, sinon le premier.
 * Un envoi « abonnés nouveaux » n'a touché que quelques personnes.
 */
export function referenceSend(history) {
    const list = Array.isArray(history) ? history : [];
    return [...list].reverse().find((h) => h?.kind === "correction") || list[0] || null;
}

function plainText(html) {
    return String(html || "")
        .replace(/<[^>]*>/g, " ")
        .replace(/&zwnj;|&#8204;|\u200c/g, "")
        .replace(/&nbsp;|&#160;|\u00a0/g, " ")
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
        .trim();
}

/** Le texte du cadre d'un jour dans un e-mail envoyé, ou null s'il n'y est pas. */
function sentDayText(html, day) {
    const at = html.indexOf(`${day.name}</b>, ${dayMonth(day.date)}`);
    if (at < 0) return null;
    const body = html.slice(at).match(/class="day-body[^>]*>([\s\S]*?)<\/td>/);
    return body ? plainText(body[1]) : null;
}

/** Les jours dont le programme n'est plus celui de l'e-mail envoyé. */
export function changedDays(week, sentHtml) {
    if (!sentHtml) return null;
    const changed = [];
    for (const day of week.days) {
        const before = sentDayText(sentHtml, day);
        if (before === null) return null;
        const now = day.rows.map((row) => plainText(programHtml(row, true)));
        if (before === (now.join(" ") || "Niciun program")) continue;
        // Seulement les programmes touchés ; tout le jour si l'un d'eux a disparu
        // ou est redevenu normal.
        const rows = day.rows.filter((_, i) => !before.includes(now[i]));
        changed.push({ ...day, rows: rows.length ? rows : day.rows });
    }
    return changed;
}

/** null : comparaison impossible. [] : même programme que dans l'e-mail envoyé. */
export async function findChanges(week, history) {
    const campaignId = referenceSend(history)?.campaignId;
    if (!campaignId) return null;
    const html = await getCampaignHtml(campaignId).catch(() => null);
    return changedDays(week, html);
}
