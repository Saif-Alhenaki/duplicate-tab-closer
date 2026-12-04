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
 *                and assign the same object to globalThis.browser
 *   fail         "throw": sendMessage rejects; "error": it answers { error }
 *
 * It records for tests: globalThis.__SENT__ (every runtime message) and
 * globalThis.__CALLS__ (other calls: { call, args }).
 */
(() => {
  const cfg = globalThis.__FAKE__ || {};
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
      getManifest: () => ({ version: "2.0.0" }),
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

  globalThis.chrome = fake;
  if (cfg.firefox) globalThis.browser = fake;
})();
