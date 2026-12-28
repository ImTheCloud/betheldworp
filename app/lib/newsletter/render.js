// Rendu HTML de la newsletter hebdomadaire, SERVEUR UNIQUEMENT.
//
// Reprend le balisage de la dernière newsletter faite à la main
// (Newsletter template/newsletter_2026-11-16.html) : tableaux, styles en
// ligne, palette sombre fournie, et les règles de .agents/skills/newsletter-bethel :
// nom du jour en entier, aucun séparateur, image une seule fois,
// texte de l'événement repris tel que l'admin l'a écrit.
//
// Mobile d'abord : 99 % des lecteurs ouvrent le mail sur un téléphone. Les
// tailles de base sont celles du téléphone, la media query ne réduit jamais
// le texte.

import crypto from "node:crypto";
import { DAY_NAMES, SITE, SPECIAL_PROGRAM, dayMonth } from "./weekData";

const BLUE = "#0f4c8a";

/** Empreinte courte d'un verset, pour savoir s'il a déjà été envoyé. */
export function verseKeyOf(verse) {
    const text = String(verse?.text || "").trim();
    if (!text) return "";
    return crypto.createHash("sha256").update(`${String(verse.reference || "").trim()}\n${text}`).digest("hex").slice(0, 16);
}

export function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// « 20:00-21:30 » → « 20&zwnj;:00 la 21&zwnj;:30 » : le zwnj empêche iOS et
// Gmail de transformer l'heure en lien bleu.
function timeHtml(label) {
    const parts = String(label || "").split(/\s*[-–—]\s*/).map((x) => escapeHtml(x.trim()).replace(/(\d{1,2}):(\d{2})/, "$1&zwnj;:$2"));
    return parts.join(" la ");
}

function timesHtml(labels) {
    // Une plage ne se coupe pas : la ligne casse avant « și », pas dans l'heure.
    return (labels || []).map((l, i) => `<span style="white-space:nowrap;">${i ? "și " : ""}${timeHtml(l)}</span>`).join(" ");
}

// Formule de salutation officielle (novembre 2026), la même que dans le texte
// des événements sur le site.
export const GREETING = "Pacea Domnului, dragi frați și surori,";

const INTRO = "Mai jos găsiți programul bisericii pentru săptămâna care urmează, cu toate zilele și orele de întâlnire. Să rămânem aproape de Domnul și unii de alții în rugăciune, părtășie și închinare.";
const INTRO_DETAILS = "Detaliile despre evenimente le găsiți mai jos în acest e-mail, după program.";
const INTRO_END = "Vă așteptăm cu drag să fim împreună în Casa Domnului!";

// Une adresse web écrite dans un texte devient un lien ; la ponctuation qui la
// suit n'en fait pas partie. S'applique au texte déjà échappé.
function linkify(html) {
    return html.replace(/https?:\/\/[^\s<]+/g, (match) => {
        const url = match.replace(/(?:[.,;:!?)]|&quot;|&#39;)+$/, "");
        return `<a class="t-accent" href="${url}" style="color:${BLUE};font-weight:700;overflow-wrap:anywhere;">${url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a>${match.slice(url.length)}`;
    });
}

const inline = (text) => linkify(escapeHtml(text));

/**
 * Paragraphes d'un texte libre : ligne vide = nouveau paragraphe, retour
 * simple = <br>. Les lignes « - … » en fin de bloc deviennent une liste.
 */
function paragraphs(text) {
    return String(text || "")
        .replace(/\r\n?/g, "\n")
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => {
            const lines = p.split("\n");
            let n = 0;
            while (n < lines.length && /^\s*-\s+/.test(lines[lines.length - 1 - n])) n++;
            if (!n) return inline(p).replace(/\n/g, "<br />");
            const intro = lines.slice(0, lines.length - n).join("\n").trim();
            const items = lines.slice(lines.length - n).map((l) =>
                `<li style="margin:2px 0;">${inline(l.replace(/^\s*-\s+/, ""))}</li>`).join("");
            return `${intro ? inline(intro).replace(/\n/g, "<br />") : ""}<ul style="margin:${intro ? 4 : 0}px 0 0;padding-left:22px;">${items}</ul>`;
        });
}

// La newsletter salue déjà : la salutation par laquelle commence le texte de
// l'événement (« Pacea Domnului, dragi frați și surori, », ou l'ancienne
// « Pacea Domnului, ») ferait doublon.
function stripGreeting(text) {
    return String(text || "").replace(/^\s*pacea domnului[^\n]*\n/i, "");
}

// ── Programme de la semaine ──
// Un cadre par jour, relié aux autres par une ligne du temps (maquette 10, choisie
// le 27 déc 2026) : un point et le jour sur un bandeau gris clair, ses programmes
// dessous. La boîte par programme, les bandeaux de couleur pleine et l'agenda sans
// cadre ont été essayés avant.
//
// Mot après l'heure, les mêmes que sur le site :
//   Anulat           annulé
//   Mutat            remplace l'activité habituelle à la même heure, venu d'un autre jour
//   Modificat        changé sur place, en disant quoi : « Oră modificată »,
//                    « Program modificat » ou « Oră și program modificate »
//   Program special  programme en plus du programme habituel (« Adăugat » seul
//                    ne disait pas ce qui était ajouté, choix du 22 nov 2026)
//   Anunț            événement, invité ou annonce (ex. la chorale partie à Graz)
const STATUS_WORDS = {
    moved: "Mutat",
    changed: "Modificat",
    extra: "Program special",
    event: "Anunț",
    cancelled: "Anulat",
    movedFrom: "Anulat",
};

