// @ts-check
/*
 * i18n.js — every text a user sees, in English or Arabic.
 *
 * The popup and the settings page load this file first. It reads the chosen
 * language's _locales/<lang>/messages.json (a file inside the extension, never
 * the network) and offers these globals:
 *
 *   await initI18n()        load the language from the "language" setting
 *                           (auto / en / ar), set <html lang dir>, fill the page
 *   t("key", "sub1", …)     one text; $1…$9 and named placeholders filled in
 *   tp("key", n)            a counted text: picks key_one, key_two, key_few …
 *                           by the language's plural rules (Arabic has six)
 *   applyI18n(root)         fill elements marked data-i18n, data-i18n-title,
 *                           data-i18n-aria-label, data-i18n-placeholder
 *   onLanguageChange(fn)    run fn after the language switched (the page is
 *                           already re-filled; redraw anything built in code)
 *   i18nLanguage()          "en" or "ar"
 *
 * Arabic pages get dir="rtl"; English pages dir="ltr".
 */

/** @typedef {{ message: string, placeholders?: Record<string, { content: string }> }} I18nMessage */
/** @typedef {Record<string, I18nMessage>} I18nMessages */

const I18N_LANGUAGES = ["en", "ar"];

const i18nState = {
  lang: "en",
  /** @type {I18nMessages} */
  messages: {},
  /** @type {I18nMessages} */
  english: {},
  /** @type {Array<() => void>} */
  listeners: [],
  listening: false,
  /** @type {Intl.PluralRules | null} */
  plural: null,
};

function i18nApi() {
  return typeof browser !== "undefined" ? browser : chrome;
}

/**
 * Which language to show for a setting value.
 * @param {unknown} setting  "auto", "en" or "ar"
 */
function resolveLanguage(setting) {
  if (typeof setting === "string" && I18N_LANGUAGES.includes(setting)) return setting;
  let ui = "";
  try {
    ui = i18nApi().i18n.getUILanguage();
  } catch {}
  ui = (ui || navigator.language || "en").toLowerCase();
  return ui.startsWith("ar") ? "ar" : "en";
}

/**
 * @param {string} lang
 * @returns {Promise<I18nMessages>}
 */
async function loadMessages(lang) {
  try {
    const res = await fetch(i18nApi().runtime.getURL("_locales/" + lang + "/messages.json"));
    return await res.json();
  } catch {
    return {};
  }
}

/** @param {string} lang */
async function switchLanguage(lang) {
  if (!i18nState.english.extName) i18nState.english = await loadMessages("en");
  i18nState.messages = lang === "en" ? i18nState.english : await loadMessages(lang);
  i18nState.lang = lang;
  i18nState.plural = new Intl.PluralRules(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  applyI18n(document);
}

/**
 * Loads the language chosen in settings and fills the page. Also follows
 * later changes of the setting (from the settings page or another device).
 */
async function initI18n() {
  const api = i18nApi();
  /** @type {unknown} */
  let setting = "auto";
  try {
    const stored = await api.storage.sync.get({ language: "auto" });
    setting = stored.language;
  } catch {}
  await switchLanguage(resolveLanguage(setting));
  if (!i18nState.listening) {
    i18nState.listening = true;
    api.storage.onChanged.addListener(async (changes, area) => {
      if (area !== "sync" || !changes.language) return;
      const lang = resolveLanguage(changes.language.newValue);
      if (lang === i18nState.lang) return;
      await switchLanguage(lang);
      for (const fn of i18nState.listeners) fn();
    });
  }
}

/** @param {() => void} fn */
function onLanguageChange(fn) {
  i18nState.listeners.push(fn);
}

function i18nLanguage() {
  return i18nState.lang;
}

/**
 * One text in the current language (English when a key is missing; the key
 * itself when it is missing everywhere, so a gap is easy to spot).
 * @param {string} key
 * @param {...(string | number)} subs  fill $1, $2 …
 */
function t(key, ...subs) {
  const msg = i18nState.messages[key] || i18nState.english[key];
  if (!msg) return key;
  const named = msg.placeholders || {};
  let text = msg.message.replace(/\$([A-Za-z0-9_@]+)\$/g, (whole, name) => {
    const p = named[String(name).toLowerCase()];
    return p ? p.content : whole;
  });
  text = text.replace(/\$(\d)/g, (whole, d) => {
    const v = subs[Number(d) - 1];
    return v === undefined ? whole : String(v);
  });
  return text.replace(/\$\$/g, "$");
}

/**
 * A counted text: "Closed 1 tab" / "Closed 5 tabs", with all six Arabic forms.
 * Looks up key_<plural form> (zero, one, two, few, many, other), then key_other.
 * The number is written with Western digits, like the badge.
 * @param {string} key
 * @param {number} n
 */
function tp(key, n) {
  const form = i18nState.plural ? i18nState.plural.select(n) : n === 1 ? "one" : "other";
  const pick = i18nState.messages[key + "_" + form] || i18nState.english[key + "_" + form] ? key + "_" + form : key + "_other";
  return t(pick, String(n));
}

/**
 * Fills every marked element under root with its text.
 * @param {ParentNode} root
 */
function applyI18n(root) {
  root.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.getAttribute("data-i18n") || "");
  });
  for (const attr of ["title", "aria-label", "placeholder"]) {
    root.querySelectorAll("[data-i18n-" + attr + "]").forEach((el) => {
      el.setAttribute(attr, t(el.getAttribute("data-i18n-" + attr) || ""));
    });
  }
}
