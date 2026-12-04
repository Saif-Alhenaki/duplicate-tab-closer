// @ts-check
/*
 * options.js — the settings page. It only reads and writes storage.sync
 * ({ autoClose, showBadge, language }) and the shortcut of the "close-duplicates"
 * command; the background script and i18n.js react to the changes by themselves.
 * Texts come from i18n.js (t). Nothing here loads anything from the web.
 */
(() => {
  const api = typeof browser !== "undefined" ? browser : chrome;

  /** @typedef {{ autoClose: boolean, showBadge: boolean, language: string }} Settings */
  /** @typedef {"autoClose" | "showBadge" | "language"} SettingKey */
  /** @typedef {SettingKey | "shortcut"} SavedKey */
  /** @typedef {{ button: HTMLButtonElement, tip: HTMLElement, hover: boolean, focus: boolean, pinned: boolean, timer: ReturnType<typeof setTimeout> | undefined }} Help */

  const COMMAND = "close-duplicates";
  const LANGUAGES = ["auto", "en", "ar"];
  const SAVED_MS = 1500;
  const HELP_HIDE_MS = 120;
  const TIP_GAP = 6;
  const TIP_MARGIN = 8;
  const CHROME_SHORTCUTS_URL = "chrome://extensions/shortcuts";

  /**
   * @template {HTMLElement} T
   * @param {string} id
   * @param {{ new (): T, prototype: T }} Type
   * @returns {T}
   */
  function byId(id, Type) {
    const found = document.getElementById(id);
    if (!(found instanceof Type)) throw new Error("options.html: missing #" + id);
    return found;
  }

  const el = {
    autoClose: byId("autoClose", HTMLInputElement),
    showBadge: byId("showBadge", HTMLInputElement),
    language: byId("language", HTMLSelectElement),
    keys: byId("shortcutKeys", HTMLSpanElement),
    change: byId("shortcutChange", HTMLButtonElement),
    editor: byId("shortcutEditor", HTMLDivElement),
    box: byId("shortcutBox", HTMLInputElement),
    reset: byId("shortcutReset", HTMLButtonElement),
    error: byId("shortcutError", HTMLParagraphElement),
    openFirefox: byId("shortcutOpenFirefox", HTMLButtonElement),
    shortcutTip: byId("help-shortcut", HTMLDivElement),
    version: byId("version", HTMLSpanElement),
  };

  /** Firefox lets an extension change its own shortcuts; Chrome does not. */
  const canEditShortcut = typeof api.commands.update === "function";
  const canOpenFirefoxSettings = typeof api.commands.openShortcutSettings === "function";

  const state = {
    /** @type {Settings} */
    settings: { autoClose: false, showBadge: true, language: "auto" },
    /** The shortcut shown, "" when none. */
    shortcut: "",
    /** @type {"invalid" | "failed" | null} */
    shortcutError: null,
    /** A shortcut change is being saved: the box ignores keys. */
    shortcutBusy: false,
  };
  /** Writes in flight per setting. While one runs, a change event of that key is our own echo. */
  const pending = { autoClose: 0, showBadge: 0, language: 0 };

  // ---------------------------------------------------------------------------
  // Reading and writing settings

  /**
   * @param {Record<string, any>} stored
   * @returns {Settings}
   */
  function normalize(stored) {
    return {
      autoClose: stored.autoClose === true,
      showBadge: stored.showBadge !== false,
      language: typeof stored.language === "string" && LANGUAGES.includes(stored.language) ? stored.language : "auto",
    };
  }

  function showSettings() {
    el.autoClose.checked = state.settings.autoClose;
    el.showBadge.checked = state.settings.showBadge;
    el.language.value = state.settings.language;
  }

  async function loadSettings() {
    try {
      state.settings = normalize(await api.storage.sync.get({ autoClose: false, showBadge: true, language: "auto" }));
    } catch {
      state.settings = normalize({});
    }
  }

  /**
   * Writes one setting. Shows the tick when it was stored; puts the control
   * back when it was not.
   * @param {SettingKey} key
   * @param {boolean | string} value
   */
  async function save(key, value) {
    pending[key]++;
    try {
      await api.storage.sync.set({ [key]: value });
      state.settings = { ...state.settings, [key]: value };
      flashSaved(key);
    } catch {
      showSettings();
    } finally {
      pending[key]--;
    }
  }

  el.autoClose.addEventListener("change", () => save("autoClose", el.autoClose.checked));
  el.showBadge.addEventListener("change", () => save("showBadge", el.showBadge.checked));
  el.language.addEventListener("change", () => save("language", el.language.value));

  // A change made somewhere else (another page of the extension, another device).
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    /** @type {Record<string, any>} */
    const next = { ...state.settings };
    let any = false;
    for (const key of /** @type {SettingKey[]} */ (["autoClose", "showBadge", "language"])) {
      if (!changes[key] || pending[key] > 0) continue;
      next[key] = changes[key].newValue;
      any = true;
    }
    if (!any) return;
    state.settings = normalize(next);
    showSettings();
  });

  // ---------------------------------------------------------------------------
  // The "Saved" tick

  /** @type {Record<string, { el: HTMLElement, on: boolean, timer: ReturnType<typeof setTimeout> | undefined }>} */
  const ticks = {};
  document.querySelectorAll("[data-saved]").forEach((node) => {
    if (node instanceof HTMLElement) ticks[node.dataset.saved || ""] = { el: node, on: false, timer: undefined };
  });

  /** @param {SavedKey} key */
  function flashSaved(key) {
    const tick = ticks[key];
    if (!tick) return;
    clearTimeout(tick.timer);
    tick.on = true;
    renderTick(tick);
    tick.timer = setTimeout(() => {
      tick.on = false;
      renderTick(tick);
    }, SAVED_MS);
  }

  /** @param {{ el: HTMLElement, on: boolean }} tick */
  function renderTick(tick) {
    tick.el.textContent = "";
    if (!tick.on) return;
    const mark = document.createElement("span");
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = "✓ ";
    tick.el.append(mark, t("saved"));
  }

  // ---------------------------------------------------------------------------
  // The shortcut

  /**
   * "Alt+Shift+D" (or Mac "⌥⇧D") into the parts that get a keycap each.
   * @param {string} shortcut
   * @returns {string[]}
   */
  function keyParts(shortcut) {
    const text = shortcut.trim();
    if (!text) return [];
    const mac = /^([⌃⌥⇧⌘]+)(.*)$/.exec(text);
    if (mac) return [...Array.from(mac[1]), ...(mac[2] ? [mac[2]] : [])];
    if (text.endsWith("++")) return [...text.slice(0, -2).split("+"), "+"].filter(Boolean);
    return text.split("+").filter(Boolean);
  }

  function renderKeys() {
    el.keys.textContent = "";
    const parts = keyParts(state.shortcut);
    if (parts.length === 0) {
      const none = document.createElement("span");
      none.className = "none";
      none.textContent = t("shortcutNotSet");
      none.dir = i18nLanguage() === "ar" ? "rtl" : "ltr";
      el.keys.append(none);
      return;
    }
    parts.forEach((part, i) => {
      if (i > 0) {
        const plus = document.createElement("span");
        plus.className = "plus";
        plus.setAttribute("aria-hidden", "true");
        plus.textContent = "+";
        el.keys.append(plus);
      }
      const cap = document.createElement("kbd");
      cap.textContent = part;
      el.keys.append(cap);
    });
  }

  function renderShortcutTexts() {
    renderKeys();
    el.shortcutTip.textContent = t(canEditShortcut ? "shortcutHelpFirefox" : "shortcutHelpChrome");
    if (state.shortcutError) {
      el.error.textContent = t(state.shortcutError === "invalid" ? "shortcutInvalid" : "shortcutFailed");
      el.error.hidden = false;
    } else {
      el.error.textContent = "";
      el.error.hidden = true;
    }
    el.box.placeholder = t(document.activeElement === el.box ? "shortcutRecording" : "shortcutBoxPlaceholder");
  }

  async function refreshShortcut() {
    try {
      const all = await api.commands.getAll();
      const found = all.find((c) => c.name === COMMAND);
      state.shortcut = (found && found.shortcut) || "";
    } catch {
      state.shortcut = "";
    }
    renderKeys();
  }

  /** @param {"invalid" | "failed" | null} kind */
  function setShortcutError(kind) {
    state.shortcutError = kind;
    renderShortcutTexts();
  }

  /**
   * The name of the key for a keydown, or null when it is not one a shortcut may use.
   * @param {KeyboardEvent} e
   * @returns {string | null}
   */
  function keyName(e) {
    const code = e.code || "";
    let m = /^Key([A-Z])$/.exec(code);
    if (m) return m[1];
    m = /^Digit([0-9])$/.exec(code);
    if (m) return m[1];
    m = /^F([0-9]{1,2})$/.exec(code);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return "F" + m[1];
    /** @type {Record<string, string>} */
    const named = {
      Comma: "Comma",
      Period: "Period",
      Home: "Home",
      End: "End",
      PageUp: "PageUp",
      PageDown: "PageDown",
      Space: "Space",
      Insert: "Insert",
      Delete: "Delete",
      ArrowUp: "Up",
      ArrowDown: "Down",
      ArrowLeft: "Left",
      ArrowRight: "Right",
    };
    return named[code] || null;
  }

  /**
   * The shortcut text for a keydown ("Ctrl+Shift+K"), or null when it is not valid:
   * Ctrl or Alt (one of them, Shift optional) with one key, or an F-key with any modifiers.
   * @param {KeyboardEvent} e
   * @returns {string | null}
   */
  function shortcutFrom(e) {
    const key = keyName(e);
    if (!key || e.metaKey) return null;
    const isFKey = /^F[0-9]+$/.test(key);
    if (!isFKey && e.ctrlKey === e.altKey) return null;
    const parts = [];
    if (e.ctrlKey) parts.push("Ctrl");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    parts.push(key);
    return parts.join("+");
  }

  /** @param {KeyboardEvent} e */
  async function onBoxKeydown(e) {
    // Tab and Shift+Tab still move on; the box must not trap the keyboard.
    if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) return;
    if (e.key === "Escape") {
      e.preventDefault();
      setShortcutError(null);
      el.box.blur();
      return;
    }
    e.preventDefault();
    if (e.repeat || state.shortcutBusy) return;
    if (["Control", "Alt", "AltGraph", "Shift", "Meta", "OS"].includes(e.key)) return;
    const shortcut = shortcutFrom(e);
    if (!shortcut) {
      setShortcutError("invalid");
      return;
    }
    state.shortcutBusy = true;
    try {
      await api.commands.update({ name: COMMAND, shortcut });
      state.shortcutError = null;
      await refreshShortcut();
      flashSaved("shortcut");
      el.box.blur();
    } catch {
      setShortcutError("failed");
    } finally {
      state.shortcutBusy = false;
      renderShortcutTexts();
    }
  }

  async function onReset() {
    if (state.shortcutBusy) return;
    state.shortcutBusy = true;
    try {
      await api.commands.reset(COMMAND);
      state.shortcutError = null;
      await refreshShortcut();
      flashSaved("shortcut");
    } catch {
      state.shortcutError = "failed";
    } finally {
      state.shortcutBusy = false;
      renderShortcutTexts();
    }
  }

  function setupShortcut() {
    el.change.hidden = canEditShortcut;
    el.editor.hidden = !canEditShortcut;
    el.openFirefox.hidden = !(canEditShortcut && canOpenFirefoxSettings);
    if (canEditShortcut) {
      el.box.addEventListener("keydown", onBoxKeydown);
      el.box.addEventListener("focus", renderShortcutTexts);
      el.box.addEventListener("blur", () => {
        state.shortcutError = null;
        renderShortcutTexts();
      });
      el.reset.addEventListener("click", onReset);
      el.openFirefox.addEventListener("click", () => {
        api.commands.openShortcutSettings().catch(() => {});
      });
    } else {
      el.change.addEventListener("click", () => {
        Promise.resolve(api.tabs.create({ url: CHROME_SHORTCUTS_URL })).catch(() => {});
      });
    }
    // The shortcut may have been changed on the browser's own page: look again when the user comes back.
    window.addEventListener("focus", refreshShortcut);
  }

  // ---------------------------------------------------------------------------
  // The "?" notes

  /** @type {Help[]} */
  const helps = [];

  function placeTip(/** @type {Help} */ h) {
    const tip = h.tip;
    tip.style.left = "0px";
    tip.style.top = "0px";
    const b = h.button.getBoundingClientRect();
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const rtl = document.documentElement.dir === "rtl";
    // Under the button, on its start side (its left edge in English, its right edge in Arabic).
    let left = rtl ? b.right - tw : b.left;
    left = Math.max(TIP_MARGIN, Math.min(left, vw - tw - TIP_MARGIN));
    let top = b.bottom + TIP_GAP;
    if (top + th > vh - TIP_MARGIN && b.top - TIP_GAP - th >= TIP_MARGIN) top = b.top - TIP_GAP - th;
    top = Math.max(TIP_MARGIN, Math.min(top, vh - th - TIP_MARGIN));
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
  }

  /** @param {Help} h */
  function syncHelp(h) {
    clearTimeout(h.timer);
    h.timer = undefined;
    const visible = h.pinned || h.hover || h.focus;
    h.tip.hidden = !visible;
    h.button.setAttribute("aria-expanded", visible ? "true" : "false");
    if (!visible) return;
    placeTip(h);
    for (const other of helps) {
      if (other === h || !(other.pinned || other.hover || other.focus)) continue;
      other.pinned = other.hover = other.focus = false;
      syncHelp(other);
    }
  }

  /** @param {Help} h */
  function leaveSoon(h) {
    clearTimeout(h.timer);
    h.timer = setTimeout(() => {
      h.hover = false;
      syncHelp(h);
    }, HELP_HIDE_MS);
  }

  function closeAllHelp() {
    for (const h of helps) {
      if (!(h.pinned || h.hover || h.focus)) continue;
      h.pinned = h.hover = h.focus = false;
      syncHelp(h);
    }
  }

  function setupHelp() {
    document.querySelectorAll("button.help").forEach((node) => {
      if (!(node instanceof HTMLButtonElement)) return;
      const tip = document.getElementById(node.getAttribute("aria-describedby") || "");
      if (!tip) return;
      /** @type {Help} */
      const h = { button: node, tip, hover: false, focus: false, pinned: false, timer: undefined };
      helps.push(h);
      for (const target of [node, tip]) {
        target.addEventListener("pointerenter", (e) => {
          if (e.pointerType !== "mouse") return;
          h.hover = true;
          syncHelp(h);
        });
        target.addEventListener("pointerleave", (e) => {
          if (e.pointerType === "mouse") leaveSoon(h);
        });
      }
      node.addEventListener("focus", () => {
        h.focus = node.matches(":focus-visible");
        syncHelp(h);
      });
      node.addEventListener("blur", () => {
        h.focus = false;
        h.pinned = false;
        syncHelp(h);
      });
      node.addEventListener("click", () => {
        h.pinned = !h.pinned;
        syncHelp(h);
      });
    });
    // A tap elsewhere closes a note that a tap or click kept open.
    document.addEventListener("pointerdown", (e) => {
      const target = e.target instanceof Node ? e.target : null;
      for (const h of helps) {
        if (!h.pinned || (target && (h.button.contains(target) || h.tip.contains(target)))) continue;
        h.pinned = false;
        syncHelp(h);
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAllHelp();
    });
    const replace = () => {
      for (const h of helps) if (!h.tip.hidden) placeTip(h);
    };
    window.addEventListener("resize", replace);
    window.addEventListener("scroll", replace, { passive: true });
  }

  // ---------------------------------------------------------------------------
  // Drawing the texts built in code

  function render() {
    el.version.textContent = t("version", api.runtime.getManifest().version);
    renderShortcutTexts();
    for (const tick of Object.values(ticks)) renderTick(tick);
    for (const h of helps) if (!h.tip.hidden) placeTip(h);
  }

  // ---------------------------------------------------------------------------
  // Start

  async function start() {
    await initI18n();
    onLanguageChange(render);
    setupHelp();
    setupShortcut();
    await loadSettings();
    showSettings();
    await refreshShortcut();
    render();
  }

  start()
    .catch(() => {})
    .finally(() => {
      document.body.dataset.ready = "1";
      setTimeout(() => document.body.classList.add("animated"), 100);
    });
})();
