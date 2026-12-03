import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { isAdminRequest } from "../../lib/adminAuth";
import { TAGS_PUBLICS } from "../../lib/publicContent";

// Vide le cache du contenu public après une modification dans l'admin.
//
// Sans cet appel, le site afficherait l'ancienne version jusqu'à l'expiration
// du cache (une heure pour le contenu, 12 heures pour les églises). Avec lui,
// la modification est visible en une minute environ, le temps que le réseau de
// Vercel abandonne la copie qu'il garde de /api/public/*.
//
// Réservé à l'admin : un visiteur qui viderait le cache en boucle forcerait
// une relecture de Firestore à chaque appel.
export async function POST(request) {
    if (!(await isAdminRequest(request))) {
        return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    let demandes = [];
    try {
        const body = await request.json();
        demandes = Array.isArray(body?.tags) ? body.tags : [];
    } catch {
        // Corps absent ou illisible : rien à vider.
    }

    const tags = demandes.filter((t) => TAGS_PUBLICS.includes(t));
    // expire: 0 et non « max » : l'admin veut voir sa modification au prochain
    // chargement, pas une copie périmée servie pendant la relecture.
    tags.forEach((t) => revalidateTag(t, { expire: 0 }));

    // La page d'accueil est pré générée et embarque les événements dans ses
    // données structurées pour Google : elle suit le même rafraîchissement.
    if (tags.includes("public-events")) {
        ["ro", "fr", "nl", "en"].forEach((l) => revalidatePath(`/${l}`));
    }

    return NextResponse.json({ revalidated: tags });
}