// Couleurs par nature de changement, en clair puis en mode sombre. Les textes
// clairs sont assez foncés pour que Gmail, qui inverse lui-même les couleurs sans
// lire nos règles, les éclaircisse : l'ancien rouge y restait presque illisible.
const KINDS = {
    n: { text: "#111111", darkText: "#ffffff" }, // programme habituel
    s: { text: "#15803d", darkText: "#7fcf9c" }, // vert : programme ajouté
    e: { text: "#1d5fae", darkText: "#93c5fd" }, // bleu : événement, invité, annonce
    m: { text: "#b45309", darkText: "#e5bd6a" }, // jaune : déplacé ou modifié
    c: { text: "#c62222", darkText: "#f1908a" }, // rouge : annulé (y compris le jour de départ d'un déplacement)
};

// Les mêmes règles sombres, pour les messageries à prefers-color-scheme et pour Outlook.
const calendarDarkCss = (scope) => {
    const on = (cls) => scope.map((x) => `${x}${cls}`).join(",");
    return [
        `${on(".day-edge")}{background-color:#3a3a3a !important;}`,
        `${on(".day-head")}{background-color:#262626 !important;}`,
        `${on(".day-body")}{background-color:#141414 !important;}`,
        `${on(".rail-line")}{background-color:#3e3e3e !important;}`,
        ...Object.entries(KINDS).map(([k, c]) => `${on(`.k-${k}`)}{color:${c.darkText} !important;}`),
    ].join("\n");
};

/** Le mot du changement ; une modification dit ce qui change (weekProgram.js). */
function statusWord(row) {
    return row.changedLabel || STATUS_WORDS[row.status] || "";
}

function chipKind(status) {
    if (status === "cancelled" || status === "movedFrom") return "c";
    if (status === "moved" || status === "changed") return "m";
    if (status === "normal") return "n";
    if (status === "event") return "e";
    return "s";
}

// Un programme : le titre, puis l'heure et le mot, puis la note.
export function programHtml(row, first) {
    const kind = chipKind(row.status);
    const color = KINDS[kind].text;

    // Plusieurs événements au même créneau : une ligne chacun.
    const title = [row.title, ...(row.alsoTitles || [])]
        .map((x) => `<div class="k-${kind}" style="font-size:16px;color:${color};font-weight:700;line-height:1.4;">${escapeHtml(x)}</div>`)
        .join("");
    const times = row.times.length
        ? `<span class="no-detect" style="color:inherit !important;text-decoration:none !important;">${timesHtml(row.times)}</span>`
        : "";
    const label = statusWord(row);
    const word = label
        ? `<span class="k-${kind}" style="font-weight:700;color:${color};white-space:nowrap;">${label}</span>`
        : "";
    const time = times || word
        ? `<div class="t-time" style="font-size:15px;color:#333333;line-height:1.45;padding-top:2px;">${times}${times && word ? "&nbsp;&nbsp; " : ""}${word}</div>`
        : "";
    const noteText = row.noteIsProgram ? `${PROGRAM_LABEL}${row.program}` : row.note;
    const note = noteText
        ? `<div class="t-muted" style="font-size:13px;color:#555555;padding-top:2px;line-height:1.45;">${escapeHtml(noteText)}</div>`
        : "";

    return `<div style="${first ? "" : "padding-top:14px;"}">${title}${time}${note}</div>`;
}

const TINY = "font-size:1px;line-height:1px;";

// Le trait de la ligne du temps : 2px au milieu des 12px du point. Il s'arrête au
// dernier jour.
function railCells(on) {
    const side = `<td width="5" style="width:5px;${TINY}">&nbsp;</td>`;
    return `${side}<td${on ? ' class="rail-line"' : ""} width="2" style="width:2px;${TINY}${on ? "background-color:#d4d4d4;" : ""}">&nbsp;</td>${side}`;
}

// Moitié haute ou basse du cadre d'un jour. Le contour est le fond de la case, vu
// à travers une bordure transparente : en mode sombre, Outlook sur iPhone affichait
// les bordures claires presque blanches. Pas une marge de 1px : sur PC, avec un zoom
// sous 100 %, l'arrondi l'effaçait et le cadre restait ouvert ; une bordure garde
// toujours au moins un point d'écran.
function frameCell(top, content) {
    const outer = top ? "border-bottom-width:0;border-radius:10px 10px 0 0;" : "border-top-width:0;border-radius:0 0 10px 10px;";
    const inner = top
        ? `class="day-head t-time" style="background-color:#f1f4f8;border-radius:9px 9px 0 0;padding:9px 14px;font-size:15px;line-height:1.4;color:#333333;"`
        : `class="day-body" style="background-color:#ffffff;border-radius:0 0 9px 9px;padding:11px 14px 13px;"`;
    return `<td style="padding-left:12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;"><tr><td class="day-edge" style="background-color:#d9dfe7;padding:0;border:1px solid transparent;mso-border-alt:solid #d9dfe7 .75pt;${outer}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;"><tr><td ${inner}>
${content}
</td></tr></table>
</td></tr></table>
</td>`;
}

