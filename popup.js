// @ts-check
/*
 * popup.js — the toolbar popup: the duplicate groups, close buttons and undo.
 * Texts come from i18n.js (t / tp). Nothing here loads anything from the web.
 */
(() => {
  const api = typeof browser !== "undefined" ? browser : chrome;

  /** @typedef {{ id: number, title: string, windowId: number, pinned: boolean }} TabInfo */
  /** @typedef {{ key: string, title: string, favIconUrl: string, host: string, tabs: TabInfo[] }} Group */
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

  /** @param {Group} g */
  function makeIcon(g) {
    const wrap = document.createElement("span");
    wrap.className = "icon";
    wrap.setAttribute("aria-hidden", "true");
    // Only an icon the browser already holds is shown; anything else would be a network request.
    if (g.favIconUrl.startsWith("data:image/")) {
      const img = document.createElement("img");
      img.className = "fav";
      img.width = 16;
      img.height = 16;
      img.alt = "";
      img.addEventListener("error", () => img.replaceWith(makeLetter(g.host)), { once: true });
      img.src = g.favIconUrl;
      wrap.append(img);
    } else {
      wrap.append(makeLetter(g.host));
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
    .finally(() => {
      document.body.dataset.ready = "1";
    });
})();
