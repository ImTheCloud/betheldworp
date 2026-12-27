"use client";

import "./About.css";
import { useMemo } from "react";
import DotList from "../components/DotList";
import { useLang } from "../components/LanguageProvider";
import { makeT } from "../lib/i18n";
import tr from "../translations/About.json";

function AboutCard({ title, text, pointsIntro, points, children }) {
    return (
        <article className="about-card">
            <h3 className="about-cardHead">{title}</h3>
            <div className="about-cardBody">
                <p className="about-paragraph">{text}</p>
                <p className="about-pointsIntro">{pointsIntro}</p>
                <DotList items={points.map((title) => ({ title }))} />
            </div>
            <p className="about-cardFoot">{children}</p>
        </article>
    );
}

export default function About() {
    const { lang } = useLang();
    const t = useMemo(() => makeT(tr, lang), [lang]);

    return (
        <section className="about-section">
            <div className="about-content">
                <h2 className="about-title">{t("section_title")}</h2>

                <div className="about-grid">
                    <AboutCard
                        title={t("who_title")}
                        text={t("who_p1")}
                        pointsIntro={t("who_points_intro")}
                        points={[t("who_point1"), t("who_point2"), t("who_point3")]}
                    >
                        <strong>{t("who_goal_label")}</strong> {t("who_goal_text")}
                    </AboutCard>

                    <AboutCard
                        title={t("vision_title")}
                        text={t("vision_p1")}
                        pointsIntro={t("vision_points_intro")}
                        points={[t("vision_point1"), t("vision_point2"), t("vision_point3")]}
                    >
                        {t("vision_conclusion")}
                    </AboutCard>
                </div>
            </div>
        </section>
    );
}
