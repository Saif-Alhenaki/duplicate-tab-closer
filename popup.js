// @ts-check
/*
 * popup.js — the toolbar popup: the duplicate groups, close buttons and undo.
 * Texts come from i18n.js (t / tp). Nothing here loads anything from the web.
 */
(() => {
  const api = typeof browser !== "undefined" ? browser : chrome;

  /** @typedef {{ id: number, title: string, windowId: number, pinned: boolean }} TabInfo */
  /** @typedef {{ key: string, title: string, favIconUrl: string, pageUrl: string, host: string, tabs: TabInfo[] }} Group */
  /** @typedef {{ count: number, autoClose: boolean, undoCount: number, groups: Group[] }} Status */
  /** @typedef {{ kind: "closed" | "reopened", n: number }} Bar */

  const REOPENED_MS = 2500;
  const LETTER_COLORS = 8;

  /**
   * @template {HTMLElement} T
   * @param {string} id
   * @param {{ new (): T, prototype: T }} Type
   * @returns {T}
   */
  function byId(id, Type) {
    const el = document.getElementById(id);
    if (!(el instanceof Type)) throw new Error("popup.html: missing #" + id);
    return el;
  }

  const el = {
    summary: byId("summary", HTMLDivElement),
    count: byId("count", HTMLDivElement),
    sub: byId("sub", HTMLDivElement),
    settingsBtn: byId("settingsBtn", HTMLButtonElement),
    groups: byId("groups", HTMLElement),
    list: byId("list", HTMLUListElement),
    empty: byId("empty", HTMLDivElement),
    error: byId("error", HTMLParagraphElement),
    undoBar: byId("undoBar", HTMLDivElement),
    undoText: byId("undoText", HTMLSpanElement),
    undoBtn: byId("undoBtn", HTMLButtonElement),
    closeAll: byId("closeAll", HTMLButtonElement),
    keepPinned: byId("closeKeepPinned", HTMLButtonElement),
    autoClose: byId("autoCloseLine", HTMLButtonElement),
  };

  const state = {
    /** @type {Status | null} */
    status: null,
    /** The extension did not answer. */
    error: false,
    /** A close or undo is running: further clicks are ignored. */
    busy: false,
    /** @type {Bar | null} */
    bar: null,
  };
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let reopenTimer;

  // ---------------------------------------------------------------------------
  // Talking to the background

  /**
   * Sends a message. Returns the reply, or null when the extension did not
   * answer (the call threw, or the reply was empty or { error }).
   * @param {Record<string, unknown>} msg
   * @returns {Promise<any>}
   */
  async function send(msg) {
    try {
      const reply = await api.runtime.sendMessage(msg);
      if (!reply || typeof reply !== "object" || reply.error) return null;
      return reply;
    } catch {
      return null;
    }
  }

  /**
   * Makes a status from a reply, tolerating missing fields.
   * @param {any} r
   * @returns {Status | null}
   */
  function readStatus(r) {
    if (!r || !Array.isArray(r.groups)) return null;
    /** @type {Group[]} */
    const groups = [];
    for (const g of r.groups) {
      if (!g || !Array.isArray(g.tabs) || g.tabs.length === 0) continue;
      groups.push({
        key: String(g.key),
        title: typeof g.title === "string" ? g.title : "",
        favIconUrl: typeof g.favIconUrl === "string" ? g.favIconUrl : "",
        pageUrl: typeof g.pageUrl === "string" ? g.pageUrl : "",
        host: typeof g.host === "string" ? g.host : "",
        tabs: g.tabs,
      });
    }
    return {
      count: Math.max(0, Number(r.count) || 0),
      autoClose: !!r.autoClose,
      undoCount: Math.max(0, Number(r.undoCount) || 0),
      groups,
    };
  }

  /** Fetches the status and draws it. Returns false when the extension did not answer. */
  async function refresh() {
    const status = readStatus(await send({ type: "getStatus" }));
    if (status) {
      state.status = status;
      state.error = false;
    } else {
      state.error = true;
    }
    render();
    return !state.error;
  }

  // ---------------------------------------------------------------------------
  // Drawing

  /** The host without a leading "www.", so every www site does not get a "W". @param {string} host */
  function bareHost(host) {
    return host.replace(/^www\./i, "") || host;
  }

  /** @param {string} host */
  function letterOf(host) {
    const first = Array.from(bareHost(host))[0];
    return first ? first.toLocaleUpperCase() : "?";
  }

  /** @param {string} s */
  function hashOf(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0;
    return h;
  }

  /** @param {string} host */
  function makeLetter(host) {
    const circle = document.createElement("span");
    circle.className = "letter c" + (hashOf(bareHost(host)) % LETTER_COLORS);
    circle.textContent = letterOf(host);
    return circle;
  }

  // ---------------------------------------------------------------------------
  // Site icons
  //
  // Chrome and other Chromium browsers: the icon comes from the browser's own
  // icon store through the "favicon" permission, at a local extension address
  // (/_favicon/?pageUrl=...&size=32) — never a network request. For a page it
  // holds no icon for, the store answers with its grey globe; that answer is
  // spotted by comparing it with the answer for an address nobody has visited,
  // and the letter circle is shown instead.
  // Firefox has no icon store (its package has no "favicon" permission): only
  // icons the browser already holds as data: images are shown there.

  const ICON_SIZE = 32; // twice the shown 16 px, for sharp icons
  const NO_ICON_PAGE = "https://duplicate-tab-closer.invalid/";

  const hasIconStore = (() => {
    try {
      if ("getBrowserInfo" in api.runtime) return false; // Firefox
      const permissions = /** @type {string[]} */ (api.runtime.getManifest().permissions || []);
      return permissions.includes("favicon");
    } catch {
      return false;
    }
  })();

  /** @type {Map<string, Promise<string>>} page address → a blob: address of its icon, or "" when the store has none */
  const storeIcons = new Map();
  /** @type {Promise<Uint8Array | null> | null} the store's answer for a page it holds no icon for */
  let noIcon = null;
  /** @type {Promise<void>[]} icons of the last drawing still on their way */
  let iconJobs = [];

  /**
   * The icon store's answer for a page; null when it did not answer.
   * @param {string} pageUrl
   * @returns {Promise<Blob | null>}
   */
  async function fetchStoreIcon(pageUrl) {
    try {
      const url = new URL(api.runtime.getURL("/_favicon/"), location.href);
      url.searchParams.set("pageUrl", pageUrl);
      url.searchParams.set("size", String(ICON_SIZE));
      const r = await fetch(url.href);
      if (!r.ok) return null;
      const blob = await r.blob();
      return blob.size > 0 ? blob : null;
    } catch {
      return null;
    }
  }

  /** @param {Blob} blob */
  async function bytesOf(blob) {
    return new Uint8Array(await blob.arrayBuffer());
  }

  /**
   * @param {Uint8Array} a
   * @param {Uint8Array} b
   */
  function sameBytes(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  /**
   * A page's icon from the browser's icon store, as an address an <img> can show;
   * "" when the store holds none (or did not answer). Asked once per page while the popup is open.
   * @param {string} pageUrl
   * @returns {Promise<string>}
   */
  function storeIcon(pageUrl) {
    let found = storeIcons.get(pageUrl);
    if (!found) {
      found = (async () => {
        if (!noIcon) noIcon = fetchStoreIcon(NO_ICON_PAGE).then((b) => (b ? bytesOf(b) : null));
        const [blob, globe] = await Promise.all([fetchStoreIcon(pageUrl), noIcon]);
        // without the globe to compare with, a real icon can't be told from it: letter circle
        if (!blob || !globe || sameBytes(await bytesOf(blob), globe)) return "";
        return URL.createObjectURL(blob);
      })().catch(() => "");
      storeIcons.set(pageUrl, found);
    }
    return found;
  }

  /**
   * Puts a picture into the icon place, or the letter circle when there is none
   * or it fails to load. Settles once the picture has loaded or failed.
   * @param {HTMLElement} wrap
   * @param {string} src
   * @param {string} host
   * @returns {Promise<void>}
   */
  function showIcon(wrap, src, host) {
    if (!src) {
      wrap.replaceChildren(makeLetter(host));
      return Promise.resolve();
    }
    const img = document.createElement("img");
    img.className = "fav";
    img.width = 16;
    img.height = 16;
    img.alt = "";
    /** @type {Promise<void>} */
    const settled = new Promise((resolve) => {
      img.addEventListener("load", () => resolve(), { once: true });
      img.addEventListener(
        "error",
        () => {
          img.replaceWith(makeLetter(host));
          resolve();
        },
        { once: true },
      );
    });
    img.src = src;
    wrap.replaceChildren(img);
    return settled;
  }

  /** @param {Group} g */
  function makeIcon(g) {
    const wrap = document.createElement("span");
    wrap.className = "icon";
    wrap.setAttribute("aria-hidden", "true");
    // An icon the browser already holds as a data: image; loading a site's icon address would be a network request.
    const held = g.favIconUrl.startsWith("data:image/") ? g.favIconUrl : "";
    if (hasIconStore && g.pageUrl) {
      // the place stays empty (same size) for the moment the local store takes to answer
      iconJobs.push(storeIcon(g.pageUrl).then((src) => showIcon(wrap, src || held, g.host)));
    } else {
      iconJobs.push(showIcon(wrap, held, g.host));
    }
    return wrap;
  }

  /**
   * @param {Group} g
   * @param {number} index
   */
  function makeRow(g, index) {
    const li = document.createElement("li");
    li.className = "row";

    const main = document.createElement("button");
    main.type = "button";
    main.className = "row-main";
    main.title = t("goToTab");
    main.addEventListener("click", () => onGoToTab(g));

    const texts = document.createElement("span");
    texts.className = "texts";
    const title = document.createElement("span");
    title.className = "page-title";
    title.id = "gt" + index;
    title.dir = "auto";
    title.textContent = g.title || t("untitled");
    const host = document.createElement("span");
    host.className = "page-host";
    host.dir = "auto";
    host.textContent = g.host;
    const copies = g.tabs.length;
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.dir = "ltr";
    badge.setAttribute("role", "img");
    badge.setAttribute("aria-label", tp("copies", copies));
    badge.textContent = "×" + copies;

    // The copy count sits on the site line, so the title gets the full width.
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.append(host, badge);
    texts.append(title, meta);

    main.append(makeIcon(g), texts);

    const close = document.createElement("button");
    close.type = "button";
    close.className = "row-close";
    close.textContent = t("closeCopies");
    close.title = t("closeCopiesTitle");
    close.setAttribute("aria-describedby", title.id);
    close.addEventListener("click", () => onCloseGroup(g, index));

    li.append(main, close);
    return li;
  }

  function renderBar() {
    const bar = state.bar;
    el.undoBar.hidden = !bar;
    if (!bar) return;
    el.undoText.textContent = tp(bar.kind === "closed" ? "closedTabs" : "reopenedTabs", bar.n);
    el.undoBtn.hidden = bar.kind !== "closed";
  }

  function render() {
    const status = state.status;
    const failed = state.error || !status;
    const groups = !failed && status ? status.groups : [];
    const count = !failed && status ? status.count : 0;

    el.summary.hidden = failed;
    el.count.textContent = String(count);
    el.count.classList.toggle("zero", count === 0);
    el.sub.textContent = tp("popupCount", count);

    el.error.hidden = !failed;
    if (failed) el.error.textContent = t("errorNoConnection");
    el.empty.hidden = failed || groups.length > 0;
    el.groups.hidden = failed || groups.length === 0;
    iconJobs = [];
    if (!el.groups.hidden) {
      const scroll = el.list.scrollTop;
      el.list.replaceChildren(...groups.map(makeRow));
      el.list.scrollTop = scroll;
    } else {
      el.list.replaceChildren();
    }

    el.closeAll.disabled = failed || count === 0;
    el.keepPinned.disabled = failed || count === 0;
    el.autoClose.hidden = failed;
    if (status) el.autoClose.textContent = t(status.autoClose ? "autoCloseOn" : "autoCloseOff");
    renderBar();
  }

  /** After a redraw: if the focused element vanished or was disabled, move focus somewhere sensible. */
  function ensureFocus() {
    const active = document.activeElement;
    if (active && active !== document.body && document.body.contains(active) && !(active instanceof HTMLButtonElement && active.disabled)) {
      return;
    }
    if (!el.undoBar.hidden && !el.undoBtn.hidden) el.undoBtn.focus();
    else if (!el.closeAll.disabled) el.closeAll.focus();
    else el.settingsBtn.focus();
  }

  // ---------------------------------------------------------------------------
  // Actions

  function openSettings() {
    (async () => {
      try {
        await api.runtime.openOptionsPage();
        window.close();
      } catch {}
    })();
  }

  /** @param {Group} g */
  async function onGoToTab(g) {
    const r = await send({ type: "focusTab", id: g.tabs[0].id });
    if (!r) {
      state.error = true;
      render();
      return;
    }
    window.close();
  }

  /**
   * Runs one close or undo at a time.
   * @param {() => Promise<void>} job
   */
  async function exclusive(job) {
    if (state.busy) return;
    state.busy = true;
    clearTimeout(reopenTimer);
    if (state.bar && state.bar.kind === "reopened") state.bar = null;
    try {
      await job();
    } finally {
      state.busy = false;
    }
  }

  /**
   * @param {any} reply  the reply of a close message (null: no answer)
   * @returns {Promise<void>}
   */
  async function afterClose(reply) {
    if (!reply) {
      state.error = true;
      render();
      return;
    }
    const closed = Math.max(0, Number(reply.closed) || 0);
    if (closed > 0) state.bar = { kind: "closed", n: closed };
    await refresh();
  }

  /**
   * @param {Group} g
   * @param {number} index
   */
  function onCloseGroup(g, index) {
    return exclusive(async () => {
      await afterClose(await send({ type: "closeGroup", key: g.key }));
      // The row is gone: land on the close button that took its place.
      const buttons = el.list.querySelectorAll(".row-close");
      const next = buttons[Math.min(index, buttons.length - 1)];
      if (next instanceof HTMLButtonElement) next.focus();
      ensureFocus();
    });
  }

  /** @param {"default" | "keepPinned"} mode */
  function onCloseAll(mode) {
    return exclusive(async () => {
      await afterClose(await send({ type: "closeDuplicates", mode }));
      ensureFocus();
    });
  }

  function onUndo() {
    return exclusive(async () => {
      const reply = await send({ type: "undo" });
      if (!reply) {
        state.error = true;
        render();
        return;
      }
      const restored = Math.max(0, Number(reply.restored) || 0);
      state.bar = restored > 0 ? { kind: "reopened", n: restored } : null;
      await refresh();
      if (state.bar) {
        reopenTimer = setTimeout(() => {
          if (state.bar && state.bar.kind === "reopened") {
            state.bar = null;
            renderBar();
          }
        }, REOPENED_MS);
      }
      ensureFocus();
    });
  }

  el.settingsBtn.addEventListener("click", openSettings);
  el.autoClose.addEventListener("click", openSettings);
  el.closeAll.addEventListener("click", () => onCloseAll("default"));
  el.keepPinned.addEventListener("click", () => onCloseAll("keepPinned"));
  el.undoBtn.addEventListener("click", onUndo);

  // ---------------------------------------------------------------------------
  // Start

  async function start() {
    await initI18n();
    onLanguageChange(render);
    await refresh();
    if (state.status && !state.error && state.status.undoCount > 0) {
      state.bar = { kind: "closed", n: state.status.undoCount };
      renderBar();
    }
  }

  start()
    .catch(() => {
      state.error = true;
      render();
    })
    // "ready" (used by the preview screenshots) waits for the icons, at most 1.5 s
    .then(() => Promise.race([Promise.allSettled(iconJobs), new Promise((done) => setTimeout(done, 1500))]))
    .finally(() => {
      document.body.dataset.ready = "1";
    });
})();