// Un jour sans aucun créneau (pause d'été qui n'est pas affichée, par exemple)
// reste là aussi : « tous les jours sont gardés ».
//
// Le point est un caractère, noir en clair et blanc en sombre (choix du 27 déc
// 2026 : assez de couleurs dans les programmes). Dessiné en fond noir, il
// disparaîtrait dans Gmail en sombre, qui n'éclaircit que le texte ; et Outlook
// sur PC en ferait un carré.
function dayCard(day, isLast) {
    const head = `<span class="no-detect" style="color:inherit !important;text-decoration:none !important;"><b class="t-head" style="font-weight:700;color:#111111;">${escapeHtml(day.name)}</b>, ${dayMonth(day.date)}</span>`;
    const body = day.rows.length
        ? day.rows.map((row, i) => programHtml(row, i === 0)).join("\n")
        : `<div class="t-muted" style="font-size:15px;color:#555555;line-height:1.45;">Niciun program</div>`;
    const gap = isLast ? "" : `
<tr>${railCells(true)}<td height="12" style="height:12px;${TINY}">&nbsp;</td></tr>`;
    return `<tr><td class="t-head" colspan="3" width="12" valign="middle" align="center" style="width:12px;font-size:16px;line-height:16px;color:#111111;">&#9679;</td>${frameCell(true, head)}</tr>
<tr>${railCells(!isLast)}${frameCell(false, body)}</tr>${gap}`;
}

function calendarHtml(days) {
    return days.map((day, i) => dayCard(day, i === days.length - 1)).join("\n");
}

// Séparateur des sections : un gris moyen. Le gris très clair d'avant, inversé par
// le mode sombre de certaines messageries, devenait presque noir.
const RULE = "#cbd5e1";

// La suite d'un événement après le dimanche (des invités encore là lundi) :
// sous le calendrier, avec un intertitre pour ne pas la confondre avec le
// lundi de la semaine annoncée.
function sequelHtml(days) {
    if (!days?.length) return "";
    return `<tr>
<td class="px" style="padding:14px 32px 0;font-family:Arial,Helvetica,sans-serif;">
<div class="rule" style="border-top:1px solid ${RULE};padding-top:14px;">
<div class="t-accent" style="font-size:11px;font-weight:900;color:${BLUE};letter-spacing:1.5px;text-transform:uppercase;">Continuă săptămâna viitoare</div>
</div>
</td>
</tr>
<tr>
<td class="px" style="padding:4px 32px 0;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
${calendarHtml(days)}
</table>
</td>
</tr>`;
}

// ── Événements ──

const MAPS = "https://www.google.com/maps/search/?api=1&query=Alsembergsesteenweg+572B,+1653+Beersel&query_place_id=ChIJWdWyrJPPw0cRL74a9ysasVE";
const YOUTUBE = "https://www.youtube.com/@bisericapenticostalabethel7695";

// En haut et en bas de l'e-mail, strictement le même. Une semaine sans
// événement renvoie au programme : la page des événements serait vide.
const siteButton = (hasEvents) => `<a class="cta" href="${SITE}/ro#${hasEvents ? "evenimente" : "program"}" style="display:inline-block;background-color:${BLUE};color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:13px 28px;border-radius:12px;font-family:Arial,Helvetica,sans-serif;text-align:center;">${hasEvents ? "Vezi evenimentele pe site" : "Vezi programul pe site"}</a>`;

// Un appui ajoute l'événement, avec toutes ses dates de la semaine, au
// calendrier du téléphone (app/api/calendar/event).
function calendarLink(week, group) {
    const href = `${SITE}/api/calendar/event?week=${week.weekKey}&event=${encodeURIComponent(group.key)}`;
    return `<div style="padding-top:14px;"><a class="btn-line" href="${escapeHtml(href)}" style="display:inline-block;border:1px solid #93b4ef;border-radius:10px;padding:10px 16px;font-size:14px;font-weight:800;color:${BLUE};text-decoration:none;font-family:Arial,Helvetica,sans-serif;">Adaugă în calendar</a></div>`;
}

// « Serviciu Divin de dimineață » + « Serviciu Divin de seară »
// → « Serviciu Divin de dimineață și de seară ».
function joinPrograms(list) {
    const words = list.map((x) => x.split(" "));
    let n = 0;
    while (words.every((w) => n < w.length - 1 && w[n] === words[0][n])) n++;
    if (n && words[0][n - 1] === "de") n--;
    const parts = list.map((x, i) => (i ? words[i].slice(n).join(" ") : x));
    return parts.length < 2 ? parts[0] || "" : `${parts.slice(0, -1).join(", ")} și ${parts[parts.length - 1]}`;
}

// « În cadrul programului: » passait à la ligne sur téléphone (23 nov 2026).
const PROGRAM_LABEL = "Program: ";

// Le programme pendant lequel l'événement a lieu, sous sa date.
function programNote(programs = []) {
    const usual = programs.filter((p) => p !== SPECIAL_PROGRAM);
    const text = [
        usual.length ? `${PROGRAM_LABEL}${joinPrograms(usual)}` : "",
        programs.includes(SPECIAL_PROGRAM) ? SPECIAL_PROGRAM : "",
    ].filter(Boolean).join(", ");
    return text ? `<div class="t-muted" style="font-weight:400;color:#555555;line-height:1.45;padding-bottom:6px;">${escapeHtml(text)}</div>` : "";
}

function occurrenceLine(o) {
    // dayIndex 7 et plus : suite de l'événement la semaine d'après.
    const when = `${DAY_NAMES[o.dayIndex % 7]}, ${dayMonth(o.date)}`;
    const times = o.times.length
        ? `, <span class="no-detect" style="color:inherit !important;text-decoration:none !important;">${timesHtml(o.times)}</span>`
        : "";
    const until = o.untilNote ? `<br />${escapeHtml(o.untilNote)}` : "";
    return `<div>${escapeHtml(when)}${times}${until}</div>${programNote(o.programs)}`;
}

