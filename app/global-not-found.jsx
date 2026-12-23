import "./[lang]/globals.css";
import NotFoundMessage from "./components/NotFoundMessage";

// Toutes les adresses inconnues arrivent ici. Le site a deux mises en page
// racines, [lang] et admin, donc aucune ne peut porter une page 404 commune :
// c'est le cas prévu par global-not-found, activé dans next.config.ts.
// Ce fichier remplace la mise en page, il doit donc écrire <html> et <body>.

// Le titre de l'onglet est dans NotFoundMessage, qui connaît la langue.
export const metadata = {
    icons: {
        icon: { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
        apple: { url: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    },
};

export default function GlobalNotFound() {
    return (
        <html lang="ro" suppressHydrationWarning>
            <body>
                <NotFoundMessage />
            </body>
        </html>
    );
}
