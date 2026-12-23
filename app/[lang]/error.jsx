"use client";

import { useEffect } from "react";
import { useLang } from "../components/LanguageProvider";
import MessagePage from "../components/MessagePage";
import { makeT } from "../lib/i18n";
import tr from "../translations/ErrorPages.json";

const CONTACT = "info@claudiudev.be";

export default function ErrorPage({ error, retry }) {
    const { lang } = useLang();
    const t = makeT(tr, lang);

    useEffect(() => {
        console.error(error);
    }, [error]);

    return (
        <MessagePage
            title={t("error_title")}
            hint={t("error_hint")}
            actions={
                <>
                    <button type="button" className="msgPage-btn msgPage-btn--main" onClick={() => retry()}>
                        {t("retry")}
                    </button>
                    {/* Lien simple et non <Link> : après une erreur, un vrai
                        rechargement repart d'une page saine. */}
                    <a className="msgPage-btn" href={`/${lang}`}>{t("home")}</a>
                </>
            }
        >
            <p className="msgPage-text">{t("error_text")}</p>
            <p className="msgPage-text">
                {t("error_contact")} <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
            </p>
        </MessagePage>
    );
}
