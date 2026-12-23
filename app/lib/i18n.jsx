const DEFAULT_LANG = "ro";

const LOCALE_MAP = {
    ro: "ro-RO",
    fr: "fr-BE",
    nl: "nl-BE",
    en: "en-GB",
};

export function getLocale(lang) {
    return LOCALE_MAP[lang] || LOCALE_MAP[DEFAULT_LANG];
}

const RANGE_END_WORDS = { ro: "până la", fr: "à", nl: "tot", en: "to" };

export function getRangeEndWord(lang) {
    return RANGE_END_WORDS[lang] || RANGE_END_WORDS[DEFAULT_LANG];
}

export function formatDisplayTime(label, lang) {
    return String(label ?? "").replace(
        /(\d{1,2}[:h]\d{2})\s*[-–—]\s*(?=\d{1,2}[:h]\d{2})/g,
        `$1 ${getRangeEndWord(lang)} `,
    );
}

export function makeT(dict, lang) {
    return (key) => dict?.[lang]?.[key] ?? dict?.[DEFAULT_LANG]?.[key] ?? key;
}