"use client";

import "./WeeklyProgram.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import { docsOuVide, useContenuSite } from "../lib/publicData";
import { useLang } from "../components/LanguageProvider";
import { formatDisplayTime, makeT } from "../lib/i18n";
import tr from "../translations/WeeklyProgram.json";
import { isSummerBreakWeek } from "../lib/programSchedule";
import {
    PROGRAM_SLOTS, DAY_INDEX_BY_SLOT, buildDateMeta, computeProgramCards, getBrusselsWeekRange, normalizeActivityTitle,
    normalizeWeekOverride, pickByLang, weekKeyOf, getISOWeekYearAndNumberUTC, EMPTY_OVERRIDE,
} from "../lib/weekProgram";

const WEEK_STORAGE_KEY = "bethel:program-week";

// Quelle réponse de la FAQ décrit quel créneau du programme. Les deux services
// du dimanche renvoient à la même réponse, qui traite la journée entière.
// On passe par la clé de la question plutôt que par sa position dans la liste :
// insérer ou retirer une question ne décale ainsi aucun renvoi.
const FAQ_KEY_BY_DAY = {
    mon: "q1",
    tue_fast: "q2",
    tue: "q3",
    wed: "q4",
    thu: "q5",
    fri: "q6",
    sat: "q7",
    sun_am: "q8",
    sun_pm: "q8",
};
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Titres roumains des créneaux : l'admin ne remplit parfois que le roumain,
// et c'est par eux que les déplacements sont reconnus.
const RO_TITLES = Object.fromEntries(PROGRAM_SLOTS.map(({ id }) => [id, tr?.ro?.[`act_${id}`] || ""]));

const safeStr = (v) => String(v ?? "");

function resolveFaqKeyForTitle(title) {
    if (!title) return null;
    const norm = normalizeActivityTitle(title);
    if (!norm) return null;

    // Cor bărbătesc -> FAQ thu
    if (
        norm.includes("cor barbatesc") ||
        norm.includes("corului barbatesc") ||
        norm.includes("mannenkoor") ||
        norm.includes("men s choir") ||
        norm.includes("mens choir") ||
        norm.includes("chorale des hommes") ||
        norm.includes("chorale d hommes")
    ) {
        return "q5";
    }

    // Cor mixt -> FAQ wed
    if (
        norm.includes("cor mixt") ||
        norm.includes("corului mixt") ||
        norm.includes("gemengd koor") ||
        norm.includes("mixed choir") ||
        norm.includes("chorale mixte")
    ) {
        return "q4";
    }

    // Zi de post și mijlocire -> FAQ tue_fast
    if (
        norm.includes("post si mijlocire") ||
        norm.includes("post") ||
        norm.includes("vasten") ||
        norm.includes("fasting") ||
        norm.includes("jeune")
    ) {
        return "q2";
    }

    // Tineret & Adolescenți -> FAQ mon
    if (
        norm.includes("tineret") ||
        norm.includes("adolescent") ||
        norm.includes("jongeren") ||
        norm.includes("tieners") ||
        norm.includes("youth") ||
        norm.includes("teens") ||
        norm.includes("jeunes")
    ) {
        return "q1";
    }

    // Copii -> FAQ sat
    if (
        norm.includes("copii") ||
        norm.includes("kinder") ||
        norm.includes("kids") ||
        norm.includes("enfants")
    ) {
        return "q7";
    }

    // Rugăciune -> FAQ tue/fri
    if (
        norm.includes("rugaciune") ||
        norm.includes("gebed") ||
        norm.includes("prayer") ||
        norm.includes("priere")
    ) {
        return "q3";
    }

    // Serviciu Divin -> FAQ sun
    if (
        norm.includes("serviciu divin") ||
        norm.includes("cina domnului") ||
        norm.includes("eredienst") ||
        norm.includes("culte") ||
        norm.includes("service")
    ) {
        return "q8";
    }

    return null;
}

