"use client";

import { useEffect } from "react";
import { doc, increment, writeBatch } from "firebase/firestore";
import { db } from "../lib/Firebase";
import { isOptedOut, SIGNAL_VISITE_COMPTEE } from "../lib/tracking";
import { deviceTypeSafe, estProbablementUnRobot, getBrowserLanguageSafe, getGeoSafe, safeStorageGet, safeStorageSet } from "../lib/Tracker";
import { brusselsDayKey, brusselsWeekKey } from "../lib/periodes";
import { sanitizeKey, makeCityKey, normalizeLang, normalizeDevice } from "../lib/statsKeys";

// Incrémente les compteurs du jour. Rien d'autre n'est écrit : pas
// d'identifiant, pas d'heure, pas de coordonnées, seulement des nombres.
//
// Les noms de pays et de villes viennent de notre propre serveur, jamais du
// navigateur : ils sont donc déjà bornés et normalisés.
async function compterVisite() {
    const jour = brusselsDayKey();

    // Un seul comptage par navigateur et par jour. Ce drapeau n'identifie
    // personne : il dit « déjà compté », pas « qui ».
    const dejaCompte = `bethel_visit_${jour}`;
    if (safeStorageGet(dejaCompte) === "1") return;

    const geo = await getGeoSafe();

    // Une seule écriture groupée pour les six documents : le détail du jour
    // (stats_daily, lu par l'admin) et les cinq compteurs publics (stats_public,
    // lus par le pied de page : depuis toujours, l'année, le mois, la semaine
    // et le jour).
    //
    // Avant, stats_daily était écrit d'abord, puis les compteurs publics dans
    // un second temps. Un visiteur qui fermait la page entre les deux, ou un
    // robot qui s'arrêtait dès le chargement, était compté par l'admin mais pas
    // par le pied de page. C'est ce qui faisait diverger les deux affichages
    // (36 visites le 29 novembre dans l'admin, 29 dans le pied de page). Groupées,
    // les écritures passent toutes ensemble ou pas du tout : les deux sources
    // ne peuvent plus se contredire.
    //
    // set en fusion plutôt que update : le premier visiteur de la journée, du
    // mois ou de l'année crée le document, les suivants l'incrémentent, sans
    // cas particulier.
    const lot = writeBatch(db);
    lot.set(
        doc(db, "stats_daily", jour),
        {
            day: jour,
            visits: increment(1),
            countries: { [sanitizeKey(geo.country)]: increment(1) },
            cities: { [makeCityKey(geo.country, geo.city)]: increment(1) },
            devices: { [normalizeDevice(deviceTypeSafe())]: increment(1) },
            languages: { [normalizeLang(getBrowserLanguageSafe())]: increment(1) },
        },
        { merge: true }
    );
    ["total", jour.slice(0, 4), jour.slice(0, 7), brusselsWeekKey(jour), jour].forEach((id) => {
        lot.set(doc(db, "stats_public", id), { visits: increment(1) }, { merge: true });
    });
    await lot.commit();

    safeStorageSet(dejaCompte, "1");

    // Le pied de page affiche des compteurs lus avant cette visite : ce signal
    // lui dit d'y ajouter la visite en cours, sans relire Firestore.
    window.dispatchEvent(new CustomEvent(SIGNAL_VISITE_COMPTEE));
}

export default function VisitTracker() {
    useEffect(() => {
        let annule = false;

        (async () => {
            // Le visiteur peut refuser la mesure depuis la page de
            // confidentialité : son choix est vérifié à chaque visite.
            if (annule || isOptedOut() || estProbablementUnRobot()) return;
            try {
                await compterVisite();
            } catch (e) {
                // Un compteur qui échoue ne doit jamais gêner la lecture du site.
                console.error("Comptage de visite impossible :", e);
            }
        })();

        return () => {
            annule = true;
        };
    }, []);

    return null;
}
