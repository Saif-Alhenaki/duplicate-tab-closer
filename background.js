// @ts-check
/*
 * background.js — the extension's engine.
 *
 * Owns: tab tracking, the last-used times, duplicate groups, the badge,
 * closing, auto-close, the undo list, the keyboard shortcut and every message
 * from the popup and settings page.
 *
 * Chrome runs this file as a service worker and loads matcher.js here.
 * Firefox runs it as a background script and lists matcher.js before it in
 * the manifest. Either way matchKey, groupKey and isSkippable are global.
 *
 * The worker can be stopped and woken at any time, so everything that must
 * survive lives in storage.session behind one in-memory copy, and every
 * handler waits for `ready` before it touches that copy.
 */
if (typeof importScripts === "function") importScripts("matcher.js");

(() => {
  const api = typeof browser !== "undefined" ? browser : chrome;

  /** @typedef {{ autoClose: boolean, showBadge: boolean, language: string }} Settings */
  /**
   * A closed tab, as much as Undo needs to bring it back.
   * @typedef {{ url: string, title: string, windowId: number, index: number, pinned: boolean, incognito: boolean, cookieStoreId?: string }} SavedTab
   */
  /** @typedef {{ kind: "manual" | "auto", time: number, tabs: SavedTab[] }} UndoEntry */
  /** @typedef {chrome.tabs.Tab & { id: number }} LiveTab */
  /** @typedef {{ key: string, tabs: LiveTab[] }} Group */

  /** @type {Settings} */
  const DEFAULTS = { autoClose: false, showBadge: true, language: "auto" };

  const STORE_LAST_USED = "lastUsed"; // tab id → time it was last used
  const STORE_KEYS = "settledKeys"; // tab id → group key when its address last settled
  const STORE_UNDO = "undo"; // the last close action
  const COMMAND = "close-duplicates";
  const SETTLE_MS = 1500; // an address counts as settled this long after its last change
  const MAX_SETTLE_TRIES = 40; // a page still loading is looked at again, for about a minute
  const UNDO_GRACE_MS = 10000; // pages reopened by Undo are never auto-closed this long
  const FIRST_SETTLE_MS = 60000; // a reopened or burst tab's first page is only remembered (at most this long)
  const RECENT_TAB_MS = 30000; // a tab in the background triggers auto-close only this soon after it opened
  const START_QUIET_MS = 20000; // no auto-close this long after the browser starts
  const BURST_QUIET_MS = 5000; // nor this long after a burst of new tabs (a restored window)
  const BURST_COUNT = 4; // this many new tabs …
  const BURST_WINDOW_MS = 1000; // … within this time make a burst
  const AUTO_MERGE_MS = 3000; // auto-closes this close together (from the first) share one Undo
  const BADGE_DELAY_MS = 150;
  const BADGE_COLOR = "#d93025";

  /** @type {Settings} */
  let settings = { ...DEFAULTS };
  /** @type {Map<number, number>} */
  const lastUsed = new Map();
  /** @type {Map<number, string>} */
  const settledKeys = new Map();
  /** @type {UndoEntry | null} */
  let undo = null;

  /** Pending "has the address settled?" timers, per tab. */
  /** @type {Map<number, ReturnType<typeof setTimeout>>} */
  const settleTimers = new Map();
  /** How many times each tab was found still loading when its timer ran. */
  /** @type {Map<number, number>} */
  const settleTries = new Map();
  /**
   * Tabs whose next settled page is only remembered and never closes anything:
   * tabs reopened by Undo and tabs that came in a burst. Value: when this lapses.
   * @type {Map<number, number>}
   */
  const quietTabs = new Map();
  /** Pages reopened by Undo: auto-close leaves every copy alone until the time stored. */
  /** @type {Map<string, number>} */
  const restoredKeys = new Map();
  /** When each tab was created (while this worker has been running). */
  /** @type {Map<number, number>} */
  const createdAt = new Map();
  /** The newest tabs, to spot a burst. */
  /** @type {Array<{ id: number, time: number }>} */
  let recentCreates = [];
  /** Until this time auto-close only remembers pages (browser start, bursts). */
  let quietUntil = 0;
  /**
   * Closing, Undo and auto-close checks run one at a time, so two copies can
   * never close each other and Undo never meets a half-finished close.
   */
  let chain = Promise.resolve();

  /**
   * Runs fn after everything queued before it.
   * @template T
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  function serial(fn) {
    const run = chain.then(fn);
    chain = run.then(
      () => {},
      () => {},
    );
    return run;
  }

  // ---------------------------------------------------------------------------
  // Keys and groups

  /** @type {Map<string, string>} */
  const keyCache = new Map();

  /**
   * The group key of a tab, cached because the same addresses come up on
   * every event (500+ tabs must stay smooth).
   * @param {chrome.tabs.Tab} tab
   */
  function keyOf(tab) {
    const cacheKey = (tab.incognito ? "p" : "n") + "|" + (tab.cookieStoreId || "") + "|" + (tab.pendingUrl || tab.url || "");
    let key = keyCache.get(cacheKey);
    if (key === undefined) {
      if (keyCache.size > 5000) keyCache.clear();
      key = groupKey(tab);
      keyCache.set(cacheKey, key);
    }
    return key;
  }

  /**
   * Tabs that can be counted and closed: real pages, not browser pages or
   * blank tabs, and not Firefox tabs hidden by a tab-group extension.
   * @param {chrome.tabs.Tab} tab
   * @returns {tab is LiveTab}
   */
  function countable(tab) {
    return tab.id !== undefined && tab.id >= 0 && !tab.hidden && !isSkippable(tab.pendingUrl || tab.url);
  }

  /**
   * Every page that is open more than once, each group's tabs in any order.
   * @param {chrome.tabs.Tab[]} tabs
   * @returns {Group[]}
   */
  function collectGroups(tabs) {
    /** @type {Map<string, LiveTab[]>} */
    const byKey = new Map();
    for (const t of tabs) {
      if (!countable(t)) continue;
      const key = keyOf(t);
      const list = byKey.get(key);
      if (list) list.push(t);
      else byKey.set(key, [t]);
    }
    /** @type {Group[]} */
    const groups = [];
    for (const [key, list] of byKey) if (list.length > 1) groups.push({ key, tabs: list });
    return groups;
  }

  /**
   * Duplicate groups with each group's most recently used tab first.
   * The tab on screen in the focused window always counts as the most recent,
   * and so does every other window's visible tab against a background tab.
   */
  async function findGroups() {
    const tabs = await api.tabs.query({ windowType: "normal" });
    const groups = collectGroups(tabs);
    let focusedWindow = -1;
    try {
      const w = await api.windows.getLastFocused();
      if (w && w.id !== undefined) focusedWindow = w.id;
    } catch {}
    const now = Date.now();
    /** @param {LiveTab} t */
    const rank = (t) =>
      t.active && t.windowId === focusedWindow ? Number.MAX_SAFE_INTEGER
        : t.active ? now
        : lastUsed.get(t.id) ?? t.lastAccessed ?? 0;
    for (const g of groups) g.tabs.sort((a, b) => rank(b) - rank(a));
    groups.sort((a, b) => b.tabs.length - a.tabs.length || rank(b.tabs[0]) - rank(a.tabs[0]));
    return groups;
  }

  // ---------------------------------------------------------------------------
  // Storage: one in-memory copy, one write queue

  let writeChain = Promise.resolve();
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let writeTimer;

  /** Writes the current state after a short pause, so bursts of events make one write. */
  function persistSoon() {
    clearTimeout(writeTimer);
    writeTimer = setTimeout(persistNow, 200);
  }

  /**
   * Writes a snapshot of the current state now. Writes run strictly one after
   * another, so a later snapshot can never be overwritten by an earlier one.
   */
  function persistNow() {
    clearTimeout(writeTimer);
    const data = {
      [STORE_LAST_USED]: Object.fromEntries(lastUsed),
      [STORE_KEYS]: Object.fromEntries(settledKeys),
      [STORE_UNDO]: undo,
    };
    writeChain = writeChain.then(() => api.storage.session.set(data)).catch(() => {});
    return writeChain;
  }

  /** @param {number} tabId */
  function touch(tabId) {
    lastUsed.set(tabId, Date.now());
    persistSoon();
  }

  const ready = init();

  async function init() {
    try {
      const stored = await api.storage.sync.get(DEFAULTS);
      settings = readSettings(stored);
    } catch {}

    /** @type {Record<string, any>} */
    let saved = {};
    try {
      saved = await api.storage.session.get([STORE_LAST_USED, STORE_KEYS, STORE_UNDO]);
    } catch {}
    const savedUsed = saved[STORE_LAST_USED] || {};
    const savedKeys = saved[STORE_KEYS];
    // No saved keys means a fresh browser session (or a fresh install or
    // update): every open tab's page counts as already settled, so tabs that
    // the browser restores at start-up never trigger auto-close.
    const fresh = !savedKeys;

    // The browser is busy restoring tabs right after it starts: stay quiet.
    if (fresh) quietUntil = Date.now() + START_QUIET_MS;

    let tabs = /** @type {chrome.tabs.Tab[]} */ ([]);
    try {
      tabs = await api.tabs.query({ windowType: "normal" });
    } catch {}
    for (const t of tabs) {
      if (t.id === undefined) continue;
      // Missing times come from the browser's own last-access time, never "now".
      const used = savedUsed[t.id];
      lastUsed.set(t.id, typeof used === "number" ? used : t.lastAccessed ?? 0);
      if (!countable(t)) continue;
      const known = savedKeys && savedKeys[t.id];
      if (typeof known === "string") settledKeys.set(t.id, known);
      // A tab we have never seen that is still loading is most likely the new
      // tab whose event woke us up: leave it unsettled so it is checked.
      else if (fresh || t.status === "complete") settledKeys.set(t.id, keyOf(t));
    }
    const savedUndo = saved[STORE_UNDO];
    if (savedUndo && Array.isArray(savedUndo.tabs)) undo = savedUndo;
    persistNow();
    scheduleBadge();
  }

  /**
   * @param {Record<string, any>} stored
   * @returns {Settings}
   */
  function readSettings(stored) {
    return {
      autoClose: typeof stored.autoClose === "boolean" ? stored.autoClose : DEFAULTS.autoClose,
      showBadge: typeof stored.showBadge === "boolean" ? stored.showBadge : DEFAULTS.showBadge,
      language: typeof stored.language === "string" ? stored.language : DEFAULTS.language,
    };
  }

  // ---------------------------------------------------------------------------
  // Badge

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let badgeTimer;

  function scheduleBadge() {
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(updateBadge, BADGE_DELAY_MS);
  }

  /** The badge number: how many tabs "Close duplicates" would close now. */
  async function updateBadge() {
    await ready;
    let n = 0;
    try {
      for (const g of collectGroups(await api.tabs.query({ windowType: "normal" }))) n += g.tabs.length - 1;
    } catch {}
    const text = settings.showBadge && n > 0 ? String(n) : "";
    try {
      await api.action.setBadgeText({ text });
      if (text) {
        await api.action.setBadgeBackgroundColor({ color: BADGE_COLOR });
        if (api.action.setBadgeTextColor) await api.action.setBadgeTextColor({ color: "#ffffff" });
      }
    } catch {}
  }

  // ---------------------------------------------------------------------------
  // Closing and Undo

  /**
   * Saves the tabs to the undo list first, then closes them one by one, so a
   * tab that is already gone never stops the rest.
   * @param {LiveTab[]} tabs
   * @param {"manual" | "auto"} kind
   * @returns {Promise<number>} how many tabs closed
   */
  async function closeTabs(tabs, kind) {
    if (!tabs.length) return 0;
    /** @type {SavedTab[]} */
    const saved = tabs.map((t) => ({
      url: t.pendingUrl || t.url || "",
      title: t.title || "",
      windowId: t.windowId,
      index: t.index,
      pinned: !!t.pinned,
      incognito: !!t.incognito,
      cookieStoreId: t.cookieStoreId,
    }));
    const previous = undo;
    const now = Date.now();
    const merge = kind === "auto" && previous !== null && previous.kind === "auto" && now - previous.time < AUTO_MERGE_MS;
    const earlier = merge && previous ? previous.tabs : [];
    // A merged entry keeps the time of its first close, so a steady stream of
    // auto-closes still splits into separate Undo steps.
    const time = merge && previous ? previous.time : now;
    /** @type {UndoEntry} */
    const entry = { kind, time, tabs: [...earlier, ...saved] };
    undo = entry;
    await persistNow();

    const results = await Promise.allSettled(tabs.map((t) => api.tabs.remove(t.id)));
    const closed = saved.filter((_, i) => results[i].status === "fulfilled");
    // A tab that could not be closed (already gone) must not come back on Undo.
    if (closed.length !== saved.length && undo === entry) {
      undo = closed.length || merge ? { kind, time, tabs: [...earlier, ...closed] } : previous;
      persistNow();
    }
    scheduleBadge();
    return closed.length;
  }

  /**
   * "Close duplicates": in each group keep the most recently used tab.
   * keepPinned: in a group with a pinned tab, close only the non-pinned ones.
   * @param {"default" | "keepPinned"} mode
   */
  async function closeDuplicates(mode) {
    /** @type {LiveTab[]} */
    const victims = [];
    for (const g of await findGroups()) {
      if (mode === "keepPinned" && g.tabs.some((t) => t.pinned)) {
        victims.push(...g.tabs.filter((t) => !t.pinned));
      } else {
        victims.push(...g.tabs.slice(1));
      }
    }
    return closeTabs(victims, "manual");
  }

  /**
   * Closes the copies of one page and keeps its most recently used tab.
   * @param {string} key
   */
  async function closeGroup(key) {
    const g = (await findGroups()).find((x) => x.key === key);
    return g ? closeTabs(g.tabs.slice(1), "manual") : 0;
  }

  /**
   * Reopens the tabs of the last close action in their windows and places,
   * pinned again. A window that is gone gets a new window.
   * @returns {Promise<number>} how many tabs came back
   */
  async function restoreUndo() {
    const entry = undo;
    if (!entry || !entry.tabs.length) return 0;
    undo = null;
    await persistNow();

    const until = Date.now() + UNDO_GRACE_MS;
    const firstSettleBy = Date.now() + FIRST_SETTLE_MS;
    // Mark the pages first: their tabs' events may arrive before tabs.create returns.
    for (const s of entry.tabs) restoredKeys.set(groupKey(s), until);

    /** @type {Set<number>} */
    let openWindows = new Set();
    try {
      openWindows = new Set((await api.windows.getAll()).map((w) => w.id ?? -1));
    } catch {}
    /** @type {Map<number, number>} closed window → its replacement */
    const replacement = new Map();
    // In each window, lowest place first, so every tab lands where it was.
    const order = [...entry.tabs].sort((a, b) => a.windowId - b.windowId || a.index - b.index);
    let restored = 0;
    for (const s of order) {
      try {
        /** @type {number | undefined} */
        let tabId;
        const windowId = openWindows.has(s.windowId) ? s.windowId : replacement.get(s.windowId);
        if (windowId === undefined) {
          const w = await api.windows.create({ url: s.url, incognito: s.incognito, focused: false });
          if (w && w.id !== undefined) replacement.set(s.windowId, w.id);
          tabId = w && w.tabs && w.tabs[0] ? w.tabs[0].id : undefined;
          if (tabId !== undefined && s.pinned) await api.tabs.update(tabId, { pinned: true });
        } else {
          tabId = (await createTab(s, windowId)).id;
        }
        if (tabId !== undefined) quietTabs.set(tabId, firstSettleBy);
        restored++;
      } catch {}
    }
    scheduleBadge();
    return restored;
  }

  /**
   * @param {SavedTab} s
   * @param {number} windowId
   * @returns {Promise<chrome.tabs.Tab>}
   */
  async function createTab(s, windowId) {
    /** @type {chrome.tabs.CreateProperties} */
    const props = { windowId, index: s.index, url: s.url, pinned: s.pinned, active: false };
    const container = s.cookieStoreId;
    if (container && container !== "firefox-default" && container !== "firefox-private") {
      // Firefox may refuse a container without the cookies permission; then
      // the page still comes back, in the default container.
      try {
        return await api.tabs.create({ ...props, cookieStoreId: container });
      } catch {}
    }
    return api.tabs.create(props);
  }

  // ---------------------------------------------------------------------------
  // Auto-close

  /**
   * The tab's address changed: check it once it has settled (load complete,
   * or SETTLE_MS after the last change, whichever comes first).
   * @param {number} tabId
   * @param {number} [tries]  how many times it was already found still loading
   */
  function watchTab(tabId, tries = 0) {
    clearTimeout(settleTimers.get(tabId));
    settleTries.set(tabId, tries);
    settleTimers.set(tabId, setTimeout(() => settle(tabId), SETTLE_MS));
  }

  /** @param {number} tabId */
  function settle(tabId) {
    clearTimeout(settleTimers.get(tabId));
    settleTimers.delete(tabId);
    serial(() => autoCloseFor(tabId)).catch(() => {});
  }

  /**
   * A new tab: remember when it came, and spot a burst of new tabs (a restored
   * window or session). Tabs that arrive while it is quiet only have their
   * first page remembered.
   * @param {number} tabId
   */
  function noteCreated(tabId) {
    const now = Date.now();
    for (const [id, time] of createdAt) if (now - time > RECENT_TAB_MS) createdAt.delete(id);
    createdAt.set(tabId, now);
    recentCreates = recentCreates.filter((c) => now - c.time <= BURST_WINDOW_MS);
    recentCreates.push({ id: tabId, time: now });
    if (recentCreates.length >= BURST_COUNT) quietUntil = Math.max(quietUntil, now + BURST_QUIET_MS);
    if (now < quietUntil) for (const c of recentCreates) quietTabs.set(c.id, now + FIRST_SETTLE_MS);
  }

  /** @param {number} now  forgets guards whose time has passed */
  function pruneGuards(now) {
    for (const [id, time] of quietTabs) if (time <= now) quietTabs.delete(id);
    for (const [key, time] of restoredKeys) if (time <= now) restoredKeys.delete(key);
  }

  /**
   * @param {number} tabId
   * @param {string} key
   * @param {number} now
   */
  function isGuarded(tabId, key, now) {
    return (quietTabs.get(tabId) ?? 0) > now || (restoredKeys.get(key) ?? 0) > now;
  }

  /**
   * A Firefox container tab. Undo can't always bring one back in its
   * container, so auto-close never touches them.
   * @param {chrome.tabs.Tab} tab
   */
  function inContainer(tab) {
    const c = tab.cookieStoreId;
    return !!c && c !== "firefox-default" && c !== "firefox-private";
  }

  /**
   * A tab's address has settled. If the user just went to a page that is
   * already open, close the OLD copies and keep this one. Never closed: the
   * tab on screen in any window, a pinned tab, a tab playing sound, a tab whose
   * own page is still changing, container tabs and tabs in popup or app
   * windows. When anything is unclear, nothing closes.
   * @param {number} tabId
   */
  async function autoCloseFor(tabId) {
    // A newer change of this tab is already waiting: that check decides.
    if (settleTimers.has(tabId)) return;
    const now = Date.now();
    pruneGuards(now);
    /** @type {chrome.tabs.Tab} */
    let tab;
    try {
      tab = await api.tabs.get(tabId);
    } catch {
      return; // closed meanwhile
    }
    if (!countable(tab)) {
      settledKeys.delete(tabId);
      persistSoon();
      return;
    }
    // Still loading or about to go elsewhere: look again shortly. A page that
    // never finishes is remembered but closes nothing.
    const tries = settleTries.get(tabId) ?? 0;
    settleTries.delete(tabId);
    const loading = !tab.discarded && (!!tab.pendingUrl || tab.status !== "complete");
    if (loading && tries < MAX_SETTLE_TRIES) {
      watchTab(tabId, tries + 1);
      return;
    }
    const key = keyOf(tab);
    const before = settledKeys.get(tabId);
    settledKeys.set(tabId, key);
    persistSoon();
    // The first page of a tab reopened by Undo or opened in a burst.
    const quiet = quietTabs.delete(tabId);
    // Still the same page (an anchor, a reload, a redirect back): nothing new.
    if (before === key || quiet || loading || tab.discarded) return;
    if (!settings.autoClose || now < quietUntil || !navigator.onLine) return;
    // Only a page the user just went to: in the tab on screen, or in a tab
    // opened moments ago (not a background tab that wandered there itself).
    if (!tab.active && now - (createdAt.get(tabId) ?? 0) > RECENT_TAB_MS) return;
    if (inContainer(tab) || isGuarded(tabId, key, now)) return;

    const all = await api.tabs.query({ windowType: "normal" });
    if (!all.some((t) => t.id === tabId)) return; // a popup or app window
    const victims = all.filter(countable).filter(
      (t) =>
        t.id !== tabId &&
        keyOf(t) === key &&
        settledKeys.get(t.id) === key &&
        !settleTimers.has(t.id) &&
        !t.active &&
        !t.pinned &&
        !t.audible &&
        !isGuarded(t.id, key, now),
    );
    if (victims.length) await closeTabs(victims, "auto");
  }

  // ---------------------------------------------------------------------------
  // Messages from the popup and the settings page

  /**
   * @param {chrome.tabs.Tab} t
   */
  function hostOf(t) {
    try {
      const u = new URL(t.pendingUrl || t.url || "");
      if (u.protocol === "file:") return "file";
      return u.hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }

  /**
   * Only icons the browser already holds as data: addresses are passed on:
   * loading a site's icon from the web would be a network request.
   * @param {string | undefined} url
   */
  function localIcon(url) {
    return url && url.startsWith("data:image/") ? url : "";
  }

  async function getStatus() {
    const groups = await findGroups();
    let count = 0;
    for (const g of groups) count += g.tabs.length - 1;
    return {
      count,
      autoClose: settings.autoClose,
      undoCount: undo ? undo.tabs.length : 0,
      groups: groups.map((g) => {
        const top = g.tabs[0];
        return {
          key: g.key,
          title: top.title || top.pendingUrl || top.url || "",
          favIconUrl: localIcon(top.favIconUrl),
          // the popup asks Chrome's own icon store for this page's icon (Chromium only)
          pageUrl: top.url || top.pendingUrl || "",
          host: hostOf(top),
          tabs: g.tabs.map((t) => ({ id: t.id, title: t.title || "", windowId: t.windowId, pinned: !!t.pinned })),
        };
      }),
    };
  }

  /** @param {number} id */
  async function focusTab(id) {
    const t = await api.tabs.update(id, { active: true });
    if (t && t.windowId !== undefined) await api.windows.update(t.windowId, { focused: true });
    return true;
  }

  /** @param {any} msg */
  async function handle(msg) {
    await ready;
    switch (msg && msg.type) {
      case "getStatus":
        return getStatus();
      case "closeDuplicates": {
        const mode = msg.mode === "keepPinned" ? "keepPinned" : "default";
        return { closed: await serial(() => closeDuplicates(mode)) };
      }
      case "closeGroup":
        return { closed: await serial(() => closeGroup(String(msg.key))) };
      case "focusTab":
        return { ok: await focusTab(Number(msg.id)) };
      case "undo":
        return { restored: await serial(restoreUndo) };
      case "getUndo":
        return { count: undo ? undo.tabs.length : 0, time: undo ? undo.time : 0 };
      default:
        return { error: "unknown message" };
    }
  }

  api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (sender.id !== api.runtime.id) return false;
    handle(msg).then(sendResponse, (e) => sendResponse({ error: String(e) }));
    return true; // the answer comes later
  });

  // ---------------------------------------------------------------------------
  // Browser events

  api.tabs.onActivated.addListener(async ({ tabId }) => {
    await ready;
    touch(tabId);
  });

  api.windows.onFocusChanged.addListener(async (windowId) => {
    if (windowId === api.windows.WINDOW_ID_NONE) return;
    await ready;
    try {
      const [t] = await api.tabs.query({ active: true, windowId });
      if (t && t.id !== undefined) touch(t.id);
    } catch {}
  });

  api.tabs.onCreated.addListener(async (tab) => {
    await ready;
    if (tab.id === undefined) return;
    touch(tab.id);
    noteCreated(tab.id);
    if (countable(tab)) watchTab(tab.id);
    scheduleBadge();
  });

  api.tabs.onUpdated.addListener(async (tabId, info) => {
    if (!info.url && !info.status) return;
    await ready;
    if (info.url) watchTab(tabId);
    if (info.status === "complete" && settleTimers.has(tabId)) settle(tabId);
    scheduleBadge();
  });

  api.tabs.onRemoved.addListener(async (tabId) => {
    await ready;
    lastUsed.delete(tabId);
    settledKeys.delete(tabId);
    clearTimeout(settleTimers.get(tabId));
    settleTimers.delete(tabId);
    settleTries.delete(tabId);
    quietTabs.delete(tabId);
    createdAt.delete(tabId);
    persistSoon();
    scheduleBadge();
  });

  // Chrome swaps in a pre-loaded tab under a new id; carry its history over.
  api.tabs.onReplaced.addListener(async (addedTabId, removedTabId) => {
    await ready;
    const used = lastUsed.get(removedTabId);
    if (used !== undefined) lastUsed.set(addedTabId, used);
    const key = settledKeys.get(removedTabId);
    if (key !== undefined) settledKeys.set(addedTabId, key);
    lastUsed.delete(removedTabId);
    settledKeys.delete(removedTabId);
    watchTab(addedTabId);
    persistSoon();
    scheduleBadge();
  });

  api.commands.onCommand.addListener(async (command) => {
    if (command !== COMMAND) return;
    await ready;
    await serial(() => closeDuplicates("default"));
  });

  api.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "sync") return;
    await ready;
    /** @type {Record<string, any>} */
    const next = { ...settings };
    for (const name of Object.keys(DEFAULTS)) if (changes[name]) next[name] = changes[name].newValue;
    settings = readSettings(next);
    if (changes.showBadge) scheduleBadge();
  });

  // Install and update (also from 1.1.0): add any missing setting with its
  // default, and leave everything else alone.
  api.runtime.onInstalled.addListener(async () => {
    try {
      const have = await api.storage.sync.get(Object.keys(DEFAULTS));
      /** @type {Record<string, any>} */
      const missing = {};
      for (const [name, value] of Object.entries(DEFAULTS)) if (!(name in have)) missing[name] = value;
      if (Object.keys(missing).length) await api.storage.sync.set(missing);
    } catch {}
    scheduleBadge();
  });

  api.runtime.onStartup.addListener(scheduleBadge);
})();
