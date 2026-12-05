/*
 * dev/fake-api.js — a fake browser extension API for previewing the popup and
 * the settings page in a normal page (dev tooling, never shipped).
 *
 * Load it after setting globalThis.__FAKE__ (a plain config object):
 *   status       what { type: "getStatus" } answers: { count, autoClose, undoCount, groups }
 *   storage      start values of storage.sync (and storage.local), e.g. { language: "ar" }
 *   uiLanguage   what i18n.getUILanguage() returns (default "en")
 *   shortcut     the shortcut commands.getAll() reports (default "Alt+Shift+D"; null = none)
 *   firefox      true: also offer commands.update / reset / openShortcutSettings
 *                and assign the same object to globalThis.browser; also no "favicon"
 *                permission in getManifest() and runtime.getBrowserInfo exists (Firefox look)
 *   fail         "throw": sendMessage rejects; "error": it answers { error }
 *
 *   named        { name: config }: a frame loaded with ?fake=name uses that config instead
 *                (for pages that show several frames with different languages and themes)
 *   dark         true: unwrap the prefers-color-scheme: dark rules so this page renders dark
 *                whatever the browser prefers (used by frames inside the store pictures)
 *
 * Without firefox, getManifest() reports the "favicon" permission, so the popup asks for icons at
 * getURL("/_favicon/") (a path on the local preview server, see dev/shoot.mjs).
 *
 * It records for tests: globalThis.__SENT__ (every runtime message) and
 * globalThis.__CALLS__ (other calls: { call, args }).
 */
