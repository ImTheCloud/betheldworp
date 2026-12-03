// Contenu public du site lu par le SERVEUR, avec cache. SERVEUR UNIQUEMENT.
//
// Pourquoi ce fichier existe
// --------------------------
// Avant, chaque visiteur ouvrait ses propres écouteurs Firestore depuis son
// navigateur : toute la collection des églises, tous les événements, toutes les
// modifications du programme, le verset et les compteurs. Environ 250 lectures
// facturées par visite, donc le quota gratuit de 50 000 lectures par jour tombait
// vers 200 visiteurs, ou dès qu'un robot parcourait le site.
//
// Désormais le navigateur ne parle plus à Firestore pour ces données. Il appelle
// nos routes /api/public/*, qui lisent Firestore ici, une fois, puis gardent le
// résultat en cache. Le nombre de lectures ne dépend donc plus du nombre de
// visiteurs, seulement de la durée de vie du cache :
//
//   contenu (événements, programme, verset) : au plus une relecture par heure
//   églises : au plus une relecture toutes les 12 heures
//   compteurs du pied de page : au plus une relecture toutes les 10 minutes
//
// Avec 120 documents de contenu et 120 églises, cela fait moins de 4 000
// lectures par jour dans le pire cas, que le site ait 10 ou 10 000 visiteurs.
//
// Quand l'admin modifie quelque chose, il appelle /api/revalidate qui vide le
// cache concerné : la modification apparaît au chargement suivant, sans
// attendre l'heure.

import { decodeFields } from "./firestoreRest";

const BASE = "https://firestore.googleapis.com/v1/projects/betheldworp/databases/(default)/documents";

// Étiquettes de cache, une par famille de données. /api/revalidate n'accepte que
// celles-ci.
export const TAG_EVENEMENTS = "public-events";
export const TAG_PROGRAMME = "public-program";
export const TAG_VERSET = "public-verse";
export const TAG_EGLISES = "public-churches";
export const TAG_COMPTEURS = "public-counters";

export const TAGS_PUBLICS = [TAG_EVENEMENTS, TAG_PROGRAMME, TAG_VERSET, TAG_EGLISES, TAG_COMPTEURS];

const UNE_HEURE = 3600;

// Pages de 100 documents : chaque page est un élément de cache distinct, et un
// élément trop gros (au delà de 2 Mo) ne serait pas mis en cache du tout, ce
// qui ramènerait une lecture Firestore à chaque appel. 100 documents restent
// très loin de cette limite.
const TAILLE_PAGE = 100;

function idDocument(name) {
    return String(name || "").split("/").pop();
}

function optionsCache(revalidate, tag) {
    return { cache: "force-cache", next: { revalidate, tags: [tag] } };
}

// Tous les documents d'une collection publique, sous la forme { id, data }.
async function lireCollection(nom, revalidate, tag) {
    const docs = [];
    let jeton = "";
    for (let i = 0; i < 20; i++) {
        const params = new URLSearchParams({ pageSize: String(TAILLE_PAGE) });
        if (jeton) params.set("pageToken", jeton);
        const res = await fetch(`${BASE}/${nom}?${params}`, optionsCache(revalidate, tag));
        if (!res.ok) throw new Error(`Firestore LIST ${nom}: ${res.status}`);
        const json = await res.json();
        (json.documents || []).forEach((d) => {
            docs.push({ id: idDocument(d.name), data: decodeFields(d.fields) });
        });
        jeton = json.nextPageToken || "";
        if (!jeton) break;
    }
    return docs;
}

// Un document, ou null s'il n'existe pas.
//
// Un document absent répond 404, et Next ne met en cache que les réponses 200 :
// chaque appel relirait donc Firestore. Pour les compteurs d'une période sans
// visite, c'est sans conséquence, ils sont peu nombreux et l'appel lui-même est
// déjà en cache dans le réseau de Vercel pendant une minute.
async function lireDocument(chemin, revalidate, tag) {
    const res = await fetch(`${BASE}/${chemin}`, optionsCache(revalidate, tag));
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Firestore GET ${chemin}: ${res.status}`);
    const json = await res.json();
    return { id: idDocument(json.name), data: decodeFields(json.fields) };
}

export function lireEvenements() {
    return lireCollection("events", UNE_HEURE, TAG_EVENEMENTS);
}

export function lireProgramme() {
    return lireCollection("program_overrides", UNE_HEURE, TAG_PROGRAMME);
}

// Objet vide quand aucun verset n'est publié : null reste réservé à l'échec
// de lecture, pour que la page distingue les deux cas.
export async function lireVerset() {
    const d = await lireDocument("monthly_verse/current", UNE_HEURE, TAG_VERSET);
    return d ? d.data : {};
}

// Églises publiées seulement : les brouillons ne quittent jamais le serveur.
export async function lireEglisesPubliees() {
    const docs = await lireCollection("churches", 12 * UNE_HEURE, TAG_EGLISES);
    return docs.filter((d) => !d.data?.isDraft).map((d) => ({ ...d.data, id: d.id }));
}

// Compteurs du pied de page, un document de stats_public par période.
// ids : { cle: identifiant du document }.
export async function lireCompteurs(ids) {
    const entrees = await Promise.all(
        Object.entries(ids).map(async ([cle, id]) => {
            const d = await lireDocument(`stats_public/${encodeURIComponent(id)}`, 600, TAG_COMPTEURS);
            return [cle, Number(d?.data?.visits) || 0];
        })
    );
    return Object.fromEntries(entrees);
}

// En-têtes des réponses publiques : aucune copie gardée par le navigateur ni
// par le réseau de Vercel. Le cache qui protège Firestore est celui du serveur
// (plus haut), et il est vidé dès que l'admin enregistre : une modification est
// donc visible au chargement suivant, comme avant. Une copie dans le réseau de
// Vercel aurait ajouté jusqu'à une minute de retard sans rien économiser sur
// Firestore.
export const CACHE_PUBLIC = "no-store";
