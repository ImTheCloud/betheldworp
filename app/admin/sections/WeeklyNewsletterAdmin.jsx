"use client";

// Newsletter de la semaine : aperçu généré à partir du programme et des
// événements, envoi en un appui depuis le téléphone.
//
// Ce qui part est toujours l'aperçu affiché : le serveur regénère le mail et
// refuse l'envoi si son empreinte (previewHash) n'est pas celle de l'aperçu. Le brouillon
// (message, événement en tête, photo, objet) est gardé dans newsletter_issues/{semaine}
// pour être retrouvé sur un autre appareil.

import "./WeeklyNewsletterAdmin.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../../lib/Firebase";
import SendTimes from "./SendTimes";
import { adminAuthHeaders } from "../utils/churchHelpers";
import { addDaysUTC, defaultNewsletterWeekKey, mondayOfWeekKey, weekKeyOf } from "../../lib/weekProgram";

const MONTHS = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];

const EMPTY_DRAFT = { message: "", headlineKey: "", subject: "", preheader: "", verse: "", image: "" };

const draftRef = (weekKey) => doc(db, "newsletter_issues", weekKey);

function weekFromUrl() {
    if (typeof window === "undefined") return null;
    const w = new URLSearchParams(window.location.search).get("week");
    return w && mondayOfWeekKey(w) ? w.toUpperCase() : null;
}

function shiftWeek(weekKey, delta) {
    const monday = mondayOfWeekKey(weekKey);
    return monday ? weekKeyOf(addDaysUTC(monday, delta * 7)) : weekKey;
}

function formatDateTime(value) {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

async function postJson(url, body) {
    const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...(await adminAuthHeaders()) },
        body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.ok !== false, status: res.status, data };
}

// Le mode sombre de l'e-mail dépend du téléphone du lecteur, pas de celui de
// l'admin. Pour montrer chaque version quel que soit le réglage de l'appareil,
// les règles « prefers-color-scheme: dark » sont forcées ou neutralisées.
function withScheme(html, dark) {
    return html.replace("@media (prefers-color-scheme: dark){", dark ? "@media all{" : "@media not all{");
}

const ERRORS = {
    sending_disabled: "Trimiterea este dezactivată pe acest server (doar site-ul publicat poate trimite).",
    count_changed: "Numărul de destinatari s-a schimbat între timp. Verifică din nou și confirmă.",
    already_sending: "O trimitere pentru această săptămână este deja în curs.",
    nothing_to_correct: "Newsletter-ul acestei săptămâni nu a fost trimis încă, deci nu este nimic de corectat.",
    nobody_to_send: "Toți abonații au primit deja newsletter-ul acestei săptămâni.",
    content_changed: "Programul sau evenimentele s-au schimbat între timp. Previzualizarea a fost actualizată: verifică și confirmă din nou.",
    send_unknown: "Brevo nu a confirmat trimiterea. Este posibil să fi plecat: verifică în Brevo la Campanii înainte de orice altă încercare.",
    brevo_failed: "Brevo a refuzat trimiterea. Nimic nu a plecat.",
    no_test_email: "Nu există o adresă pentru test.",
    unauthorized: "Sesiunea a expirat. Reconectează-te.",
};

// Un envoi : confié à Brevo, en cours, terminé (avec les chiffres) ou arrêté.
function SendLine({ send, at, showNumber, correction }) {
    const { delivery, count, number } = send;
    const who = <><b>{plural(count, "abonat", "abonați")}</b>{showNumber ? ` (#${number}${correction ? ", corectare" : ""})` : ""}</>;
    if (delivery?.state === "sending") {
        return (
            <p className="wn-status">
                <span className="wn-dot wn-dot--todo" />Se trimite la {who}{at ? `, pornit ${formatDateTime(at)}` : ""}. Poate dura un sfert de oră, nu trimite din nou.
            </p>
        );
    }
    if (delivery?.state === "stopped") {
        return <p className="wn-error">Trimiterea la {who} a fost oprită în Brevo. Verifică acolo campania.</p>;
    }
    if (!delivery) {
        // Une liste d'envoi existe, mais Brevo ne dit pas ce qu'est devenue la campagne.
        return <p className="wn-warn">Trimitere pregătită pentru {who}{at ? `, ${formatDateTime(at)}` : ""}, fără confirmare de la Brevo. Verifică acolo la Campanii.</p>;
    }
    return (
        <>
            <p className="wn-status"><span className="wn-dot wn-dot--done" />Trimis{at ? ` ${formatDateTime(at)}` : ""} la {who}.</p>
            {delivery.delivered > 0 && <Results delivery={delivery} />}
        </>
    );
}