function ChevronIcon({ open }) {
    return (
        <svg
            className={`faq-chevron${open ? " faq-chevron--open" : ""}`}
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
        >
            <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function renderInline(text) {
    if (!text.includes("**")) return text;
    const parts = text.split(/\*\*(.*?)\*\*/g);
    return parts.map((part, i) =>
        i % 2 === 1 ? <strong key={i}>{part}</strong> : part
    );
}

// Corps d'une réponse : paragraphes, et listes introduites par « - ».
// Extrait de FAQItem pour que la modale d'un jour affiche le même contenu, mis
// en forme de la même façon. Deux rendus séparés auraient fini par diverger.
function FAQAnswerBody({ answer }) {
    return safeStr(answer).split("\n\n").map((block, i) => {
        const trimmed = block.trim();
        if (!trimmed) return null;

        if (trimmed.includes("\n- ")) {
            const [intro, ...rest] = trimmed.split("\n- ");
            return (
                <div key={i} className="faq-block">
                    {intro && <p>{renderInline(intro)}</p>}
                    <ul className="faq-list">
                        {rest.map((item, j) => (
                            <li key={j}><span>{renderInline(item.replace(/^- /, ""))}</span></li>
                        ))}
                    </ul>
                </div>
            );
        }

        return (
            <p key={i} className="faq-block">
                {renderInline(trimmed)}
            </p>
        );
    });
}

function FAQItem({ question, answer, index, isOpen, onToggle }) {
    const num = String(index + 1).padStart(2, "0");
    return (
        <div className={`faq-item${isOpen ? " faq-item--open" : ""}`}>
            <button
                className="faq-question"
                onClick={() => onToggle(index)}
                aria-expanded={isOpen}
            >
                <div className="faq-q-number">{num}</div>
                <div className="faq-q-text">
                    {question.includes(" · ") && question.split(" · ")[0] && (
                        <div className="faq-q-header">{question.split(" · ")[0]}</div>
                    )}
                    <div className="faq-q-main">{question.split(" · ")[1] || question}</div>
                </div>
                <ChevronIcon open={isOpen} />
            </button>

            <div className="faq-answer-wrap">
                <div className="faq-answer">
                    <FAQAnswerBody answer={answer} />
                </div>
            </div>
        </div>
    );
}

// Un texte qui change entre grand écran et téléphone (le CSS montre le bon).
function VariantText({ wide, narrow }) {
    if (wide === narrow) return wide;
    return (
        <>
            <span className="program-wideOnly">{wide}</span>
            <span className="program-narrowOnly">{narrow}</span>
        </>
    );
}

function getLocaleFromLang(lang) {
    const l = safeStr(lang).toLowerCase();
    if (l.startsWith("fr")) return "fr-BE";
    if (l.startsWith("nl")) return "nl-BE";
    if (l.startsWith("ro")) return "ro-RO";
    return "en-GB";
}

function formatWeekRangeLong(startUTC, endUTC, lang) {
    const locale = getLocaleFromLang(lang);
    const dayMonthLong = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "Europe/Brussels" });
    const dayOnly = new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "Europe/Brussels" });
    const monthNum = new Intl.DateTimeFormat("en-GB", { month: "2-digit", timeZone: "Europe/Brussels" });
    const yearLong = new Intl.DateTimeFormat(locale, { year: "numeric", timeZone: "Europe/Brussels" });

    // Same month on both ends: name it once ("7, 13 septembrie 2026")
    const sameMonth = monthNum.format(startUTC) === monthNum.format(endUTC);
    const startPart = safeStr((sameMonth ? dayOnly : dayMonthLong).format(startUTC));
    const endPart = safeStr(dayMonthLong.format(endUTC));
    const yearPart = safeStr(yearLong.format(endUTC));

    // « du 7 au 13 septembre » se lit mieux qu'un tiret, et respecte la
    // consigne de n'employer aucun tiret dans les textes du site.
    const liaison = { ro: "până la", fr: "au", nl: "tot", en: "to" }[safeStr(lang).slice(0, 2).toLowerCase()] || "au";
    return `${startPart} ${liaison} ${endPart} ${yearPart}`;
}

// « Luni, 28 decembrie » : le jour en gras, la virgule là où la langue la met.
function formatDayMonth(date, lang) {
    return new Intl.DateTimeFormat(getLocaleFromLang(lang), { day: "numeric", month: "long", timeZone: "Europe/Brussels" }).format(date);
}

