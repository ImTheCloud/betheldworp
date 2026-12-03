import { adminAuthHeaders } from "./churchHelpers";

// Le site public ne lit plus Firestore directement : il passe par un cache
// côté serveur (voir app/lib/publicContent.js). Après chaque modification
// faite ici, on demande au serveur de vider la partie concernée, sinon le site
// continuerait d'afficher l'ancienne version jusqu'à une heure (12 heures pour
// les églises).
//
// Les appels partent tout de suite après l'enregistrement. Ceux qui arrivent
// dans la même fraction de seconde (un événement et la semaine du programme
// qui le cite) sont regroupés en une seule demande.

export const CONTENU = {
    evenements: "public-events",
    programme: "public-program",
    verset: "public-verse",
    eglises: "public-churches",
};

let enAttente = new Set();
let minuteur = null;

async function envoyer() {
    const tags = [...enAttente];
    enAttente = new Set();
    minuteur = null;
    if (!tags.length) return;
    try {
        const res = await fetch("/api/revalidate", {
            method: "POST",
            headers: { "content-type": "application/json", ...(await adminAuthHeaders()) },
            body: JSON.stringify({ tags }),
        });
        if (!res.ok) throw new Error(String(res.status));
    } catch (e) {
        // Rien de grave : le cache expire de lui même (une heure au plus pour
        // le contenu). La modification est bien enregistrée dans Firestore.
        console.error("Rafraîchissement du site impossible :", e);
    }
}

export function rafraichirSite(...tags) {
    tags.filter(Boolean).forEach((t) => enAttente.add(t));
    if (minuteur) clearTimeout(minuteur);
    minuteur = setTimeout(envoyer, 50);
}
