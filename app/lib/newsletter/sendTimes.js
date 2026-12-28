// À quel moment la newsletter est la plus ouverte. SERVEUR UNIQUEMENT.
//
// Source : les campagnes envoyées, telles que Brevo les garde, y compris celles
// faites à la main avant l'écran « Newsletter săptămânal ».
//
// Brevo limite le nombre d'appels par heure. La liste coûte un appel ; seules les
// campagnes de plus de 6 mois, sans chiffres dans la liste, sont lues une par
// une, puis gardées dans newsletter_issues/stats-archive : elles ne bougent plus.

import { getCampaign, listSentCampaigns } from "../brevo";
import { getDocument, patchDocument } from "../firestoreRest";

const ARCHIVE = "newsletter_issues/stats-archive";
const DAY = 86400000;
const LIST_STATS_DAYS = 170;
const MAX_DETAILS = 20;

// Une correction, un ajout aux nouveaux abonnés (« #2 ») ou un test ne disent
// rien du bon moment : autre public, autre raison d'ouvrir.
function isWeeklySend(name) {
    const text = String(name || "");
    if (/^(test|corectare)\b/i.test(text)) return false;
    const number = text.match(/#(\d+)\s*$/);
    return !number || Number(number[1]) === 1;
}

function numbers(campaign) {
    const lists = campaign?.statistics?.campaignStats || [];
    const sum = (key) => lists.reduce((n, s) => n + (Number(s?.[key]) || 0), 0);
    const all = campaign?.statistics?.globalStats || {};
    const read = sum("delivered") > 0 ? sum : (key) => Number(all[key]) || 0;
    return { delivered: read("delivered"), opened: read("uniqueViews"), clicked: read("uniqueClicks") };
}

/** @returns {Promise<{ sends: object[], missing: number }>} du plus récent au plus ancien */
export async function loadSendTimes(token, now = Date.now()) {
    const [campaigns, archive] = await Promise.all([
        listSentCampaigns(),
        getDocument(ARCHIVE, token).catch(() => null),
    ]);
    const kept = { ...(archive?.items || {}) };
    let details = 0;
    let missing = 0;
    const sends = [];

    for (const c of campaigns) {
        const at = new Date(c.sentDate || c.scheduledAt || "");
        if (Number.isNaN(at.getTime()) || !isWeeklySend(c.name)) continue;
        let stats = numbers(c);
        if (now - at.getTime() > LIST_STATS_DAYS * DAY) {
            if (!kept[c.id]) {
                const full = details < MAX_DETAILS ? await getCampaign(c.id).catch(() => null) : null;
                details++;
                // Des chiffres vides ne sont pas gardés : ils cacheraient les vrais.
                if (!full || !numbers(full).delivered) {
                    missing++;
                    continue;
                }
                kept[c.id] = numbers(full);
            }
            stats = kept[c.id];
        }
        // Moins de 5 personnes : un essai, pas une newsletter.
        if (stats.delivered < 5) continue;
        sends.push({
            id: c.id,
            at: at.toISOString(),
            subject: String(c.subject || ""),
            ...stats,
            // Les ouvertures arrivent surtout pendant les deux premiers jours.
            pending: now - at.getTime() < 2 * DAY,
        });
    }

    if (details) {
        await patchDocument(ARCHIVE, { items: kept }, token)
            .catch((err) => console.error("stats archive write failed:", err));
    }
    return { sends: sends.sort((a, b) => b.at.localeCompare(a.at)), missing };
}