(() => {
  const base = globalThis.__FAKE__ || {};
  // an init script may run before the frame has its final address, so also ask the <iframe> element
  let search = location.search;
  try {
    if (!search && globalThis.frameElement) search = new URL(globalThis.frameElement.src).search;
  } catch {}
  const wanted = new URLSearchParams(search).get("fake");
  const cfg = wanted && base.named && base.named[wanted] ? base.named[wanted] : base;
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const DEFAULT_SHORTCUT = "Alt+Shift+D";

  /** @type {any[]} */
  globalThis.__SENT__ = [];
  /** @type {any[]} */
  globalThis.__CALLS__ = [];
  const record = (call, ...args) => globalThis.__CALLS__.push({ call, args: clone(args) });

  // --- status -------------------------------------------------------------
  const status = clone(cfg.status) || { count: 0, autoClose: false, undoCount: 0, groups: [] };
  status.groups = status.groups || [];
  status.count = status.count ?? status.groups.reduce((n, g) => n + g.tabs.length - 1, 0);
  status.undoCount = status.undoCount || 0;
  /** Groups taken away by the last closes, so Undo can bring them back. */
  let removed = [];

  function takeAway(groups) {
    removed = removed.concat(groups);
    status.groups = status.groups.filter((g) => !groups.includes(g));
    const closed = groups.reduce((n, g) => n + g.tabs.length - 1, 0);
    status.count = Math.max(0, status.count - closed);
    status.undoCount = removed.reduce((n, g) => n + g.tabs.length - 1, 0);
    return closed;
  }

  function answer(msg) {
    switch (msg && msg.type) {
      case "getStatus":
        return clone(status);
      case "closeDuplicates":
        removed = [];
        return { closed: takeAway(status.groups.slice()) };
      case "closeGroup": {
        const g = status.groups.find((x) => x.key === msg.key);
        removed = [];
        return { closed: g ? takeAway([g]) : 0 };
      }
      case "focusTab":
        return { ok: true };
      case "undo": {
        const restored = status.undoCount;
        status.groups = status.groups.concat(removed);
        status.count += removed.reduce((n, g) => n + g.tabs.length - 1, 0);
        removed = [];
        status.undoCount = 0;
        return { restored };
      }
      default:
        return { error: "unknown message" };
    }
  }

  // --- storage ------------------------------------------------------------
  const listeners = [];
  const areas = { sync: clone(cfg.storage) || {}, local: clone(cfg.storage) || {} };

  function makeArea(name) {
    const data = areas[name];
    return {
      async get(keys) {
        if (keys === null || keys === undefined) return clone(data);
        if (typeof keys === "string") return keys in data ? { [keys]: clone(data[keys]) } : {};
        if (Array.isArray(keys)) {
          const out = {};
          for (const k of keys) if (k in data) out[k] = clone(data[k]);
          return out;
        }
        const out = {};
        for (const k of Object.keys(keys)) out[k] = k in data ? clone(data[k]) : clone(keys[k]);
        return out;
      },
      async set(items) {
        const changes = {};
        for (const [k, v] of Object.entries(items)) {
          changes[k] = { oldValue: clone(data[k]), newValue: clone(v) };
          data[k] = clone(v);
        }
        record("storage." + name + ".set", items);
        for (const fn of listeners.slice()) fn(clone(changes), name);
      },
    };
  }

  // --- commands -----------------------------------------------------------
  let shortcut = cfg.shortcut !== undefined ? cfg.shortcut : DEFAULT_SHORTCUT;
  const commands = {
    async getAll() {
      return [{ name: "close-duplicates", shortcut: shortcut ?? "", description: "Close duplicate tabs" }];
    },
  };
  if (cfg.firefox) {
    commands.update = async (detail) => {
      record("commands.update", detail);
      if (detail && "shortcut" in detail) shortcut = detail.shortcut;
    };
    commands.reset = async (name) => {
      record("commands.reset", name);
      shortcut = DEFAULT_SHORTCUT;
    };
    commands.openShortcutSettings = async () => {
      record("commands.openShortcutSettings");
    };
  }

  // --- the object ---------------------------------------------------------
  const fake = {
    runtime: {
      id: "fake",
      async sendMessage(msg) {
        globalThis.__SENT__.push(clone(msg));
        if (cfg.fail === "throw") throw new Error("Could not establish connection. Receiving end does not exist.");
        if (cfg.fail === "error") return { error: "fake failure" };
        return answer(msg);
      },
      getURL: (p) => "/" + String(p).replace(/^\//, ""),
      async openOptionsPage() {
        record("runtime.openOptionsPage");
      },
      getManifest: () => ({
        version: "2.0.0",
        permissions: cfg.firefox ? ["tabs", "storage"] : ["tabs", "storage", "favicon"],
      }),
    },
    storage: {
      sync: makeArea("sync"),
      local: makeArea("local"),
      onChanged: { addListener: (fn) => listeners.push(fn) },
    },
    i18n: { getUILanguage: () => cfg.uiLanguage || "en" },
    commands,
    tabs: {
      async create(props) {
        record("tabs.create", props);
        return { id: 1, ...clone(props) };
      },
    },
  };

  if (cfg.firefox) fake.runtime.getBrowserInfo = async () => ({ name: "Firefox", version: "115.11" });

  if (cfg.dark) {
    const forceDark = () => {
      document.documentElement.style.colorScheme = "dark";
      for (const sheet of Array.from(document.styleSheets)) {
        const rules = sheet.cssRules;
        for (let i = rules.length - 1; i >= 0; i--) {
          const r = rules[i];
          if (!(r instanceof CSSMediaRule) || !/prefers-color-scheme:\s*dark/.test(r.conditionText)) continue;
          const inner = Array.from(r.cssRules).map((x) => x.cssText);
          sheet.deleteRule(i);
          inner.reverse().forEach((t) => sheet.insertRule(t, i));
        }
      }
    };
    // the page may not exist yet when this runs, so retry for a few seconds (the rewrite is safe to repeat)
    let tries = 0;
    const timer = setInterval(() => {
      if (document.documentElement) forceDark();
      if (++tries > 100) clearInterval(timer);
    }, 50);
  }

  globalThis.chrome = fake;
  if (cfg.firefox) globalThis.browser = fake;
})();