function occurrencesHtml(group) {
    const place = group.place ? `<div>${escapeHtml(group.place)}</div>` : "";
    if (group.occurrences.length === 1) return occurrenceLine(group.occurrences[0]) + place;
    // Quand l'événement a plusieurs occurrences dans la semaine, on ne répète
    // pas la liste des dates : elles sont déjà toutes détaillées dans le calendrier.
    return place;
}

// Dans l'ordre de la semaine ; à heure égale, l'événement en tête d'abord.
function chronological(groups, headline) {
    const start = (g) => {
        const m = String(g.occurrences[0].times[0] || "").match(/(\d{1,2}):(\d{2})/);
        return g.occurrences[0].dayIndex * 1440 + (m ? Number(m[1]) * 60 + Number(m[2]) : 1439);
    };
    return [...groups].sort((a, b) => (start(a) - start(b)) || (Number(b === headline) - Number(a === headline)));
}

function bodyParagraphs(list, firstPadTop = 0) {
    return list.map((p, i) =>
        `<div class="t-body" style="font-size:16px;line-height:1.65;color:#333333;${i || firstPadTop ? `padding-top:${i ? 12 : firstPadTop}px;` : ""}">${p}</div>`
    ).join("\n");
}

function imageRow(src, alt) {
    if (!src) return "";
    return `<tr>
<td style="padding:0;"><img src="${escapeHtml(src)}" width="640" alt="${escapeHtml(alt)}" style="display:block;width:100%;max-width:640px;height:auto;border:0;" /></td>
</tr>`;
}

// Un événement, sous le calendrier, toujours avec sa photo : celui dont la photo
// ouvre l'e-mail la répète, sinon on la cherche (23 nov 2026).
function eventHtml(week, group, first, light) {
    const img = group.image
        ? `<div style="padding-top:12px;"><img class="img-round" src="${escapeHtml(light(group.image))}" width="576" alt="${escapeHtml(group.title)}" style="display:block;width:100%;max-width:576px;height:auto;border:0;border-radius:12px;" /></div>`
        : "";
    const text = paragraphs(stripGreeting(group.description));
    const label = first
        ? `<div class="t-accent" style="font-size:11px;font-weight:900;color:${BLUE};letter-spacing:1.5px;text-transform:uppercase;padding-bottom:5px;">Evenimente</div>`
        : "";
    return `<tr>
<td class="px" style="padding:20px 32px 0;font-family:Arial,Helvetica,sans-serif;">
<div class="rule" style="border-top:1px solid ${RULE};padding-top:18px;">
${label}
<h2 class="h2 t-head" style="margin:0;font-size:21px;font-weight:900;color:#111111;line-height:1.3;">${escapeHtml(group.title)}</h2>
<div class="t-body" style="font-size:14px;font-weight:800;color:#333333;padding-top:6px;line-height:1.6;">${occurrencesHtml(group)}</div>
${img}
${text.length ? `<div style="padding-top:10px;">${bodyParagraphs(text)}</div>` : ""}
${calendarLink(week, group)}
</div>
</td>
</tr>`;
}

// ── Texte d'aperçu et objet ──

function daysPhrase(group) {
    const names = [...new Set(group.occurrences.map((o) => DAY_NAMES[o.dayIndex % 7].toLowerCase()))];
    if (names.length <= 1) return names[0] || "";
    return `${names.slice(0, -1).join(", ")} și ${names[names.length - 1]}`;
}

export function defaultSubject(week, headline) {
    // L'essentiel d'abord : un téléphone coupe l'objet après une quarantaine de
    // caractères, et les dates seules prenaient toute la place.
    if (headline) {
        const more = week.eventGroups.length - 1;
        return `${headline.title}${more > 0 ? ` + ${more} ${more === 1 ? "eveniment" : "evenimente"}` : ""}, programul săptămânii (${week.range})`;
    }
    return `${week.changes.length ? "Schimbări în programul" : "Programul"} săptămânii (${week.range})`;
}

// « Anulat: Repetiția corului mixt (miercuri). Oră modificată: Seară de rugăciune (joi, 19:00). »
function changesPhrase(week) {
    const kinds = ["Anulat", "Mutat", "Oră și program modificate", "Oră modificată", "Program modificat", "Modificat"];
    return kinds.map((label) => {
        const rows = week.changes.filter((r) => statusWord(r) === label).sort((a, b) => a.dayIndex - b.dayIndex);
        if (!rows.length) return "";
        const items = rows.map((r) => {
            const start = label === "Anulat" ? "" : String(r.times[0] || "").split("-")[0];
            return `${r.title} (${[DAY_NAMES[r.dayIndex].toLowerCase(), start].filter(Boolean).join(", ")})`;
        });
        return `${label}: ${items.join(", ")}.`;
    }).filter(Boolean).join(" ");
}

export function defaultPreheader(week, headline) {
    const parts = [];
    // Tous les événements, pas seulement celui en tête.
    const announced = week.eventGroups.length > 1 ? chronological(week.eventGroups, headline) : headline ? [headline] : [];
    if (announced.length) parts.push(`${announced.map((g) => `${g.title}, ${daysPhrase(g)}`).join("; ")}.`);
    if (week.changes.length) parts.push(changesPhrase(week));
    if (!parts.length) parts.push(`Toate zilele și orele de întâlnire la Bethel Dworp, ${week.range}.`);
    return parts.join(" ");
}

/** Le groupe d'événements mis en tête : celui choisi dans l'admin, sinon le premier avec une photo. */
export function pickHeadline(week, headlineKey) {
    if (headlineKey === "none") return null;
    const groups = week.eventGroups;
    return groups.find((g) => g.key === headlineKey) || groups.find((g) => g.image) || groups[0] || null;
}

