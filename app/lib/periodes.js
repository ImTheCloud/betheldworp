// Découpage du temps pour les compteurs de visites, à l'heure de Bruxelles.
//
// Fichier sans aucune dépendance : il est partagé par le compteur (navigateur),
// le pied de page, la route /api/public/site (serveur) et la page Statistiques
// de l'admin. Tous calculent donc exactement les mêmes jours, semaines et mois.
// Quand chacun avait sa propre version, l'admin et le pied de page pouvaient
// ne pas tomber d'accord sur « aujourd'hui » ou « les 7 derniers jours ».

export function pad2(n) {
    return String(n).padStart(2, "0");
}

// Le jour au format AAAA-MM-JJ, à l'heure de Bruxelles. Ce format se trie tout
// seul, ce que l'ancien JJ-MM-AAAA ne permettait pas.
export function brusselsDayKey(date = new Date()) {
    try {
        const parts = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Europe/Brussels",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        }).formatToParts(date);
        const get = (t) => parts.find((p) => p.type === t)?.value;
        return `${get("year")}-${get("month")}-${get("day")}`;
    } catch {
        const d = new Date(date);
        return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    }
}

// Décale un jour AAAA-MM-JJ d'un nombre de jours civils. Le calcul se fait sur
// la date seule, en UTC, jamais en retirant 24 heures à un instant : les
// changements d'heure et le fuseau du navigateur ne peuvent donc pas le fausser.
export function decalerJour(jour, nombre) {
    const [an, mois, quantieme] = String(jour).split("-").map(Number);
    return new Date(Date.UTC(an, mois - 1, quantieme + nombre)).toISOString().slice(0, 10);
}

// La semaine ISO au format AAAA-Wnn, deduite du jour deja calcule a l'heure de
// Bruxelles. Meme decoupage que le programme hebdomadaire : la semaine commence
// le lundi, et c'est le jeudi qui decide de l'annee, ce qui evite qu'une semaine
// a cheval sur deux annees soit comptee deux fois.
export function brusselsWeekKey(jour = brusselsDayKey()) {
    const [annee, mois, quantieme] = String(jour).split("-").map(Number);
    const date = new Date(Date.UTC(annee, mois - 1, quantieme));
    const jourSemaine = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - jourSemaine);
    const anneeISO = date.getUTCFullYear();
    const debut = new Date(Date.UTC(anneeISO, 0, 1));
    const numero = Math.ceil(((date - debut) / 86400000 + 1) / 7);
    return `${anneeISO}-W${String(numero).padStart(2, "0")}`;
}

// Les neuf paliers affiches par le site et par l'admin, deduits du jour
// courant. Tout est calcule sur la date civile, jamais par soustraction de 24
// heures ou de sept jours en millisecondes : les changements d'heure
// fausseraient le resultat deux fois par an.
//
// Chaque valeur est l'identifiant d'un document de stats_public. L'admin
// recalcule les memes periodes depuis stats_daily avec jourDansPalier.
export function paliersDuJour(jour = brusselsDayKey()) {
    const [an, mois] = String(jour).split("-").map(Number);
    const debutMoisPasse = new Date(Date.UTC(an, mois - 2, 1)).toISOString().slice(0, 10);

    return {
        total: "total",
        anPasse: String(an - 1),
        anCourant: String(an),
        moisPasse: debutMoisPasse.slice(0, 7),
        moisCourant: jour.slice(0, 7),
        semainePassee: brusselsWeekKey(decalerJour(jour, -7)),
        semaineCourante: brusselsWeekKey(jour),
        hier: decalerJour(jour, -1),
        aujourdhui: jour,
    };
}

// Les quatre compteurs du pied de page, dans l'ordre d'affichage.
export const PALIERS_PIED_DE_PAGE = ["anCourant", "moisPasse", "moisCourant", "aujourdhui"];

// Dit si un jour AAAA-MM-JJ appartient à la période identifiée par idPalier
// (« 2026 », « 2026-11 », « 2026-W48 », « 2026-11-30 » ou « total »).
// C'est la règle exacte qu'applique le compteur quand il choisit les documents
// de stats_public à incrémenter.
export function jourDansPalier(jour, idPalier) {
    const id = String(idPalier);
    if (id === "total") return true;
    if (/^\d{4}-W\d{2}$/.test(id)) return brusselsWeekKey(jour) === id;
    return String(jour).startsWith(id);
}

// Les n derniers jours civils jusqu'à finJour inclus, du plus ancien au plus récent.
export function derniersJours(n, finJour = brusselsDayKey()) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) out.push(decalerJour(finJour, -i));
    return out;
}
