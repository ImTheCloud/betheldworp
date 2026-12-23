"use client";

import { useEffect, useSyncExternalStore } from "react";
import MessagePage from "./MessagePage";
import { makeT } from "../lib/i18n";
import tr from "../translations/ErrorPages.json";

const sAbonner = () => () => {};

// La page 404 est la même pour tout le site et déjà construite : le serveur ne
// connaît pas la langue. On la lit dans l'adresse (/fr/…), que proxy.js
// complète toujours. Le roumain s'affiche en attendant.
function langueDeLAdresse() {
    const segment = window.location.pathname.split("/")[1];
    return Object.hasOwn(tr, segment) ? segment : "ro";
}

export default function NotFoundMessage() {
    const lang = useSyncExternalStore(sAbonner, langueDeLAdresse, () => "ro");
    const t = makeT(tr, lang);
    const title = t("notfound_title");

    useEffect(() => {
        document.documentElement.lang = lang;
    }, [lang]);

    return (
        <>
            {/* Ici et non dans metadata, pour suivre la langue. React le place dans <head>. */}
            <title>{`${title} | Bethel Dworp`}</title>
            <MessagePage
                title={title}
                actions={
                    <>
                        <a className="msgPage-btn msgPage-btn--main" href={`/${lang}`}>{t("home")}</a>
                        <a className="msgPage-btn" href={`/${lang}#program`}>{t("program")}</a>
                    </>
                }
            >
                <p className="msgPage-text">{t("notfound_text")}</p>
            </MessagePage>
        </>
    );
}