// En sombre, tout texte neutre est blanc, sans gris ni bleu (choix du 27 déc 2026) ;
// seules restent les couleurs qui disent un changement (KINDS). En clair, noirs et
// gris neutres : Gmail en sombre les inverse lui-même, et les gris bleutés y
// donnaient un blanc bleuté.
const CSS = `
:root{color-scheme:light dark;supported-color-schemes:light dark;}
a[x-apple-data-detectors],a[href^="x-apple-data-detectors"],[x-apple-data-detectors],.x-apple-data-detectors,.x-apple-data-detectors *,span.MsoHyperlink,span.MsoHyperlinkFollowed{color:inherit !important;text-decoration:none !important;font-size:inherit !important;font-family:inherit !important;font-weight:inherit !important;line-height:inherit !important;}
.no-detect,.no-detect a,.no-detect span{color:inherit !important;text-decoration:none !important;}
.t-head .no-detect,.t-head a{color:inherit !important;text-decoration:none !important;}
.t-accent,.t-accent .no-detect,.t-accent a,.t-accent a:link,.t-accent a:visited{color:#0f4c8a !important;text-decoration:none !important;}
.t-muted a,.t-muted a:link,.t-muted a:visited{color:#555555 !important;text-decoration:none !important;}
@media only screen and (max-width:600px){
.px{padding-left:16px !important;padding-right:16px !important;}
.hdr-pad{padding:16px !important;}
.logo-img{width:48px !important;height:48px !important;}
.logo-cell{width:64px !important;}
.h2{font-size:19px !important;}
.cta{display:block !important;padding:14px 18px !important;}
}
@media (prefers-color-scheme: dark){
.bg-page,.bg-card,.bg-header{background-color:#141414 !important;}
.bg-banner{background-color:#0f4c8a !important;}
.t-head,.t-head .no-detect,.t-head a{color:#ffffff !important;}
.t-body{color:#ffffff !important;}
.t-muted{color:#ffffff !important;}
.t-accent,.t-accent .no-detect,.t-accent a,.t-accent a:link,.t-accent a:visited{color:#ffffff !important;}
.rule{border-color:#4a4a4a !important;}
${calendarDarkCss([""])}
.t-time,.t-time .no-detect{color:#ffffff !important;}
.box-msg{background-color:#0c2340 !important;border-color:#60a5fa !important;}
.box-fix{background-color:#2b2208 !important;border-color:#e5bd6a !important;}
.btn-line{color:#ffffff !important;border-color:#60a5fa !important;}
.box-foot{background-color:#1f1f1f !important;}
.box-verse div{color:#ffffff !important;}
.cta{background-color:#93c5fd !important;color:#082f49 !important;}
.img-round{border:1px solid #2e2e2e !important;}
.logo-box,.logo-box td,.logo-img,.logo-bg{background-color:#ffffff !important;background:#ffffff !important;background-image:linear-gradient(#ffffff,#ffffff) !important;}
}
[data-ogsc] .logo-box,[data-ogsc] .logo-box td,[data-ogsc] .logo-img,[data-ogsb] .logo-box,[data-ogsb] .logo-box td,[data-ogsb] .logo-img{background-color:#ffffff !important;background:#ffffff !important;background-image:linear-gradient(#ffffff,#ffffff) !important;}
[data-ogsc] .t-head,[data-ogsc] .t-head .no-detect,[data-ogsb] .t-head,[data-ogsb] .t-head .no-detect{color:#ffffff !important;}
[data-ogsc] .t-accent,[data-ogsc] .t-accent a,[data-ogsc] .t-accent .no-detect,[data-ogsb] .t-accent,[data-ogsb] .t-accent a,[data-ogsb] .t-accent .no-detect{color:#ffffff !important;}
[data-ogsc] .rule,[data-ogsb] .rule{border-color:#4a4a4a !important;}
${calendarDarkCss(["[data-ogsc] ", "[data-ogsb] "])}
[data-ogsc] .t-time,[data-ogsb] .t-time{color:#ffffff !important;}
[data-ogsc] .t-body,[data-ogsb] .t-body{color:#ffffff !important;}
[data-ogsc] .t-muted,[data-ogsb] .t-muted{color:#ffffff !important;}
[data-ogsc] .btn-line,[data-ogsb] .btn-line{color:#ffffff !important;border-color:#60a5fa !important;}
[data-ogsb] .box-foot{background-color:#1f1f1f !important;}
[data-ogsc] .box-fix,[data-ogsb] .box-fix{background-color:#2b2208 !important;border-color:#e5bd6a !important;}
[data-ogsc] .box-msg,[data-ogsb] .box-msg{background-color:#0c2340 !important;border-color:#60a5fa !important;}
`;

// Le verset du mois (7 déc 2026) : dans une carte bleue, sous le texte de
// début, quand il a changé depuis la dernière newsletter (build.js). Le bleu
// du bandeau de la semaine, qui reste lisible en mode sombre.
// Le verset change à chaque Cina Domnului, le dimanche (phrase choisie par
// Claudiu le 7 déc 2026). Dite seulement si la semaine a bien sa Cina Domnului :
// elle s'affichait aussi les semaines où il n'y en avait pas.
const VERSE_INTRO = "Odată cu Cina Domnului de duminică, schimbăm versetul lunii.";

const hasSupper = (week) => week.eventGroups.some((g) => /cina domnului/i.test(g.title) && g.occurrences.some((o) => o.dayIndex === 6));

