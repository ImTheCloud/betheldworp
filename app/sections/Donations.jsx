"use client";

import { useMemo, useState } from "react";
import "./Donations.css";
import DotList from "../components/DotList";
import { useLang } from "../components/LanguageProvider";
import { makeT } from "../lib/i18n";
import tr from "../translations/Donations.json";

const BENEFICIARY = "CENTRE CHRETIEN ROUMAIN BETHEL ASBL";
const IBAN_RAW = "BE89143108589985";
const IBAN_DISPLAY = "BE89 1431 0858 9985";

export default function Donations() {
    const { lang } = useLang();
    const t = useMemo(() => makeT(tr, lang), [lang]);

    const causes = ["monthly", "mission", "help", "family"].map((k) => ({
        title: t(`type_${k}_title`),
        text: t(`type_${k}_desc`),
    }));

    const [copied, setCopied] = useState(false);

    const copyIban = async () => {
        try {
            await navigator.clipboard.writeText(IBAN_RAW);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            const textarea = document.createElement("textarea");
            textarea.value = IBAN_RAW;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand("copy");
            document.body.removeChild(textarea);

            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        }
    };

    return (
        <section className="don-section">
            <div className="don-content">
                <h2 className="don-title">{t("title")}</h2>

                <div className="don-bank">
                    <dl className="don-bankInfo">
                        <dt className="don-label">{t("beneficiary")}</dt>
                        <dd className="don-value">{BENEFICIARY}</dd>
                        <dt className="don-label">{t("iban")}</dt>
                        <dd className="don-value don-value--iban">{IBAN_DISPLAY}</dd>
                    </dl>
                    <button type="button" className="don-copy" onClick={copyIban} aria-live="polite">
                        {copied ? t("copied") : t("copy_iban")}
                    </button>
                </div>

                <DotList items={causes} rowOnWide />

                <div className="don-verse-highlight">
                    <div className="don-verse-content">
                        <p className="don-verse-text">{t("verse_text")}</p>
                        <p className="don-verse-ref">{t("verse_ref")}</p>
                    </div>
                </div>
            </div>
        </section>
    );
}
