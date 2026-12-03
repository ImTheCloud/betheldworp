import { NextResponse } from "next/server";
import { CACHE_PUBLIC, lireCompteurs, lireEglisesPubliees, lireEvenements, lireProgramme, lireVerset } from "../../../lib/publicContent";
import { brusselsDayKey, paliersDuJour, PALIERS_PIED_DE_PAGE } from "../../../lib/periodes";

// Tout ce que la page d'accueil affiche depuis Firestore, en un seul appel :
// événements, modifications du programme, verset du mois, nombre d'églises de
// la carte et compteurs du pied de page.
//
// Le navigateur ne lit plus Firestore lui même : voir app/lib/publicContent.js
// pour la raison et pour le coût maximal par jour.

// Une partie qui échoue ne prive pas la page des autres : chaque bloc renvoie
// null à la place, et le composant concerné affiche son message habituel.
async function ouNull(promesse) {
    try {
        return await promesse;
    } catch (e) {
        console.error("Contenu public indisponible :", e);
        return null;
    }
}

export async function GET() {
    const paliers = paliersDuJour(brusselsDayKey());
    const ids = Object.fromEntries(PALIERS_PIED_DE_PAGE.map((cle) => [cle, paliers[cle]]));

    const [events, programOverrides, monthlyVerse, eglises, compteurs] = await Promise.all([
        ouNull(lireEvenements()),
        ouNull(lireProgramme()),
        ouNull(lireVerset()),
        ouNull(lireEglisesPubliees()),
        ouNull(lireCompteurs(ids)),
    ]);

    // La section de la page d'accueil n'affiche que deux nombres : inutile
    // d'envoyer les 120 fiches complètes à chaque visiteur.
    const churchStats = eglises
        ? { churches: eglises.length, countries: new Set(eglises.map((c) => c.country).filter(Boolean)).size }
        : null;

    const toutEchoue = !events && !programOverrides && !monthlyVerse && !churchStats && !compteurs;

    return NextResponse.json(
        { events, programOverrides, monthlyVerse, churchStats, counters: compteurs },
        {
            status: toutEchoue ? 503 : 200,
            // Une erreur complète ne doit pas rester une minute en cache.
            headers: { "Cache-Control": toutEchoue ? "no-store" : CACHE_PUBLIC },
        }
    );
}