const DAY_SEPARATOR = { ro: ", ", en: ", ", fr: " ", nl: " " };

// Une couleur par sorte de changement, les mêmes que dans la newsletter.
const KIND_BY_STATUS = {
    cancelled: "cancelled",
    movedFrom: "cancelled",
    changed: "changed",
    moved: "changed",
    event: "event",
    extra: "extra",
};

export default function Program() {
    const { lang } = useLang();
    const t = useMemo(() => makeT(tr, lang), [lang]);

    const [openIndex, setOpenIndex] = useState(null);

    const faqQuestions = [
        { key: "q1", q: `${t("faq_q1_day")} · ${t("faq_q1_title")}`, a: t("faq_q1_body") },
        { key: "q2", q: `${t("faq_q2_day")} · ${t("faq_q2_title")}`, a: t("faq_q2_body") },
        { key: "q3", q: `${t("faq_q3_day")} · ${t("faq_q3_title")}`, a: t("faq_q3_body") },
        { key: "q4", q: `${t("faq_q4_day")} · ${t("faq_q4_title")}`, a: t("faq_q4_body") },
        { key: "q5", q: `${t("faq_q5_day")} · ${t("faq_q5_title")}`, a: t("faq_q5_body") },
        { key: "q6", q: `${t("faq_q6_day")} · ${t("faq_q6_title")}`, a: t("faq_q6_body") },
        { key: "q7", q: `${t("faq_q7_day")} · ${t("faq_q7_title")}`, a: t("faq_q7_body") },
        { key: "q8", q: `${t("faq_q8_day")} · ${t("faq_q8_title")}`, a: t("faq_q8_body") },
    ];

    const handleToggle = (index) => {
        setOpenIndex(openIndex === index ? null : index);
    };

    // Modale d'un jour du programme.
    //
    // Elle reprend l'habillage de la modale d'un événement (classes ev-*, définies
    // dans EventsCalendar.css et chargées par la même page) : c'est la même
    // fenêtre pour le visiteur, sans dupliquer une centaine de lignes de style
    // qui auraient fini par diverger. Le contenu, lui, est la réponse de la FAQ
    // qui décrit ce jour, celle de « Cum arată o săptămână la Bethel Dworp ? ».
    const [dayModal, setDayModal] = useState(null);
    const [dayModalClosing, setDayModalClosing] = useState(false);

    const openDayModal = useCallback((donnees) => {
        setDayModalClosing(false);
        setDayModal(donnees);
    }, []);

    const closeDayModal = useCallback(() => {
        setDayModalClosing(true);
    }, []);

    // La fenêtre n'est retirée qu'une fois l'animation de sortie terminée, soit
    // les 460 ms de .ev-modal.is-closing. Le minuteur vit dans un effet plutôt
    // que dans une ref : rouvrir une carte remet dayModalClosing à faux, et le
    // nettoyage annule alors de lui-même le retrait en attente.
    useEffect(() => {
        if (!dayModalClosing) return;
        const minuteur = setTimeout(() => {
            setDayModal(null);
            setDayModalClosing(false);
        }, 460);
        return () => clearTimeout(minuteur);
    }, [dayModalClosing]);

    // Le fond de page ne défile plus derrière la modale : sur téléphone, sans
    // cela, le doigt fait glisser la page au lieu du contenu de la fenêtre.
    useEffect(() => {
        if (!dayModal) return;
        const precedent = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => { document.body.style.overflow = precedent; };
    }, [dayModal]);

    useEffect(() => {
        if (!dayModal) return;
        const surTouche = (e) => { if (e.key === "Escape") closeDayModal(); };
        window.addEventListener("keydown", surTouche);
        return () => window.removeEventListener("keydown", surTouche);
    }, [dayModal, closeDayModal]);

    const LOCAL_PROGRAM_ITEMS = useMemo(() => [
        { day: t("day_mon"), id: "mon", times: ["20:00-21:30"], title: t("act_mon") },
        { day: t("day_tue"), id: "tue_fast", times: ["10:00-14:00"], title: t("act_tue_fast") },
        { day: t("day_tue"), id: "tue", times: ["20:00-21:30"], title: t("act_tue") },
        { day: t("day_wed"), id: "wed", times: ["20:00-21:30"], title: t("act_wed") },
        { day: t("day_thu"), id: "thu", times: ["20:00-21:30"], title: t("act_thu") },
        { day: t("day_fri"), id: "fri", times: ["20:00-21:30"], title: t("act_fri") },
        { day: t("day_sat"), id: "sat", times: ["11:00-13:30"], title: t("act_sat") },
        { day: t("day_sun_am"), id: "sun_am", times: ["10:00-12:00"], title: t("act_sun_am") },
        { day: t("day_sun_pm"), id: "sun_pm", times: ["18:00-20:00"], title: t("act_sun_pm") },
    ], [t]);

    const [weekOffset, setWeekOffset] = useState(0);

    const weekInfo = useMemo(() => {
        const base = new Date();
        base.setDate(base.getDate() + weekOffset * 7);
        const { start, end } = getBrusselsWeekRange(base);
        const { week } = getISOWeekYearAndNumberUTC(start);
        const weekKey = weekKeyOf(start);
        const rangeLong = formatWeekRangeLong(start, end, lang);
        const weekLabel = t("week_label").replace("{n}", week);
        return { start, weekKey, rangeLong, weekLabel };
    }, [lang, t, weekOffset]);

    const goPrev = () => setWeekOffset((o) => o - 1);
    const goNext = () => setWeekOffset((o) => o + 1);

    // Switching language pushes /ro/... -> /fr/..., which remounts this page and would
    // drop the week being browsed. Remember it for the tab, as the Monday it starts on,
    // so the offset stays correct however much time passes between the two renders.
    useEffect(() => {
        try {
            const stored = window.sessionStorage.getItem(WEEK_STORAGE_KEY);
            if (!stored || !/^\d{4}-\d{2}-\d{2}$/.test(stored)) return;
            const target = new Date(`${stored}T12:00:00Z`);
            if (Number.isNaN(target.getTime())) return;
            const { start } = getBrusselsWeekRange(new Date());
            const diff = Math.round((target.getTime() - start.getTime()) / WEEK_MS);
            if (diff !== 0) setWeekOffset(diff);
        } catch {
            // sessionStorage can throw in private mode
        }
    }, []);

    useEffect(() => {
        try {
            window.sessionStorage.setItem(WEEK_STORAGE_KEY, weekInfo.start.toISOString().slice(0, 10));
        } catch {
            // ignore
        }
    }, [weekInfo.start]);


    const dateMetaById = useMemo(() => buildDateMeta(weekInfo.start), [weekInfo.start]);

    // Modifications du programme et événements viennent de /api/public/site,
    // un seul appel partagé avec le reste de la page (voir app/lib/publicData.js).
    const { donnees } = useContenuSite();

    const ovDoc = useMemo(
        () => docsOuVide(donnees?.programOverrides).find((d) => d.id === weekInfo.weekKey) || null,
        [donnees, weekInfo.weekKey]
    );

    const overrideData = useMemo(
        () => (ovDoc ? normalizeWeekOverride(ovDoc.id, ovDoc.data || {}) : EMPTY_OVERRIDE),
        [ovDoc]
    );

    // ── Events data for replacement & addition display ──
    const eventsMap = useMemo(() => {
        const m = new Map();
        docsOuVide(donnees?.events).forEach((d) => {
            const data = d.data || {};
            m.set(d.id, {
                title: pickByLang(data.title, lang),
                time: safeStr(data.time).trim(),
            });
        });
        return m;
    }, [donnees, lang]);

    // Toutes les cartes de la semaine, calculées par le module partagé avec la
    // newsletter : le site et l'e-mail de la semaine disent la même chose.
    const { cards: computedCards } = computeProgramCards({
        items: LOCAL_PROGRAM_ITEMS,
        dateMetaById,
        override: overrideData,
        eventsMap,
        t,
        lang,
        roTitles: RO_TITLES,
    });

    const programCards = computedCards.map((card) => {
        const { id, day, title, note, timeLabels, full, isCancelled, isManual } = card;

        // Une carte remplacée par un événement ouvre l'événement. Les autres ouvrent
        // la réponse de la FAQ qui décrit l'activité affichée. Un titre manuel qui ne
        // correspond à aucune FAQ n'ouvre rien, plutôt que l'ancienne FAQ du créneau.
        if (card.status === "extra" && card.additionEventId) {
            return { ...card, onActivate: () => window.dispatchEvent(new CustomEvent("open-event", { detail: { eventId: card.additionEventId } })) };
        }
        if (card.isReplaced) {
            return { ...card, onActivate: () => window.dispatchEvent(new CustomEvent("open-event", { detail: { eventId: card.replacementEventId } })) };
        }
        const faqKey = isManual
            ? resolveFaqKeyForTitle(title)
            : (resolveFaqKeyForTitle(title) ?? FAQ_KEY_BY_DAY[id] ?? null);
        const faqEntry = faqKey ? faqQuestions.find((q) => q.key === faqKey) ?? null : null;
        const onActivate = faqEntry
            ? () => openDayModal({
                question: faqEntry.q.split(" · ").pop(),
                answer: faqEntry.a,
                day,
                title,
                note,
                dateLong: full,
                timeLabels,
                isCancelled,
            })
            : null;
        return { ...card, onActivate };
    }).map((card, i, all) => {
        // Sur téléphone, les programmes d'un même jour partagent un cadre ; sur
        // grand écran, chacun a le sien. Le CSS choisit, ces repères l'aident.
        const dayOf = (c) => (c ? DAY_INDEX_BY_SLOT[c.id] : -1);
        const isSunday = card.id === "sun_am" || card.id === "sun_pm";
        const note = [card.note, card.replacesNote].filter(Boolean).join(", ");
        return {
            ...card,
            kind: KIND_BY_STATUS[card.status] || "normal",
            isSameDay: dayOf(all[i - 1]) === dayOf(card),
            isDayEnd: dayOf(all[i + 1]) !== dayOf(card),
            isLastDay: dayOf(all[all.length - 1]) === dayOf(card),
            dayShort: isSunday ? t("day_sun") : card.day,
            // « Duminică » tout court en tête du cadre : c'est alors le titre qui
            // dit le matin ou le soir.
            titleShort: isSunday && card.baseTitle && card.title === card.baseTitle ? t(`act_${card.id}_long`) : card.title,
            alsoTitles: (card.alsoEventIds || []).map((id) => eventsMap.get(id)?.title).filter(Boolean),
            noteText: note.charAt(0).toUpperCase() + note.slice(1),
            dateLong: dateMetaById[card.id] ? formatDayMonth(dateMetaById[card.id].date, lang) : "",
        };
    });

    return (
        <>
        <section className="program-section">
            <div className="program-content">
                <div className="program-header">
                    <h2 className="program-title">{t("title")}</h2>
                    <div className="program-weekNav">
                        <button type="button" className="program-weekNavBtn" onClick={goPrev} aria-label={t("prev_week")}>‹</button>
                        <div className="program-navText">
                            <div className="program-subtitle">{weekInfo.rangeLong}</div>
                        </div>
                        <button type="button" className="program-weekNavBtn" onClick={goNext} aria-label={t("next_week")}>›</button>
                    </div>
                </div>

                {/* Summer Info Notice */}
                {isSummerBreakWeek(weekInfo.start) && (
                    <div className="program-summerNotice">
                        <div className="program-summerNoticeAccent" aria-hidden="true" />
                        <div className="program-summerNoticeBody">
                            <div className="program-summerNoticeLabel">
                                <svg className="program-summerNoticeSvg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                    <circle cx="12" cy="12" r="5" />
                                    <line x1="12" y1="1" x2="12" y2="3" />
                                    <line x1="12" y1="21" x2="12" y2="23" />
                                    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                                    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                                    <line x1="1" y1="12" x2="3" y2="12" />
                                    <line x1="21" y1="12" x2="23" y2="12" />
                                    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                                    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                                </svg>
                                <span>{t("summer_notice_label")}</span>
                            </div>
                            <div className="program-summerNoticeText">
                                {t("summer_notice_desc")}
                            </div>
                        </div>
                    </div>
                )}

                <div className="program-grid">
                    {programCards.map((card) => (
                        <div
                            key={card.key}
                            className={[
                                "program-item",
                                card.isSameDay && "is-sameDay",
                                card.isDayEnd && "is-dayEnd",
                                card.isLastDay && "is-lastDay",
                            ].filter(Boolean).join(" ")}
                        >
                            <span className="program-dot" aria-hidden="true" />
                            <article
                                className={`program-card program-card--${card.kind}${card.onActivate ? " program-card--info" : ""}`}
                                onClick={card.onActivate || undefined}
                                role={card.onActivate ? "button" : undefined}
                                tabIndex={card.onActivate ? 0 : undefined}
                                onKeyDown={card.onActivate ? (e) => {
                                    if (e.key !== "Enter" && e.key !== " ") return;
                                    e.preventDefault();
                                    card.onActivate();
                                } : undefined}
                            >
                                <div className="program-cardHead">
                                    <strong>
                                        <VariantText wide={card.day} narrow={card.dayShort} />
                                    </strong>
                                    {card.dateLong && `${DAY_SEPARATOR[lang] || " "}${card.dateLong}`}
                                </div>
                                <div className="program-cardBody">
                                    <div className="program-cardText">
                                        <div className="program-activity">
                                            <VariantText wide={card.title} narrow={card.titleShort} />
                                        </div>
                                        {card.alsoTitles.map((title) => (
                                            <div key={title} className="program-activity">{title}</div>
                                        ))}
                                        <div className="program-when">
                                            {card.timeLabels.map((label) => (
                                                <span key={label} className="program-time">{formatDisplayTime(label, lang)}</span>
                                            ))}
                                            {card.statusLabel && <span className="program-status">{card.statusLabel}</span>}
                                        </div>
                                        {card.noteText && <div className="program-note">{card.noteText}</div>}
                                    </div>
                                    {card.onActivate && (
                                        <svg className="program-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                            <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                    )}
                                </div>
                            </article>
                        </div>
                    ))}
                </div>

                {/* FAQ Accordion Section */}
                <div className="faq-header">
                    <h2 className="faq-title">{t("faq_section_title")}</h2>
                </div>

                <div className="faq-list-wrap">
                    {faqQuestions.map((item, i) => (
                        <FAQItem
                            key={item.key}
                            index={i}
                            question={item.q}
                            answer={item.a}
                            isOpen={openIndex === i}
                            onToggle={handleToggle}
                        />
                    ))}
                </div>



            </div>
        </section>

        {dayModal && (
            <div
                className={`ev-overlay ${dayModalClosing ? "is-closing" : ""}`}
                onClick={closeDayModal}
            >
                <div
                    className={`ev-modal program-dayModal ${dayModalClosing ? "is-closing" : ""}`}
                    onClick={(e) => e.stopPropagation()}
                    role="dialog"
                    aria-modal="true"
                    aria-label={dayModal.question}
                >
                    <header className="ev-header">
                        <div className="ev-headText">
                            <h2 className="ev-title">{dayModal.question}</h2>
                        </div>

                        <button
                            type="button"
                            className="ev-close"
                            onClick={closeDayModal}
                            aria-label={t("close")}
                        >
                            ×
                        </button>
                    </header>

                    <div className="ev-body">
                        <div className="program-dayModalMeta">
                            <span className="program-dayModalChip">
                                {dayModal.day}
                            </span>
                            {dayModal.dateLong && (
                                <span className="program-dayModalChip">{dayModal.dateLong}</span>
                            )}
                            {(dayModal.timeLabels || []).map((label) => (
                                <span key={label} className="program-dayModalChip">{formatDisplayTime(label, lang)}</span>
                            ))}
                            {dayModal.isCancelled && (
                                <span className="program-dayModalChip program-dayModalChip--cancelled">
                                    {t("status_cancelled")}
                                </span>
                            )}
                        </div>

                        {dayModal.title && (
                            <p className="program-dayModalActivity">{dayModal.title}</p>
                        )}
                        {dayModal.note && (
                            <p className="program-dayModalNote">{dayModal.note}</p>
                        )}

                        <div className="program-dayModalAnswer">
                            <FAQAnswerBody answer={dayModal.answer} />
                        </div>
                    </div>
                </div>
            </div>
        )}
        </>
    );
}