import { NextResponse } from "next/server";
import { CACHE_PUBLIC, lireEglisesPubliees } from "../../../lib/publicContent";

// Églises publiées pour la carte mondiale. Même principe que /api/public/site :
// lues sur le serveur et gardées en cache, jamais par le navigateur du visiteur.
export async function GET() {
    try {
        const churches = await lireEglisesPubliees();
        return NextResponse.json({ churches }, { headers: { "Cache-Control": CACHE_PUBLIC } });
    } catch (e) {
        console.error("Églises indisponibles :", e);
        return NextResponse.json({ churches: null }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
}
