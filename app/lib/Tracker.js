import { doc, setDoc, increment } from "firebase/firestore";
import { db } from "./Firebase";
import { isOptedOut } from "./tracking";
import { sanitizeKey, makeCityKey, normalizeLang, normalizeDevice } from "./statsKeys";
import { brusselsDayKey } from "./periodes";

// Outils du compteur de visites.
//
// Il n'y a plus d'identifiant de visiteur : le site ne compte que des totaux
// journaliers. Ce fichier ne fabrique donc plus rien qui permette de
// reconnaître quelqu'un d'une visite à l'autre.

// Les calculs de dates vivent dans periodes.js, sans dépendance, pour que le
// serveur et l'admin puissent s'en servir sans charger Firebase. Ils restent
// exportés d'ici pour les appels existants.
export { pad2, brusselsDayKey, brusselsWeekKey, paliersDuJour } from "./periodes";

// Les robots qui exécutent le JavaScript (Google, Bing, outils d'audit) ne
// sont pas des visiteurs : ils gonflaient les compteurs, souvent depuis des
// centres de données américains (San Jose, Boydton, Council Bluffs), et chacun
// de leurs passages coûtait des écritures. Ils ne gardent rien entre deux
// pages, donc le drapeau « déjà compté » ne les arrêtait pas.
//
// Le test reste prudent : un vrai navigateur ne se déclare jamais ainsi.
const MOTIFS_ROBOTS = /bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|pagespeed|chrome-lighthouse|gtmetrix|pingdom|uptime|monitor|preview|prerender|python|curl|wget|axios|node-fetch|go-http|java\//i;

export function estProbablementUnRobot() {
    try {
        if (navigator.webdriver) return true;
        return MOTIFS_ROBOTS.test(String(navigator.userAgent || ""));
    } catch {
        return false;
    }
}

export function deviceTypeSafe() {
    try {
        return (window.innerWidth || 0) <= 768 ? "mobile" : "desktop";
    } catch {
        return "unknown";
    }
}

function normalizeTrackerLang(code) {
    const base = String(code || "ro").trim().toLowerCase().split("-")[0];
    return base.slice(0, 16) || "ro";
}

export function getBrowserLanguageSafe() {
    try {
        const premier =
            (Array.isArray(navigator.languages) && navigator.languages[0]) ||
            navigator.language ||
            "ro";
        return normalizeTrackerLang(premier);
    } catch {
        return "ro";
    }
}

export function safeStorageGet(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

export function safeStorageSet(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch { }
}

// Pays et ville, résolus sur notre serveur à partir des en-têtes que Vercel
// ajoute depuis son réseau de périphérie. L'adresse IP ne quitte pas
// l'infrastructure et n'est stockée nulle part.
//
// Le résultat est mémorisé pour la session : la géolocalisation d'un visiteur
// ne change pas entre deux pages, autant ne pas redemander.
export async function getGeoSafe(delaiMs = 900) {
    const cache = safeStorageGet("bethel_geo_last_ok");
    let dernier = null;
    try { if (cache) dernier = JSON.parse(cache); } catch { }

    const attente = new Promise((r) => setTimeout(() => r(null), delaiMs));
    const requete = (async () => {
        try {
            const res = await fetch("/api/geoip", { cache: "no-store" });
            if (!res.ok) return null;
            const d = await res.json();
            return {
                country: String(d?.country || "").slice(0, 60) || "Unknown",
                city: String(d?.city || "").slice(0, 60) || "Unknown",
            };
        } catch {
            return null;
        }
    })();

    const geo = await Promise.race([requete, attente]);
    if (geo) {
        safeStorageSet("bethel_geo_last_ok", JSON.stringify(geo));
        return geo;
    }
    return dernier || { country: "Unknown", city: "Unknown" };
}

// Visite de la carte des églises : deux compteurs de plus dans le document du
// jour. geoStatus dit combien de visiteurs ont autorisé la géolocalisation :
// c'est un nombre, jamais une position.
export async function trackWorldMapVisit(geoStatus = "initial") {
    // Verrou placé ici plutôt qu'aux appels de la carte : aucun appel, présent
    // ou futur, ne peut contourner l'opposition du visiteur.
    if (isOptedOut() || estProbablementUnRobot()) return;

    try {
        const jour = brusselsDayKey();
        const dejaCompte = `bethel_map_visit_${jour}`;
        const dejaVu = safeStorageGet(dejaCompte);

        // Un visiteur est compté une fois par jour sur la carte. Mais s'il
        // autorise la géolocalisation après coup, ce changement mérite d'être
        // compté : on met alors à jour le statut sans recompter la visite.
        if (dejaVu === geoStatus) return;

        const geo = await getGeoSafe();
        await setDoc(
            doc(db, "stats_daily", jour),
            {
                day: jour,
                mapVisits: increment(dejaVu ? 0 : 1),
                mapCountries: { [sanitizeKey(geo.country)]: increment(dejaVu ? 0 : 1) },
                mapCities: { [makeCityKey(geo.country, geo.city)]: increment(dejaVu ? 0 : 1) },
                mapDevices: { [normalizeDevice(deviceTypeSafe())]: increment(dejaVu ? 0 : 1) },
                mapLanguages: { [normalizeLang(getBrowserLanguageSafe())]: increment(dejaVu ? 0 : 1) },
                mapGeo: { [sanitizeKey(geoStatus)]: increment(1) },
            },
            { merge: true }
        );

        safeStorageSet(dejaCompte, geoStatus);
    } catch (e) {
        console.error("Comptage de la carte impossible :", e);
    }
}
