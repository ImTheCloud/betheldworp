import { languageAlternates } from "../layout";

const SITE_URL = "https://www.betheldworp.be";
const PATH = "/privacy";

const TITLES = {
    ro: "Politica de confidențialitate",
    fr: "Politique de confidentialité",
    nl: "Privacybeleid",
    en: "Privacy policy",
};

const DESCRIPTIONS = {
    ro: "Ce date colectează site-ul bisericii Bethel Dworp, de ce, cui sunt transmise și cum poți cere consultarea, corectarea sau ștergerea lor.",
    fr: "Quelles données le site de l’église Bethel Dworp collecte, pourquoi, à qui elles sont transmises et comment les consulter, les corriger ou les effacer.",
    nl: "Welke gegevens de website van de kerk Bethel Dworp verzamelt, waarom, met wie ze worden gedeeld en hoe u ze kunt inzien, verbeteren of laten wissen.",
    en: "What data the Bethel Dworp church website collects, why, who receives it and how to view, correct or delete it.",
};

// La page elle même est un composant client et ne peut pas exporter de
// metadata. Sans ce fichier, elle héritait du titre et de l'adresse canonique
// de l'accueil et se déclarait donc à Google comme une copie de l'accueil.
export async function generateMetadata({ params }) {
    const { lang } = await params;
    const l = TITLES[lang] ? lang : "ro";
    const url = `${SITE_URL}/${l}${PATH}`;

    return {
        title: `${TITLES[l]} | Bethel Dworp`,
        description: DESCRIPTIONS[l],
        alternates: {
            canonical: url,
            languages: languageAlternates(PATH),
        },
        // Aperçu de partage en roumain sur toutes les langues, comme le reste
        // du site (voir SHARE_TITLE dans app/[lang]/layout.jsx).
        openGraph: {
            type: "website",
            siteName: "Bethel Dworp",
            title: `${TITLES.ro} | Bethel Dworp`,
            description: DESCRIPTIONS.ro,
            url,
            locale: "ro_RO",
            images: [{ url: "/images/og-v13.jpg", width: 1200, height: 630, alt: "Bethel Dworp" }],
        },
        twitter: {
            card: "summary_large_image",
            title: `${TITLES.ro} | Bethel Dworp`,
            description: DESCRIPTIONS.ro,
            images: ["/images/og-v13.jpg"],
        },
    };
}

export default function PrivacyLayout({ children }) {
    return children;
}
