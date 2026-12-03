"use client";

import { useEffect, useState } from "react";

// Contenu public côté navigateur : un seul appel à /api/public/site par
// chargement de page, partagé par tous les composants qui en ont besoin (barre
// du programme, programme de la semaine, calendrier, verset, carte, pied de
// page). Aucun de ces composants ne parle plus directement à Firestore.
//
// Pourquoi : voir app/lib/publicContent.js. En bref, la lecture se fait sur le
// serveur et reste en cache, donc 1 000 visiteurs coûtent autant de lectures
// Firestore qu'un seul.

const promesses = new Map();

function charger(url) {
    if (!promesses.has(url)) {
        const p = fetch(url)
            .then((res) => {
                if (!res.ok) throw new Error(`${url} : ${res.status}`);
                return res.json();
            })
            .catch((e) => {
                // Un échec n'est pas gardé : la prochaine demande réessaie.
                promesses.delete(url);
                throw e;
            });
        promesses.set(url, p);
    }
    return promesses.get(url);
}

export function chargerSite() {
    return charger("/api/public/site");
}

export function chargerEglises() {
    return charger("/api/public/churches");
}

// Documents d'une collection renvoyés par l'API, sous la forme { id, data }.
// Un tableau vide plutôt que null : les composants n'ont pas à tester.
export function docsOuVide(liste) {
    return Array.isArray(liste) ? liste : [];
}

// { donnees, erreur, chargement } pour le contenu de la page d'accueil.
export function useContenuSite() {
    const [etat, setEtat] = useState({ donnees: null, erreur: null, chargement: true });

    useEffect(() => {
        let vivant = true;
        chargerSite()
            .then((donnees) => { if (vivant) setEtat({ donnees, erreur: null, chargement: false }); })
            .catch((erreur) => { if (vivant) setEtat({ donnees: null, erreur, chargement: false }); });
        return () => { vivant = false; };
    }, []);

    return etat;
}
