"use client";

import { useEffect, useState } from "react";

// Quand Google refuse d'afficher la carte.
//
// Le plafond posé dans Google Cloud (300 chargements de carte par jour, pour
// ne jamais sortir de la partie gratuite) fait refuser la carte au visiteur
// suivant. Google affiche alors une zone grise avec un message d'erreur en
// anglais. On la recouvre par un message clair, dans la langue du site : la
// liste des églises, qui vient de notre serveur, reste utilisable, et chaque
// église garde son lien vers Google Maps.
//
// Trois signaux, parce que Google ne les émet pas tous dans chaque cas :
//   gm_authFailure : appelé par Google pour un refus de clé ou de quota ;
//   onError de APIProvider : le script de Google n'a pas pu se charger ;
//   .gm-err-container : le bloc d'erreur que Google dessine dans la carte.

const TEXTES = {
    ro: {
        titre: "Harta nu este disponibilă momentan",
        texte: "Lista bisericilor rămâne disponibilă, iar fiecare biserică se poate deschide în Google Maps. Harta revine mâine dimineață.",
    },
    fr: {
        titre: "La carte est momentanément indisponible",
        texte: "La liste des églises reste disponible, et chaque église peut s'ouvrir dans Google Maps. La carte revient demain matin.",
    },
    nl: {
        titre: "De kaart is tijdelijk niet beschikbaar",
        texte: "De lijst met kerken blijft beschikbaar en elke kerk kan in Google Maps worden geopend. De kaart is morgenochtend terug.",
    },
    en: {
        titre: "The map is temporarily unavailable",
        texte: "The list of churches is still available, and each church can be opened in Google Maps. The map will be back tomorrow morning.",
    },
};

// pret : la carte est affichée (la page montre d'abord un écran de
// chargement, sans conteneur de carte à surveiller).
export function useCarteEnPanne(conteneurRef, pret) {
    const [enPanne, setEnPanne] = useState(false);

    useEffect(() => {
        const signaler = () => setEnPanne(true);

        const precedent = window.gm_authFailure;
        window.gm_authFailure = () => {
            signaler();
            if (typeof precedent === "function") precedent();
        };

        const conteneur = conteneurRef.current;
        let observateur = null;
        if (conteneur) {
            const verifier = () => {
                if (conteneur.querySelector(".gm-err-container, .gm-err-content")) signaler();
            };
            verifier();
            observateur = new MutationObserver(verifier);
            observateur.observe(conteneur, { childList: true, subtree: true });
        }

        return () => {
            window.gm_authFailure = precedent;
            if (observateur) observateur.disconnect();
        };
    }, [conteneurRef, pret]);

    return [enPanne, () => setEnPanne(true)];
}

export default function CarteIndisponible({ lang }) {
    const t = TEXTES[lang] || TEXTES.ro;
    return (
        <div className="carteIndisponible" role="status">
            <div className="carteIndisponibleCarte">
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
                    <line x1="8" y1="2" x2="8" y2="18" />
                    <line x1="16" y1="6" x2="16" y2="22" />
                </svg>
                <h2>{t.titre}</h2>
                <p>{t.texte}</p>
            </div>
        </div>
    );
}
