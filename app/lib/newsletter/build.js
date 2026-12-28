// Construit la newsletter d'une semaine à partir du corps d'une requête admin.
// Partagé par les routes aperçu, test et envoi : l'e-mail envoyé est
// exactement celui que l'admin a vu dans l'aperçu.

import crypto from "node:crypto";
import { dayMonth, loadWeek, SITE } from "./weekData";
import { renderNewsletter, verseKeyOf } from "./render";
import { findChanges } from "./correction";
import { readIssue } from "./sending";
import { listDocuments } from "../firestoreRest";
import { addDaysUTC, defaultNewsletterWeekKey, isoDateOf, mondayOfWeekKey } from "../weekProgram";

const MAX_MESSAGE = 4000;

export function parseOptions(payload) {
    const weekKey = String(payload?.week || "").trim().toUpperCase() || defaultNewsletterWeekKey();
    if (!mondayOfWeekKey(weekKey)) return { error: "invalid_week" };
    return {
        weekKey,
        options: {
            message: String(payload?.message || "").slice(0, MAX_MESSAGE),
            headlineKey: String(payload?.headlineKey || "").slice(0, 200),
            subject: String(payload?.subject || "").replace(/[\r\n]+/g, " ").slice(0, 200),
            preheader: String(payload?.preheader || "").replace(/[\r\n]+/g, " ").slice(0, 300),
            image: /^\/images\/[^?#\\]+\.(jpe?g|png|webp)$/i.test(payload?.image || "") && !payload.image.includes("..") ? payload.image : "",
            correction: payload?.correction === true,
            correctionNote: String(payload?.correctionNote || "").slice(0, MAX_MESSAGE),
            verse: ["show", "hide"].includes(payload?.verse) ? payload.verse : "auto",
        },
    };
}

/**
 * @param token jeton de l'admin, pour lire les envois passés (newsletter_issues)
 */
export async function buildNewsletter(payload, { token } = {}) {
    const parsed = parseOptions(payload);
    if (parsed.error) return parsed;
    const week = await loadWeek(parsed.weekKey);
    const { verse } = parsed.options;
    const showVerse = verse === "show" || (verse === "auto" && !(await verseAlreadySent(parsed.weekKey, verseKeyOf(week.verse), token)));
    const images = [parsed.options.image && SITE + encodeURI(parsed.options.image), ...week.eventGroups.map((g) => g.image)].filter(Boolean);
    // Un e-mail de correction dit ce qui a changé depuis la version envoyée.
    const correction = parsed.options.correction
        ? { days: await findChanges(week, (await readIssue(parsed.weekKey, token))?.history), note: parsed.options.correctionNote }
        : null;
    const rendered = renderNewsletter(week, { ...parsed.options, correction, showVerse, lightImages: await lightImages(images) });
    const previewHash = crypto.createHash("sha256")
        .update(JSON.stringify([rendered.subject, rendered.preheader, rendered.html]))
        .digest("hex");
    return { weekKey: parsed.weekKey, week, rendered, previewHash, correction };
}

/**
 * Les photos lourdes du site (jusqu'à 3,5 Mo) sont remplacées par leur version
 * réduite, celle que le site sert déjà à ses visiteurs : 1200 px, assez pour
 * un écran de téléphone. Les autres gardent leur adresse directe.
 * @returns {Promise<Record<string, string>>} adresse d'origine → adresse légère
 */
async function lightImages(images) {
    const pairs = await Promise.all([...new Set(images)].filter((src) => src.startsWith(`${SITE}/`)).map(async (src) => {
        try {
            const res = await fetch(src, { method: "HEAD", cache: "no-store" });
            if (!res.ok || Number(res.headers.get("content-length") || 0) <= HEAVY_IMAGE) return null;
            const light = `${SITE}/_next/image?url=${encodeURIComponent(decodeURI(src.slice(SITE.length)))}&w=1200&q=75`;
            const check = await fetch(light, { method: "HEAD", cache: "no-store" });
            return check.ok ? [src, light] : null;
        } catch {
            return null;
        }
    }));
    return Object.fromEntries(pairs.filter(Boolean));
}

/**
 * Le verset du mois a t il déjà été montré dans la newsletter d'une semaine
 * précédente ? Quand l'admin change le verset, il apparaît dans la newsletter
 * suivante, une seule fois (demande du 7 déc 2026). Les envois de la semaine
 * même ne comptent pas : un deuxième envoi aux nouveaux abonnés garde le verset.
 * Sans jeton ou si la lecture échoue, le verset est montré.
 */
async function verseAlreadySent(weekKey, key, token) {
    if (!key || !token) return !key;
    try {
        const issues = await listDocuments("newsletter_issues", token);
        return issues.some((issue) => String(issue.weekKey || issue.id || "") < weekKey &&
            (Array.isArray(issue.history) ? issue.history : []).some((h) => h?.verseKey === key));
    } catch (err) {
        console.error("newsletter_issues list failed:", err);
        return false;
    }
}

// Une image de plusieurs mégaoctets se charge mal sur un téléphone en 4G et
// alourdit le message au point que certains clients la masquent.
const imageName = (src) => decodeURIComponent(src).split("&w=")[0].split("/").pop();

const HEAVY_IMAGE = 600 * 1024;

// Jours fériés à date fixe où le programme change presque toujours. Un oubli
// annoncerait une répétition de chorale le jour de Noël.
const HOLIDAYS = { "01-01": "Anul Nou", "12-24": "Ajunul Crăciunului", "12-25": "Crăciunul", "12-26": "a doua zi de Crăciun", "12-31": "ultima zi a anului" };

export async function collectWarnings(week, rendered) {
    const warnings = [];
    week.days.forEach((day) => {
        const holiday = HOLIDAYS[isoDateOf(day.date).slice(5)];
        const usual = day.rows.filter((r) => r.status === "normal");
        if (holiday && usual.length && usual.length === day.rows.length) {
            warnings.push(`${day.name}, ${dayMonth(day.date)}: este ${holiday}, dar programul apare ca de obicei (${usual.map((r) => r.title).join(", ")}). Verifică dacă rămâne așa.`);
        }
    });
    await Promise.all(rendered.images.map(async (src) => {
        try {
            const res = await fetch(src, { method: "HEAD", cache: "no-store" });
            if (!res.ok) {
                warnings.push(`Imaginea nu se încarcă (${res.status}): ${imageName(src)}`);
                return;
            }
            const size = Number(res.headers.get("content-length") || 0);
            if (size > HEAVY_IMAGE) {
                warnings.push(`Imagine grea (${(size / 1024 / 1024).toFixed(1)} MB), se va încărca greu pe telefon: ${imageName(src)}`);
            }
        } catch {
            warnings.push(`Imaginea nu a putut fi verificată: ${imageName(src)}`);
        }
    }));
    week.eventGroups.forEach((g) => {
        if (!g.description) warnings.push(`Evenimentul „${g.title}” nu are text în română.`);
    });

    // Règle de l'église : la Cina Domnului est un jour de jeûne, le programme
    // du soir est toujours annulé. Un oubli dans Program Overrides afficherait
    // le culte du soir comme d'habitude, sur le site et dans l'e-mail.
    week.eventGroups
        .filter((g) => /cina domnului/i.test(g.title))
        .forEach((g) => g.occurrences.forEach((o) => {
            if (o.dayIndex !== 6) return;
            const evening = week.days[6].rows.find((r) => r.key === "sun_pm");
            if (evening && evening.status !== "cancelled" && evening.status !== "movedFrom") {
                warnings.push("Cina Domnului: programul de seară de duminică nu este anulat. Anulează-l în Program Overrides (Sunday PM, Cancelled).");
            }
        }));
    const sundayEnd = addDaysUTC(week.sunday, 1);
    if (sundayEnd < new Date()) warnings.push("Această săptămână s-a încheiat deja.");
    return warnings;
}