function Results({ delivery }) {
    const { delivered, bounced, opened, clicked, unsubscribed } = delivery;
    const percent = (n) => `${Math.round((n / delivered) * 100)}%`;
    const tiles = [
        ["Livrate", delivered, bounced ? `${bounced} ${bounced === 1 ? "respins" : "respinse"}` : "niciunul respins"],
        ["Deschise", opened, percent(opened)],
        ["Au dat clic", clicked, percent(clicked)],
        ["Dezabonați", unsubscribed, ""],
    ];
    return (
        <>
            <dl className="wn-results">
                {tiles.map(([label, value, detail]) => (
                    <div key={label} className="wn-result">
                        <dt>{label}</dt>
                        <dd>{value}{detail && <span>{detail}</span>}</dd>
                    </div>
                ))}
            </dl>
            <p className="wn-hint">Deschiderile sunt o estimare: unele telefoane deschid emailul singure, altele ascund deschiderea.</p>
        </>
    );
}

// La photo du haut. Automatique : celle de l'événement principal, ou l'église
// vue du ciel quand la semaine n'a pas d'événement.
function HeroPicker({ value, onChange }) {
    const [open, setOpen] = useState(false);
    const [images, setImages] = useState(null);

    const toggle = async () => {
        setOpen((v) => !v);
        if (images) return;
        try {
            const res = await fetch("/api/list-event-images");
            const list = await res.json();
            setImages(Array.isArray(list) ? list : []);
        } catch {
            setImages([]);
        }
    };

    return (
        <div className="wn-label">
            Fotografia de sus
            <div className="wn-photoBar">
                <span>{value ? "Aleasă de tine" : "Automată"}</span>
                {value && <button type="button" className="wn-link" onClick={() => onChange("")}>Revino la automată</button>}
                <button type="button" className="wn-link" aria-expanded={open} onClick={toggle}>{open ? "Închide" : "Alege alta"}</button>
            </div>
            {open && (
                <div className="wn-photos">
                    {!images && <span className="wn-muted">Se încarcă…</span>}
                    {images?.length === 0 && <span className="wn-muted">Nicio imagine disponibilă.</span>}
                    {images?.map((name) => {
                        const path = `/images/events/${name}`;
                        return (
                            <button key={name} type="button" className={`wn-photo${value === path ? " is-on" : ""}`} aria-pressed={value === path} aria-label={name.replace(/\.\w+$/, "")} onClick={() => onChange(path)}>
                                {/* Vignette de 256 px : les originaux pèsent jusqu'à 3,5 Mo. */}
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`/_next/image?url=${encodeURIComponent(path)}&w=256&q=75`} alt="" loading="lazy" />
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export default function WeeklyNewsletterAdmin({ onDirtyChange }) {
    const [weekKey, setWeekKey] = useState(() => weekFromUrl() || defaultNewsletterWeekKey());
    const [draft, setDraft] = useState(EMPTY_DRAFT);
    // Semaine dont le brouillon est chargé : tant que ce n'est pas celle qui est
    // affichée, rien n'est généré, enregistré ni envoyé.
    const [draftWeek, setDraftWeek] = useState("");
    const draftLoaded = draftWeek === weekKey;
    const [saveState, setSaveState] = useState("");
    const [preview, setPreview] = useState(null);
    const [previewError, setPreviewError] = useState("");
    const [loadingPreview, setLoadingPreview] = useState(true);
    const [statusData, setStatus] = useState(null);
    const [statusError, setStatusError] = useState("");
    // Aperçu en mode sombre par défaut : c'est le réglage de la plupart des téléphones.
    const [dark, setDark] = useState(true);
    // Presque tous les abonnés lisent sur leur téléphone.
    const [phone, setPhone] = useState(true);
    const [busy, setBusy] = useState("");
    const [toast, setToast] = useState(null);
    const [confirm, setConfirm] = useState(false);
    // E-mail de correction en préparation : { week, note }. Jamais enregistré, pour
    // qu'un envoi ordinaire ne parte pas en correction par oubli.
    const [correctionDraft, setCorrectionDraft] = useState(null);
    const correcting = correctionDraft?.week === weekKey;
    const correctionNote = correcting ? correctionDraft.note : "";
    const [showDetails, setShowDetails] = useState(false);
    const iframeRef = useRef(null);
    const [frameHeight, setFrameHeight] = useState(900);

    // Une réponse lente pour une autre semaine ne s'affiche jamais.
    const status = statusData?.weekKey === weekKey ? statusData : null;
    const sends = status?.sends || [];

    // Ceux à qui partirait l'e-mail affiché.
    const recipients = (correcting ? status?.correctionRecipients : status?.recipients) ?? 0;

    useEffect(() => { onDirtyChange?.(false); }, [onDirtyChange]);

    // Garder la semaine dans l'adresse : le lien de la notification du
    // dimanche (…/admin?week=2026-W48#weekly) ouvre directement la bonne.
    useEffect(() => {
        const url = new URL(window.location.href);
        url.searchParams.set("week", weekKey);
        window.history.replaceState(null, "", url.toString());
    }, [weekKey]);

    // ── Brouillon de la semaine ──
    useEffect(() => {
        let alive = true;
        getDoc(draftRef(weekKey))
            .then((snap) => {
                if (!alive) return;
                const d = snap.exists() ? snap.data() : {};
                setDraft({
                    message: d.message || "",
                    headlineKey: d.headlineKey || "",
                    subject: d.subject || "",
                    preheader: d.preheader || "",
                    verse: d.verse || "",
                    image: d.image || "",
                });
                setSaveState("");
            })
            .catch((e) => {
                console.error("newsletter_issues read failed:", e);
                if (!alive) return;
                setDraft(EMPTY_DRAFT);
                // Ne pas écraser un brouillon qu'on n'a pas pu lire.
                setSaveState("unreadable");
            })
            .finally(() => alive && setDraftWeek(weekKey));
        return () => { alive = false; };
    }, [weekKey]);

    // Enregistré après une courte pause, ou tout de suite si l'on change de
    // semaine ou d'écran : la dernière phrase tapée n'est jamais perdue.
    const pendingSave = useRef(null);
    const saveTimer = useRef(null);
    const flushDraft = useCallback(async () => {
        clearTimeout(saveTimer.current);
        const pending = pendingSave.current;
        if (!pending) return;
        pendingSave.current = null;
        try {
            await setDoc(draftRef(pending.weekKey), { ...pending.draft, weekKey: pending.weekKey, updatedAt: serverTimestamp() }, { merge: true });
            if (!pendingSave.current) setSaveState("saved");
        } catch (e) {
            console.error("draft save failed:", e);
            setSaveState("error");
        }
    }, []);
    const updateDraft = (field, value) => {
        if (!draftLoaded) return;
        const next = { ...draft, [field]: value };
        setDraft(next);
        if (saveState === "unreadable") return;
        pendingSave.current = { weekKey, draft: next };
        setSaveState("saving");
        clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(flushDraft, 700);
    };
    useEffect(() => () => { flushDraft(); }, [weekKey, flushDraft]);

    const options = useMemo(() => ({ week: weekKey, ...draft, ...(correcting ? { correction: true, correctionNote } : {}) }), [weekKey, draft, correcting, correctionNote]);
    const [previewOptions, setPreviewOptions] = useState(null);
    const [previewRun, setPreviewRun] = useState(0);
    // L'aperçu affiché correspond exactement à la semaine et aux réglages.
    const previewReady = draftLoaded && !!preview && previewOptions === options && !previewError;

    // ── Aperçu (regénéré après chaque modification) ──
    const previewSeq = useRef(0);
    useEffect(() => {
        if (!draftLoaded) return;
        const seq = ++previewSeq.current;
        setLoadingPreview(true);
        const timer = setTimeout(async () => {
            try {
                const { ok, data, status: code } = await postJson("/api/newsletter/weekly/preview", options);
                if (seq !== previewSeq.current) return;
                if (!ok) {
                    setPreviewError(ERRORS[data.error] || `Eroare la generare (${data.error || code}).`);
                    return;
                }
                setPreview(data);
                setPreviewOptions(options);
                setPreviewError("");
            } catch {
                if (seq === previewSeq.current) setPreviewError("Eroare de rețea.");
            } finally {
                if (seq === previewSeq.current) setLoadingPreview(false);
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [options, draftLoaded, previewRun]);

    // ── Destinataires et envois déjà faits ──
    const loadStatus = useCallback(async () => {
        setStatusError("");
        try {
            const { ok, data, status: code } = await postJson("/api/newsletter/weekly/status", { week: weekKey });
            if (!ok) {
                setStatusError(ERRORS[data.error] || `Starea nu a putut fi citită (${data.error || code}).`);
                return null;
            }
            setStatus(data);
            return data;
        } catch {
            setStatusError("Eroare de rețea.");
            return null;
        }
    }, [weekKey]);

    useEffect(() => {
        let alive = true;
        // Ancienne semaine effacée tout de suite : jamais de chiffre d'une autre semaine.
        Promise.resolve().then(() => alive && setStatus(null));
        loadStatus();
        return () => { alive = false; };
    }, [loadStatus]);

    const frameDoc = useMemo(() => {
        if (!preview?.html) return "";
        return withScheme(preview.html, dark);
    }, [preview, dark]);

    const onFrameLoad = () => {
        try {
            const h = iframeRef.current?.contentDocument?.documentElement?.scrollHeight;
            if (h) setFrameHeight(h + 8);
        } catch {
            // ignore
        }
    };

    const toastTimer = useRef(null);
    const showToast = (kind, text) => {
        setToast({ kind, text });
        clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast(null), 9000);
    };
    useEffect(() => () => clearTimeout(toastTimer.current), []);

    useEffect(() => {
        if (!confirm) return;
        const onKey = (e) => { if (e.key === "Escape" && busy !== "send") setConfirm(false); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [confirm, busy]);

    const sendTest = async () => {
        if (busy) return;
        setBusy("test");
        try {
            const { ok, data } = await postJson("/api/newsletter/weekly/test", options);
            if (ok) showToast("ok", `Test trimis la ${data.to}.`);
            else showToast("error", ERRORS[data.error] || `Testul nu a plecat (${data.error}).`);
        } catch {
            showToast("error", "Eroare de rețea. Testul nu a plecat.");
        } finally {
            setBusy("");
        }
    };

    const openConfirm = async () => {
        if (busy || !previewReady) return;
        setBusy("check");
        const fresh = await loadStatus();
        setBusy("");
        if (fresh && (correcting ? fresh.correctionRecipients : fresh.recipients) > 0) setConfirm(true);
    };

    const sendNow = async () => {
        if (busy || !status || !previewReady) return;
        setBusy("send");
        try {
            const { ok, data } = await postJson("/api/newsletter/weekly/send", {
                ...options,
                confirm: true,
                expectedCount: recipients,
                expectedSends: sends.length,
                expectedHash: preview.previewHash,
            });
            setConfirm(false);
            if (ok) setCorrectionDraft(null);
            if (data.error === "content_changed") setPreviewRun((n) => n + 1);
            if (ok) showToast("ok", `Predat lui Brevo pentru ${plural(data.count, "abonat", "abonați")}. Trimiterea poate dura un sfert de oră.${data.failed?.length ? ` Neadăugați de Brevo: ${data.failed.join(", ")}.` : ""}`);
            else showToast("error", ERRORS[data.error] || `Nimic nu a plecat (${data.error}).`);
        } catch {
            showToast("error", "Eroare de rețea. Verifică starea înainte de a reîncerca.");
        } finally {
            setBusy("");
            loadStatus();
        }
    };

    // Brevo met jusqu'à un quart d'heure : l'état se relit tout seul pendant l'envoi.
    const sending = sends.some((s) => s.delivery?.state === "sending");
    useEffect(() => {
        if (!sending) return;
        const timer = setInterval(loadStatus, 45000);
        return () => clearInterval(timer);
    }, [sending, loadStatus]);

    const monday = mondayOfWeekKey(weekKey);
    const weekLabel = preview?.weekKey === weekKey ? `${preview.range} ${preview.year}` : (monday ? `Săptămâna ${weekKey.slice(-2)}` : weekKey);
    const history = status?.history || [];
    const lastHash = status?.referenceHash || "";
    const changedSinceSend = sends.length > 0 && preview?.contentHash && lastHash && lastHash !== preview.contentHash;
    const isLate = sends.length > 0 && !correcting;
    const newRecipients = status?.recipients ?? 0;

    // La pastille dit ce qui s'est vraiment passé chez Brevo. « de trimis »
    // seulement pour la semaine à envoyer, rien tant que l'état n'est pas lu.
    const stopped = sends.some((s) => s.delivery?.state === "stopped");
    const [chipKind, chipText] = !status
        ? []
        : stopped ? ["stopped", "oprit"]
            : sending ? ["sending", "se trimite"]
                : sends.length > 0 ? ["done", "trimis"]
                    : weekKey === defaultNewsletterWeekKey() ? ["todo", "de trimis"] : [];
    const weekChip = chipKind ? <span className={`wn-chip wn-chip--${chipKind}`}>{chipText}</span> : null;

    const sendLabel = !status
        ? "Trimite newsletter-ul"
        : correcting
            ? `Trimite corectarea la ${recipients}`
        : recipients === 0
            ? (sending ? "Se trimite…" : stopped ? "Trimitere oprită" : isLate ? "Toți au primit-o" : "Niciun destinatar")
            : isLate
                ? `Trimite celor ${recipients} noi`
                : "Trimite newsletter-ul";

    const saveLabel = {
        saving: "Se salvează…",
        saved: "Salvat",
        error: "Nesalvat. Verifică conexiunea și modifică din nou.",
        unreadable: "Ciorna nu a putut fi citită, modificările nu se salvează. Reîncarcă pagina.",
    }[saveState];

    return (
        <div className="wn-page">
            <div className="wn-side">
            <header className="wn-head">
                <h2 className="wn-title">Newsletter săptămânal</h2>
                <div className="wn-week">
                    <button type="button" className="wn-weekBtn" onClick={() => setWeekKey((w) => shiftWeek(w, -1))} aria-label="Săptămâna precedentă">‹</button>
                    <div className="wn-weekText">
                        <div className="wn-weekRange">{weekLabel}</div>
                        <div className="wn-weekKey">{weekKey}{weekChip}</div>
                    </div>
                    <button type="button" className="wn-weekBtn" onClick={() => setWeekKey((w) => shiftWeek(w, 1))} aria-label="Săptămâna următoare">›</button>
                </div>
            </header>

            {/* ── État ── */}
            <section className="wn-card" aria-live="polite">
                {statusError ? (
                    <p className="wn-error">{statusError}</p>
                ) : !status ? (
                    <p className="wn-muted">Se verifică abonații…</p>
                ) : (
                    <>
                        {sends.length === 0 ? (
                            <p className="wn-status"><span className="wn-dot wn-dot--todo" />Netrimis încă. Ar pleca la <b>{plural(recipients, "abonat", "abonați")}</b>.</p>
                        ) : (
                            <>
                                {sends.map((s) => {
                                    const h = history.find((x) => x.listId === s.listId);
                                    return <SendLine key={s.listId} send={s} at={h?.at} correction={h?.kind === "correction"} showNumber={sends.length > 1} />;
                                })}
                                {newRecipients > 0 ? (
                                    <p className="wn-status">
                                        <span className="wn-dot wn-dot--todo" />
                                        <b>{plural(newRecipients, "abonat nou nu a", "abonați noi nu au")}</b> primit-o încă
                                        {status.recipientEmails?.length > 0 && status.recipientEmails.length <= 3 ? (
                                            <>: <b>{status.recipientEmails.join(", ")}</b></>
                                        ) : ""}.
                                    </p>
                                ) : !sending && !stopped ? (
                                    <p className="wn-status"><span className="wn-dot wn-dot--done" />A plecat către toți abonații activi.</p>
                                ) : null}
                                {changedSinceSend && (
                                    <p className="wn-warn">Programul s-a schimbat de la trimitere. Cei care au primit newsletter-ul au încă versiunea veche: trimite o corectare ca să afle toți.</p>
                                )}
                                {!correcting && (
                                    <button type="button" className="wn-btn wn-btn--ghost wn-btn--wide" onClick={() => setCorrectionDraft({ week: weekKey, note: "" })} disabled={!!busy}>
                                        Pregătește o corectare
                                    </button>
                                )}
                            </>
                        )}
                        {status.blocked.length > 0 && (
                            <p className="wn-muted">{status.blocked.length === 1 ? "O adresă blocată de Brevo nu primește nimic" : `${status.blocked.length} adrese blocate de Brevo nu primesc nimic`}: {status.blocked.join(", ")}.</p>
                        )}
                        {(status.missingInBrevo.length > 0 || status.onlyInBrevo.length > 0) && (
                            <button type="button" className="wn-link" onClick={() => setShowDetails((v) => !v)}>
                                {showDetails ? "Ascunde detaliile" : "Detalii despre abonați"}
                            </button>
                        )}
                        {showDetails && (
                            <div className="wn-details">
                                {status.missingInBrevo.length > 0 && <p><b>Lipsesc din Brevo, vor fi adăugați la trimitere ({status.missingInBrevo.length}):</b> {status.missingInBrevo.join(", ")}</p>}
                                {status.onlyInBrevo.length > 0 && <p><b>În Brevo dar nu activi pe site, nu primesc nimic ({status.onlyInBrevo.length}):</b> {status.onlyInBrevo.join(", ")}</p>}
                            </div>
                        )}
                        {!status.sendingAllowed && (
                            <p className="wn-info">Mod de test: de pe acest server nu pleacă niciun email, nici testul. Trimiterea funcționează doar pe www.betheldworp.be.</p>
                        )}
                    </>
                )}
            </section>

            {correcting && (
                <section className="wn-card wn-card--warn">
                    <h3 className="wn-subtitle">Email de corectare</h3>
                    <p className="wn-warnLine">Același newsletter, cu programul actualizat și un chenar „Corectare importantă” sus. Pleacă la toți abonații, inclusiv la cei care l-au primit deja.</p>
                    {previewReady && !preview.correctionDays && (
                        <p className="wn-error">{preview.correctionDays === 0
                            ? "Programul este același ca în emailul trimis. Verifică dacă schimbarea este salvată pe site sau scrie mai jos ce s-a schimbat."
                            : "Nu am putut compara cu emailul trimis. Scrie mai jos ce s-a schimbat."}</p>
                    )}
                    <label className="wn-label">
                        Explicație <span className="wn-optional">opțional, zilele schimbate apar automat</span>
                        <textarea
                            className="wn-input wn-textarea"
                            rows={3}
                            value={correctionNote}
                            onChange={(e) => setCorrectionDraft({ week: weekKey, note: e.target.value })}
                        />
                    </label>
                    <button type="button" className="wn-link" onClick={() => setCorrectionDraft(null)} disabled={!!busy}>Renunță la corectare</button>
                </section>
            )}

            {preview?.warnings?.length > 0 && (
                <section className="wn-card wn-card--warn">
                    {preview.warnings.map((w) => <p key={w} className="wn-warnLine">{w}</p>)}
                </section>
            )}

            {/* ── Réglages ── */}
            <section className="wn-card wn-fields" aria-busy={!draftLoaded}>
                <div className="wn-fieldsHead">
                    <h3 className="wn-subtitle">Conținut</h3>
                    {saveLabel && <span className={`wn-save wn-save--${saveState}`} role="status">{saveLabel}</span>}
                </div>
                {preview?.headlineOptions?.length > 0 && (
                    <label className="wn-label">
                        Evenimentul principal
                        <select className="wn-input" value={draft.headlineKey || preview.headlineKey} onChange={(e) => updateDraft("headlineKey", e.target.value)}>
                            {preview.headlineOptions.map((o) => (
                                <option key={o.key} value={o.key}>{o.title}{o.hasImage ? "" : " (fără imagine)"}</option>
                            ))}
                            <option value="none">Niciunul (săptămână obișnuită)</option>
                        </select>
                    </label>
                )}
                <HeroPicker value={draft.image} onChange={(v) => updateDraft("image", v)} />
                <label className="wn-label">
                    Versetul lunii
                    <select className="wn-input" value={draft.verse || "auto"} onChange={(e) => updateDraft("verse", e.target.value === "auto" ? "" : e.target.value)}>
                        <option value="auto">Automat: doar când versetul s-a schimbat{preview ? (preview.verseShown ? " (afișat acum)" : " (nu e afișat acum)") : ""}</option>
                        <option value="show">Afișează versetul</option>
                        <option value="hide">Nu afișa versetul</option>
                    </select>
                </label>
                <label className="wn-label">
                    Mesajul săptămânii <span className="wn-optional">opțional</span>
                    <textarea
                        className="wn-input wn-textarea"
                        rows={4}
                        value={draft.message}
                        placeholder="Un anunț scurt, afișat sub textul de început. Lasă gol dacă nu e nevoie."
                        onChange={(e) => updateDraft("message", e.target.value)}
                    />
                </label>
                <label className="wn-label">
                    Subiect <span className="wn-optional">primele 40 de caractere se văd pe orice telefon</span>
                    <input
                        className="wn-input"
                        value={draft.subject}
                        placeholder={preview?.subject || ""}
                        onChange={(e) => updateDraft("subject", e.target.value)}
                    />
                </label>
                <label className="wn-label">
                    Text de previzualizare <span className="wn-optional">vizibil în lista de emailuri</span>
                    <input
                        className="wn-input"
                        value={draft.preheader}
                        placeholder={preview?.preheader || ""}
                        onChange={(e) => updateDraft("preheader", e.target.value)}
                    />
                </label>
            </section>

            <SendTimes />
            </div>

            {/* ── Aperçu ── */}
            <section className="wn-previewWrap">
                <div className="wn-previewBar">
                    <span className="wn-previewTitle">Previzualizare {loadingPreview && <span className="wn-spinner" aria-label="Se generează" />}</span>
                    <div className="wn-toggle wn-toggle--device" role="group" aria-label="Dispozitiv">
                        <button type="button" className={phone ? "is-on" : ""} onClick={() => setPhone(true)}>Telefon</button>
                        <button type="button" className={!phone ? "is-on" : ""} onClick={() => setPhone(false)}>Calculator</button>
                    </div>
                    <div className="wn-toggle" role="group" aria-label="Mod de afișare">
                        <button type="button" className={!dark ? "is-on" : ""} onClick={() => setDark(false)}>Luminos</button>
                        <button type="button" className={dark ? "is-on" : ""} onClick={() => setDark(true)}>Întunecat</button>
                    </div>
                </div>
                {preview && (
                    <div className="wn-inbox" aria-label="Cum apare în lista de emailuri">
                        <div className="wn-inboxFrom">Bethel Dworp</div>
                        <div className="wn-inboxSubject">{preview.subject}</div>
                        <div className="wn-inboxPre">{preview.preheader}</div>
                    </div>
                )}
                {previewError && <p className="wn-error">{previewError}</p>}
                {frameDoc && (
                    <iframe
                        // Rechargé au changement de largeur : sa hauteur se remesure.
                        key={phone ? "phone" : "desktop"}
                        ref={iframeRef}
                        className={`wn-frame${phone ? " wn-frame--phone" : ""}`}
                        title="Previzualizarea newsletter-ului"
                        srcDoc={frameDoc}
                        sandbox="allow-same-origin"
                        onLoad={onFrameLoad}
                        style={{ height: frameHeight, background: dark ? "#141414" : "#fff" }}
                    />
                )}
            </section>

            {/* ── Actions, toujours à portée de pouce ── */}
            <div className="wn-actions">
                {status?.testEmail && <p className="wn-actionsNote">Testul merge doar la {status.testEmail}</p>}
                <button type="button" className="wn-btn wn-btn--ghost" onClick={sendTest} disabled={!!busy || !previewReady}>
                    {busy === "test" ? "Se trimite…" : "Trimite test"}
                </button>
                <button type="button" className="wn-btn wn-btn--primary" onClick={openConfirm} disabled={!!busy || !previewReady || !status || recipients === 0}>
                    {busy === "check" ? "Se verifică…" : !previewReady && !previewError ? "Se pregătește…" : sendLabel}
                </button>
            </div>

            {toast && <div className={`wn-toast wn-toast--${toast.kind}`} role="status">{toast.text}</div>}

            {confirm && status && preview && (
                <div className="adminModalOverlay" onClick={() => busy !== "send" && setConfirm(false)}>
                    <div className="adminConfirmModal wn-confirm" role="dialog" aria-modal="true" aria-labelledby="wn-confirm-title" onClick={(e) => e.stopPropagation()}>
                        <div className="adminModalHeader">
                            <h3 id="wn-confirm-title" className="adminModalTitle">{correcting ? "Trimite corectarea tuturor?" : isLate ? "Trimite exclusiv abonaților noi?" : "Trimite newsletter-ul?"}</h3>
                        </div>
                        <div className="adminModalBody">
                            <dl className="wn-dl">
                                <dt>Subiect</dt><dd>{preview.subject}</dd>
                                <dt>Listă Brevo</dt>
                                <dd>
                                    <b>{correcting ? status.correctionListName : status.listName}</b>
                                    <span className="wn-muted" style={{ display: "block", fontSize: "12px", marginTop: "2px" }}>
                                        {isLate
                                            ? "Listă dedicată creată automat în Brevo, conținând exclusiv abonații noi."
                                            : "Listă creată automat în Brevo pentru această trimitere."}
                                    </span>
                                </dd>
                                <dt>Destinatari</dt>
                                <dd>
                                    <b>{plural(recipients, "abonat", "abonați")}</b>
                                    {correcting && <span className="wn-muted" style={{ display: "block", fontSize: "12px", marginTop: "3px" }}>Toți abonații activi, inclusiv cei care au primit deja prima versiune.</span>}
                                    {isLate ? (
                                        <>
                                            <span style={{ display: "block", color: "#16a34a", fontWeight: "700", marginTop: "3px" }}>
                                                Doar cei noi ({status.recipientEmails?.length > 0 && status.recipientEmails.length <= 3 ? status.recipientEmails.join(", ") : plural(status.recipients, "adresă nouă", "adrese noi")})
                                            </span>
                                            <span className="wn-muted" style={{ display: "block", fontSize: "12px", marginTop: "3px" }}>
                                                Cei {status.alreadyReceived} care au primit-o deja sunt excluși automat (nu o vor primi din nou).
                                            </span>
                                        </>
                                    ) : null}
                                </dd>
                                <dt>Expeditor</dt><dd>Bethel Dworp &lt;info@betheldworp.be&gt;</dd>
                            </dl>
                            <p className="wn-muted">Trimiterea pleacă imediat prin Brevo și nu poate fi anulată.</p>
                        </div>
                        <div className="adminModalFooter">
                            <button type="button" autoFocus className="adminModalBtn adminModalBtn--cancel" onClick={() => setConfirm(false)} disabled={busy === "send"}>Anulează</button>
                            <button type="button" className="adminModalBtn adminModalBtn--primary" onClick={sendNow} disabled={busy === "send"}>
                                {busy === "send" ? "Se trimite…" : isLate ? `Trimite la cei ${recipients} noi` : `Trimite la ${recipients}`}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