function verseHtml(week) {
    const { verse } = week;
    const text = String(verse?.text || "").trim().replace(/^[„“"«]+|[”"»]+$/g, "");
    if (!text) return "";
    const lines = text.split(/\r?\n/).map((l) => escapeHtml(l.trim())).filter(Boolean).join("<br />");
    const reference = String(verse.reference || "").trim();
    return `<table role="presentation" class="box-verse" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;background-color:${BLUE};border-radius:14px;margin-top:20px;">
<tr><td style="padding:20px 22px;">
<div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:900;color:#bfdbfe;letter-spacing:1.5px;text-transform:uppercase;">Versetul lunii</div>
${hasSupper(week) ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#dbeafe;padding-top:8px;">${escapeHtml(VERSE_INTRO)}</div>` : ""}
<div style="font-family:Georgia,'Times New Roman',serif;font-size:18px;font-style:italic;line-height:1.6;color:#ffffff;padding-top:10px;">„${lines}”</div>
${reference ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:800;color:#bfdbfe;padding-top:10px;">${escapeHtml(reference)}</div>` : ""}
</td></tr>
</table>`;
}

// Une correction (28 déc 2026) : la newsletter entière, avec ce cadre avant la
// photo pour que l'on voie tout de suite ce qui a changé.
const CORRECTION_TITLE = "Corectare importantă";
const CORRECTION_INTRO = "O informație din e-mailul trimis anterior s-a schimbat. Programul de mai jos este cel corect și îl înlocuiește pe cel dinainte.";

function correctionHtml({ days, note }) {
    const text = paragraphs(note);
    const list = (days || []).map((day) => `<div class="t-head" style="font-size:16px;font-weight:900;color:#111111;line-height:1.4;padding:14px 0 6px;">${escapeHtml(day.name)}, ${dayMonth(day.date)}</div>
${day.rows.length ? day.rows.map((row, i) => programHtml(row, i === 0)).join("\n") : `<div class="t-body" style="font-size:15px;color:#333333;line-height:1.45;">Niciun program</div>`}`).join("\n");
    return `<!-- CORRECTION -->
<tr>
<td class="px" style="padding:20px 32px;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" class="box-fix" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;background-color:#fffbeb;border:2px solid #d99a1c;border-radius:12px;">
<tr><td style="padding:16px 18px;font-family:Arial,Helvetica,sans-serif;">
<div class="t-head" style="font-size:20px;font-weight:900;color:#111111;line-height:1.3;padding-bottom:6px;">${CORRECTION_TITLE}</div>
${bodyParagraphs([CORRECTION_INTRO, ...text])}
${list}
</td></tr>
</table>
</td>
</tr>`;
}

// « Luni, 28 decembrie: Seară de Tineret și Adolescenți, anulat. »
function correctionPhrase({ days, note }) {
    const items = (days || []).map((day) => {
        const rows = day.rows.map((r) => [r.title, statusWord(r).toLowerCase() || String(r.times[0] || "").split("-")[0].trim()].filter(Boolean).join(", "));
        return `${day.name}, ${dayMonth(day.date)}: ${rows.join("; ") || "niciun program"}.`;
    });
    return items.join(" ") || String(note || "").replace(/\s+/g, " ").trim() || CORRECTION_INTRO;
}

/**
 * La newsletter complète d'une semaine.
 * @param week     résultat de loadWeek
 * @param options  { message, headlineKey, subject, preheader, showVerse, image, lightImages }
 *                 image : photo du haut choisie dans l'admin, « /images/… »
 *                 correction : { days, note }, pour un e-mail de correction (correction.js)
 *                 lightImages : adresses réduites des photos lourdes (build.js)
 */
export function renderNewsletter(week, options = {}) {
    const headline = pickHeadline(week, options.headlineKey);
    const events = chronological(week.eventGroups, headline);
    const { correction } = options;
    const baseSubject = String(options.subject || "").trim() || defaultSubject(week, headline);
    const subject = correction ? `${CORRECTION_TITLE}: ${baseSubject}` : baseSubject;
    // Une correction annonce d'abord ce qui a changé, même si un texte d'aperçu
    // avait été écrit pour le premier envoi.
    const preheader = correction ? correctionPhrase(correction) : String(options.preheader || "").trim() || defaultPreheader(week, headline);
    const message = paragraphs(options.message);
    const verseBox = options.showVerse ? verseHtml(week) : "";

    // « Luni 7 până duminică 13 decembrie », le mois en lettres (choix du 7 déc 2026).
    const sameMonth = week.monday.getUTCMonth() === week.sunday.getUTCMonth();
    const bannerRange = `Luni ${sameMonth ? week.monday.getUTCDate() : dayMonth(week.monday)} până duminică ${dayMonth(week.sunday)}`;
    const light = (src) => options.lightImages?.[src] || src;
    const chosenImage = options.image ? SITE + encodeURI(options.image) : "";
    const heroImage = light(chosenImage || headline?.image || `${SITE}/images/landing_page/drone.jpg`);
    const heroAlt = headline && !chosenImage ? headline.title : "Biserica Bethel Dworp";

    const messageBox = message.length
        ? `<table role="presentation" class="box-msg" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;background-color:#eff6ff;border:1px solid #93b4ef;border-radius:12px;margin-top:18px;">
<tr><td style="padding:14px 16px;font-family:Arial,Helvetica,sans-serif;">${bodyParagraphs(message)}</td></tr>
</table>`
        : "";

    // Un seul événement dans la semaine (ou le même événement présent plusieurs
    // fois dans la semaine) : on le met directement en haut avant le calendrier,
    // sans la phrase classique de renvoi vers les détails et sans récapitulatif des dates.
    // Au moins 2 événements distincts : phrase classique avec renvoi vers les détails,
    // bouton vers le site, et tous les événements détaillés après le calendrier.
    const isSingleEvent = events.length === 1 && !!headline;

    let headHtml = "";
    if (isSingleEvent) {
        const ev = headline;
        const headDate = ev.occurrences.length === 1
            ? `<div class="t-accent" style="font-size:15px;font-weight:800;color:${BLUE};line-height:1.5;padding-bottom:12px;">${occurrenceLine(ev.occurrences[0])}</div>`
            : ev.place
                ? `<div class="t-muted" style="font-size:13px;font-weight:700;color:#555555;padding-bottom:12px;">${escapeHtml(ev.place)}</div>`
                : `<div style="height:10px;line-height:10px;font-size:0;">&nbsp;</div>`;
        const desc = paragraphs(stripGreeting(ev.description));
        const eventText = desc.length ? desc : [escapeHtml("Vă așteptăm cu drag să fim împreună în Casa Domnului!")];
        headHtml = `
<h1 class="h1 t-head" style="margin:0;font-size:24px;font-weight:900;color:#111111;line-height:1.25;padding-bottom:6px;">${escapeHtml(ev.title)}</h1>
${headDate}
<div class="t-head" style="font-size:16px;font-weight:800;color:#111111;line-height:1.4;padding-bottom:10px;">${escapeHtml(GREETING)}</div>
${bodyParagraphs(eventText)}
${week.summer ? `<div style="padding-top:12px;">${bodyParagraphs([escapeHtml("Suntem în programul de vară: ne întâlnim la seara de rugăciune de vineri și la serviciile divine de duminică. Celelalte programe din timpul săptămânii sunt anulate.")])}</div>` : ""}
${calendarLink(week, ev)}
${messageBox}`;
    } else {
        const introText = [escapeHtml([
            INTRO,
            events.length >= 2 ? INTRO_DETAILS : "",
            INTRO_END,
        ].filter(Boolean).join(" "))];
        if (week.summer) {
            introText.push(escapeHtml("Suntem în programul de vară: ne întâlnim la seara de rugăciune de vineri și la serviciile divine de duminică. Celelalte programe din timpul săptămânii sunt anulate."));
        }
        headHtml = `
<h1 class="h2 t-head" style="margin:0;font-size:21px;font-weight:900;color:#111111;line-height:1.35;padding-bottom:10px;">${escapeHtml(GREETING)}</h1>
${bodyParagraphs(introText)}
${events.length >= 2 ? `<div style="padding-top:14px;">${siteButton(true)}</div>` : ""}
${messageBox}`;
    }

    const eventsSection = !isSingleEvent && events.length > 0
        ? `\n<!-- 6. ÉVÉNEMENTS -->\n${events.map((g, i) => eventHtml(week, g, i === 0, light)).join("\n")}`
        : "";

    // Après le texte d'aperçu, des espaces invisibles empêchent Gmail et Apple
    // Mail de compléter l'aperçu avec le début du corps du message.
    const preheaderPad = "&#847;&zwnj;&nbsp;".repeat(60);

    const html = `<!doctype html>
<html lang="ro">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="light dark" />
<meta name="supported-color-schemes" content="light dark" />
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no" />
<title>${escapeHtml(`Programul Săptămânii, Bethel Dworp (${`${week.range} ${week.year}`})`)}</title>
<style>${CSS}</style>
</head>
<body class="bg-page" style="margin:0;padding:0;background-color:#ffffff;-webkit-text-size-adjust:100%;text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${escapeHtml(preheader)}${preheaderPad}</div>
<table role="presentation" class="bg-page" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background-color:#ffffff;">
<tr>
<td align="center" style="padding:0;">
<table role="presentation" class="bg-card" width="640" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:640px;background-color:#ffffff;">

<!-- 1. EN-TÊTE -->
<tr>
<td class="hdr-pad bg-header" style="background-color:#ffffff;padding:16px 24px;">
<table role="presentation" cellpadding="0" cellspacing="0" align="left">
<tr>
<td class="logo-cell" style="width:64px;" valign="middle">
<a href="${SITE}/" style="text-decoration:none;display:inline-block;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="logo-box" style="border-collapse:separate;border-radius:12px;border:1px solid #e2e8f0;">
<tr><td style="padding:0;line-height:0;font-size:0;border-radius:12px;"><img class="logo-img" src="${SITE}/apple-icon.png" width="48" height="48" alt="Bethel Dworp" style="display:block;width:48px;height:48px;border-radius:11px;border:0;" /></td></tr>
</table>
</a>
</td>
<td style="padding-left:12px;font-family:Arial,Helvetica,sans-serif;">
<div class="t-head" style="color:#111111;font-size:16px;font-weight:800;line-height:1.25;">Bethel Dworp</div>
<div class="t-muted" style="color:#555555;font-size:12px;line-height:1.25;padding-top:3px;">Programul Săptămânii</div>
<div style="line-height:1.25;padding-top:3px;"><a class="t-accent" href="${SITE}/" style="color:${BLUE};font-size:12px;font-weight:800;text-decoration:none;font-family:Arial,Helvetica,sans-serif;white-space:nowrap;">www.betheldworp.be</a></div>
</td>
</tr>
</table>
</td>
</tr>

<!-- 2. SEMAINE -->
<tr>
<td class="bg-banner" style="background-color:${BLUE};padding:11px 10px;font-family:Arial,Helvetica,sans-serif;text-align:center;">
<div style="color:#ffffff;font-size:13px;font-weight:800;letter-spacing:0.2px;white-space:nowrap;">${escapeHtml(bannerRange)}</div>
</td>
</tr>

${correction ? correctionHtml(correction) : ""}
<!-- 3. IMAGE PRINCIPALE -->
${imageRow(heroImage, heroAlt)}

<!-- 4. EN TÊTE -->
<tr>
<td class="px" style="padding:22px 32px 0;font-family:Arial,Helvetica,sans-serif;">
${headHtml}
${verseBox}
</td>
</tr>

<!-- 5. CALENDRIER -->
<tr>
<td class="px" style="padding:20px 32px 0;font-family:Arial,Helvetica,sans-serif;">
<div class="rule" style="border-top:1px solid ${RULE};padding-top:18px;">
<h2 class="h2 t-head" style="margin:0;font-size:21px;font-weight:900;color:#111111;line-height:1.3;">Programul Săptămânii</h2>
</div>
</td>
</tr>
<tr>
<td class="px" style="padding:12px 32px 0;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
${calendarHtml(week.days)}
</table>
</td>
</tr>
${sequelHtml(week.nextDays)}${eventsSection}

<!-- 7. BOUTON -->
<tr>
<td class="px" align="center" style="padding:24px 32px 0;font-family:Arial,Helvetica,sans-serif;">
${siteButton(events.length > 0)}
</td>
</tr>

<!-- 8. SALUT FINAL -->
<tr>
<td class="px" style="padding:22px 32px 18px;font-family:Arial,Helvetica,sans-serif;">
<div class="rule t-body" style="border-top:1px solid ${RULE};padding-top:18px;font-size:16px;line-height:1.65;color:#333333;">Vă dorim o săptămână binecuvântată și vă așteptăm cu drag la toate programele bisericii!</div>
<div class="t-head" style="font-size:15px;font-weight:900;color:#111111;padding-top:14px;">Echipa Bethel Dworp</div>
</td>
</tr>
</table>

<!-- 9. MENTIONS ET DÉSABONNEMENT (Brevo refuse une campagne sans {{ unsubscribe }}) -->
<table role="presentation" class="bg-card" width="640" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:640px;background-color:#ffffff;">
<tr>
<td class="box-foot px" style="background-color:#f1f5f9;padding:22px 24px 20px;font-family:Arial,Helvetica,sans-serif;text-align:center;">
<div class="t-head" style="font-size:15px;font-weight:900;color:#111111;">Biserica Penticostală Bethel Dworp</div>
<div class="t-body" style="font-size:14px;color:#333333;line-height:1.6;padding-top:4px;"><span class="no-detect">Alsembergsesteenweg 572B, 1653 Beersel</span></div>
<div style="font-size:14px;line-height:1.6;padding:8px 0 14px;">
<a class="t-accent" href="${escapeHtml(MAPS)}" style="display:inline-block;padding:8px 10px;color:${BLUE};text-decoration:underline;font-weight:800;">Cum ajungeți</a>
<a class="t-accent" href="${YOUTUBE}" style="display:inline-block;padding:8px 10px;color:${BLUE};text-decoration:underline;font-weight:800;">YouTube</a>
<a class="t-accent" href="${SITE}/" style="display:inline-block;padding:8px 10px;color:${BLUE};text-decoration:underline;font-weight:800;">Site</a>
</div>
<div class="t-muted" style="font-size:13px;color:#555555;line-height:1.6;padding-bottom:8px;">Aveți o întrebare? Răspundeți direct la acest e-mail.</div>
<div class="t-muted" style="font-size:13px;color:#555555;line-height:1.7;">Primiți acest email deoarece faceți parte din Newsletter-ul Bisericii Bethel Dworp.</div>
<div style="padding-top:8px;"><a class="t-muted" href="{{ unsubscribe }}" style="display:inline-block;padding:10px 16px;font-size:13px;color:#555555;text-decoration:underline;font-family:Arial,Helvetica,sans-serif;">Dezabonare</a></div>
<div class="t-muted" style="font-size:12px;color:#555555;padding-top:8px;">© ${week.year} Bethel Dworp</div>
</td>
</tr>
</table>
</td>
</tr>
</table>
</body>
</html>`;

    // Empreinte du contenu généré à partir des données, hors objet et message :
    // elle dit si le programme a changé depuis un envoi.
    // Les noms de programme se déduisent des lignes : hors empreinte, pour ne pas
    // signaler à tort un changement sur les semaines déjà envoyées.
    const contentHash = crypto.createHash("sha256")
        .update(JSON.stringify({ days: week.days, groups: week.eventGroups.map((g) => [g.title, g.description, g.image, g.occurrences]), next: week.nextDays?.length ? week.nextDays : undefined }, (k, v) => (["program", "programs", "noteIsProgram", "alsoTitles"].includes(k) ? undefined : v)))
        .digest("hex")
        .slice(0, 16);

    return {
        html,
        subject,
        preheader,
        contentHash,
        heroImage,
        headlineKey: headline?.key || "none",
        // Le verset montré, gardé avec l'envoi : la semaine suivante ne le redit pas.
        verseKey: verseBox ? verseKeyOf(week.verse) : "",
        headlineOptions: week.eventGroups.map((g) => ({ key: g.key, title: g.title, hasImage: !!g.image })),
        images: [...new Set([heroImage, ...(isSingleEvent ? [] : events.map((g) => light(g.image)).filter(Boolean))])],
    };
}
