"use client";

// Quel jour et à quelle heure la newsletter est la plus ouverte. Chargé
// seulement à l'ouverture : Brevo limite le nombre d'appels par heure.

import { useMemo, useState } from "react";
import { adminAuthHeaders } from "../utils/churchHelpers";

const DAYS = { Mon: "Luni", Tue: "Marți", Wed: "Miercuri", Thu: "Joi", Fri: "Vineri", Sat: "Sâmbătă", Sun: "Duminică" };
const MONTHS = ["ian.", "feb.", "mar.", "apr.", "mai", "iun.", "iul.", "aug.", "sept.", "oct.", "nov.", "dec."];
// En dessous, une moyenne tient surtout du hasard.
const ENOUGH = 3;

// L'heure de Bruxelles, quel que soit le réglage du téléphone.
const brussels = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Brussels", weekday: "short", day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function readSend(send) {
    const p = Object.fromEntries(brussels.formatToParts(new Date(send.at)).map((x) => [x.type, x.value]));
    return {
        ...send,
        day: DAYS[p.weekday],
        hour: Number(p.hour),
        label: `${DAYS[p.weekday]}, ${p.day} ${MONTHS[Number(p.month) - 1]} ${p.year}, ${p.hour}:${p.minute}`,
        openRate: (send.opened / send.delivered) * 100,
        clickRate: (send.clicked / send.delivered) * 100,
    };
}

const mean = (list, key) => list.reduce((n, x) => n + x[key], 0) / list.length;

// Tranches de trois heures : assez précis pour choisir, assez large pour que
// plusieurs envois tombent dans la même.
function byMoment(sends) {
    const groups = new Map();
    sends.filter((s) => !s.pending).forEach((s) => {
        const from = Math.floor(s.hour / 3) * 3;
        const label = `${s.day}, între ${from}:00 și ${from + 3}:00`;
        groups.set(label, [...(groups.get(label) || []), s]);
    });
    return [...groups.entries()]
        .map(([label, list]) => ({ id: label, label, count: list.length, openRate: mean(list, "openRate"), clickRate: mean(list, "clickRate") }))
        .sort((a, b) => b.openRate - a.openRate);
}

const percent = (n) => `${Math.round(n)}%`;
const times = (n) => (n === 1 ? "o trimitere" : `${n} ${n < 20 ? "trimiteri" : "de trimiteri"}`);

function Bar({ label, value, detail, faint }) {
    return (
        <li className={`wn-time${faint ? " wn-time--faint" : ""}`}>
            <div className="wn-timeHead"><span>{label}</span><b>{percent(value)}</b></div>
            <div className="wn-timeTrack" aria-hidden="true"><span style={{ width: `${Math.min(100, value)}%` }} /></div>
            <div className="wn-timeDetail">{detail}</div>
        </li>
    );
}

export default function SendTimes() {
    const [open, setOpen] = useState(false);
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [view, setView] = useState("moments");

    const load = async () => {
        setError("");
        try {
            const res = await fetch("/api/newsletter/weekly/times", { method: "POST", headers: await adminAuthHeaders() });
            const body = await res.json().catch(() => ({}));
            if (res.ok && body.ok) setData(body);
            else setError("Statisticile nu au putut fi citite din Brevo. Încearcă din nou mai târziu.");
        } catch {
            setError("Eroare de rețea.");
        }
    };
    const toggle = () => {
        setOpen((v) => !v);
        if (!open && !data) load();
    };

    const sends = useMemo(() => (data?.sends || []).map(readSend), [data]);
    const moments = useMemo(() => byMoment(sends), [sends]);
    const solid = moments.filter((m) => m.count >= ENOUGH);

    return (
        <section className="wn-card">
            <div className="wn-fieldsHead">
                <h3 className="wn-subtitle">Când se deschide cel mai mult</h3>
                <button type="button" className="wn-link" aria-expanded={open} onClick={toggle}>{open ? "Închide" : "Vezi"}</button>
            </div>
            {open && error && <p className="wn-error">{error}</p>}
            {open && !error && !data && <p className="wn-muted">Se citesc trimiterile din Brevo…</p>}
            {open && data && sends.length === 0 && <p className="wn-muted">Încă nu există trimiteri de comparat.</p>}
            {open && sends.length > 0 && (
                <>
                    <p className="wn-status">
                        {solid.length >= 2
                            ? <>Cele mai multe deschideri până acum: <b>{solid[0].label}</b>, {percent(solid[0].openRate)} în medie.</>
                            : `Pentru o comparație sigură este nevoie de cel puțin ${ENOUGH} trimiteri în două intervale diferite.`}
                    </p>
                    <div className="wn-toggle" role="group" aria-label="Mod de comparare">
                        <button type="button" className={view === "moments" ? "is-on" : ""} aria-pressed={view === "moments"} onClick={() => setView("moments")}>Pe intervale</button>
                        <button type="button" className={view === "sends" ? "is-on" : ""} aria-pressed={view === "sends"} onClick={() => setView("sends")}>Fiecare trimitere</button>
                    </div>
                    <ul className="wn-times" aria-label="Procentul de abonați care au deschis emailul">
                        {view === "moments"
                            ? moments.map((m) => (
                                <Bar key={m.id} label={m.label} value={m.openRate} faint={m.count < ENOUGH}
                                    detail={`${times(m.count)}${m.count < ENOUGH ? ", prea puține pentru o concluzie" : ""}. Clicuri: ${percent(m.clickRate)}`} />
                            ))
                            : sends.map((s) => (
                                <Bar key={s.id} label={s.label} value={s.openRate} faint={s.pending}
                                    detail={`${s.opened} din ${s.delivered} au deschis, ${s.clicked} au dat clic${s.pending ? ". Trimis recent, cifrele mai cresc" : ""}`} />
                            ))}
                    </ul>
                    <p className="wn-hint">Ora Bruxelles-ului. Fără corectări, teste și trimiteri doar către abonații noi. Trimiterile din ultimele două zile nu intră în medii. Deschiderile sunt o estimare, iar conținutul săptămânii contează și el.</p>
                    {data.missing > 0 && <p className="wn-hint">{data.missing === 1 ? "O trimitere veche nu a putut fi citită" : `${data.missing} trimiteri vechi nu au putut fi citite`} acum.</p>}
                </>
            )}
        </section>
    );
}
