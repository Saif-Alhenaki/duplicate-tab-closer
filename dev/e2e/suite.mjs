// dev/e2e/suite.mjs — the quick test pass, shared by Chrome and Firefox (dev tooling, never shipped).
//
// d (the driver, from chrome.mjs or firefox.mjs):
//   d.name                 "chrome" | "firefox"
//   d.helper(fn, arg)      runs fn in the test helper's page (tabs, windows, sessions)
//   d.main(fn, arg)        runs fn in the extension's own popup.html, open as a tab (messages, storage, badge)
//   d.mainPage             that page; d.optionsPage() opens options.html and returns its page
//   d.pageFor(prefix)      the page of a test tab whose address starts with prefix
//   d.select(page, sel, v) · d.shot(page, sel, name) · d.startedAt (ms, when the extension started)
//   d.web                  the fake web (fake-web.mjs)
// Every check prints PASS, FAIL or NOTE; the list comes back for the summary.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- code that runs inside the helper page (no outside names) ----

const hOpen = async ({ url, windowId, active, pinned }) => {
  const api = globalThis.browser ?? globalThis.chrome;
  const t = await api.tabs.create({ url, windowId, active: !!active, pinned: !!pinned });
  return t.id;
};
const hWait = async ({ ids, timeout }) => {
  const api = globalThis.browser ?? globalThis.chrome;
  const end = Date.now() + (timeout ?? 15000);
  for (;;) {
    const states = [];
    for (const id of ids) {
      try {
        const t = await api.tabs.get(id);
        states.push(t.status === "complete" && !t.pendingUrl);
      } catch {
        states.push(true); // gone counts as done waiting
      }
    }
    if (states.every(Boolean)) return true;
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 100));
  }
};
const hTabs = async ({ windowId } = {}) => {
  const api = globalThis.browser ?? globalThis.chrome;
  const q = windowId === undefined ? {} : { windowId };
  return (await api.tabs.query(q)).map((t) => ({ id: t.id, url: t.pendingUrl || t.url, active: t.active, pinned: t.pinned, status: t.status, windowId: t.windowId }));
};
const hClose = async ({ ids }) => {
  const api = globalThis.browser ?? globalThis.chrome;
  await Promise.allSettled(ids.map((id) => api.tabs.remove(id)));
};
const hWindow = async ({ urls, focused }) => {
  const api = globalThis.browser ?? globalThis.chrome;
  const opts = { url: urls };
  if (focused === false) opts.focused = false;
  const w = await api.windows.create(opts);
  return { id: w.id, tabIds: (w.tabs || []).map((t) => t.id) };
};
const hCloseWindow = async ({ id }) => {
  const api = globalThis.browser ?? globalThis.chrome;
  await api.windows.remove(id);
};
const hRestore = async () => {
  const api = globalThis.browser ?? globalThis.chrome;
  const s = await api.sessions.restore();
  const w = s && s.window;
  return w ? { id: w.id, tabIds: (w.tabs || []).map((t) => t.id) } : null;
};
const hUpdate = async ({ id, props }) => {
  const api = globalThis.browser ?? globalThis.chrome;
  await api.tabs.update(id, props);
};
const hFocusWindow = async ({ id }) => {
  const api = globalThis.browser ?? globalThis.chrome;
  await api.windows.update(id, { focused: true });
};

// ---- code that runs inside the extension's own page ----

const mSend = (msg) => (globalThis.browser ?? globalThis.chrome).runtime.sendMessage(msg);
const mBadge = () => (globalThis.browser ?? globalThis.chrome).action.getBadgeText({});
const mSet = (obj) => (globalThis.browser ?? globalThis.chrome).storage.sync.set(obj);
const mShortcut = async () => {
  const all = await (globalThis.browser ?? globalThis.chrome).commands.getAll();
  const c = all.find((x) => x.name === "close-duplicates");
  return c ? c.shortcut : null;
};
const mRows = () =>
  [...document.querySelectorAll("#list .row")].map((r) => {
    const img = r.querySelector("img.fav");
    return {
      host: r.querySelector(".page-host")?.textContent ?? "",
      title: r.querySelector(".page-title")?.textContent ?? "",
      copies: r.querySelector(".badge")?.textContent ?? "",
      icon: img ? img.getAttribute("src").split(":")[0] + ":" + (img.naturalWidth > 0 ? "loaded" : "broken") : "letter " + (r.querySelector(".letter")?.textContent ?? "?"),
    };
  });

/** @param {any} d  @param {{ name: string, pass: boolean | null, detail: string }[]} results  filled as it goes */
export async function runSuite(d, results) {
  const t0 = Date.now();
  const at = () => String(Math.round((Date.now() - t0) / 1000)).padStart(4) + "s";
  const check = (name, pass, detail = "") => {
    results.push({ name, pass: !!pass, detail });
    console.log(`${at()} ${pass ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  };
  const note = (name, detail) => {
    results.push({ name, pass: null, detail });
    console.log(`${at()} NOTE  ${name}  — ${detail}`);
  };
  const status = () => d.main(mSend, { type: "getStatus" });
  const waitFor = async (fn, timeout = 6000, step = 200) => {
    const end = Date.now() + timeout;
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) return v;
      await sleep(step);
    }
  };
  const urlsIn = async (windowId) => (await d.helper(hTabs, { windowId })).map((t) => t.url);
  const open = async (url, windowId, extra = {}) => {
    const id = await d.helper(hOpen, { url, windowId, ...extra });
    await d.helper(hWait, { ids: [id] });
    return id;
  };
  const exists = async (id) => (await d.helper(hTabs, {})).some((t) => t.id === id);
  const reloadPopup = async () => {
    await d.reload(d.mainPage);
    await sleep(1500); // icons come from the local store
  };

  // The test window: its tab on screen is a plain page that matches nothing else.
  const w1 = await d.helper(hWindow, { urls: ["https://example.net/start"] });
  const W1 = w1.id;
  const startTab = w1.tabIds[0];
  await d.helper(hWait, { ids: [startTab] });
  const cleanW1 = async () => {
    const ids = (await d.helper(hTabs, { windowId: W1 })).filter((t) => t.id !== startTab).map((t) => t.id);
    await d.helper(hClose, { ids });
    await d.helper(hUpdate, { id: startTab, props: { active: true } });
    await sleep(500);
  };

  // ---------------------------------------------------------------- matching
  const SAME = [
    ["YouTube watch vs youtu.be with ?si=", "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ?si=Xy12abCDef"],
    ["http vs https", "http://example.org/page", "https://example.org/page"],
    ["Docs link vs ?usp=sharing", "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQ/edit", "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQ/edit?usp=sharing"],
    ["GitHub same page", "https://github.com/octo/hello", "https://github.com/octo/hello"],
  ];
  const DIFFERENT = [
    ["Gmail #inbox vs #sent", "https://mail.google.com/mail/u/0/#inbox", "https://mail.google.com/mail/u/0/#sent"],
    ["root hash example.com/#a vs /#b", "https://example.com/#a", "https://example.com/#b"],
  ];
  /** url → tab id */
  const ids = new Map();
  for (const [, a, b] of [...SAME, ...DIFFERENT]) {
    for (const u of [a, b]) {
      const id = await d.helper(hOpen, { url: u, windowId: W1 });
      ids.set(u + (ids.has(u) ? "#2" : ""), id);
    }
  }
  await d.helper(hWait, { ids: [...ids.values()] });
  await sleep(800);
  const tabsNow = await d.helper(hTabs, { windowId: W1 });
  const http = tabsNow.find((t) => t.url.startsWith("http://example.org"));
  check("http tab stays http (no automatic https upgrade in the test browser)", !!http, http ? http.url : tabsNow.map((t) => t.url).join(" "));
  let st = await status();
  const hosts = st.groups.map((g) => g.host).sort();
  check("same pages group, different pages do not (count 4)", st.count === 4 && st.groups.length === 4, `count ${st.count}, groups: ${hosts.join(", ")}`);
  const hostsOf = (a, b) => [a, b].map((u) => new URL(u).hostname.replace(/^www\./, ""));
  for (const [name, a, b] of SAME) {
    const hs = hostsOf(a, b);
    const g = st.groups.find((x) => hs.includes(x.host));
    check(`same: ${name}`, g && g.tabs.length === 2, g ? `group of ${g.tabs.length} (${g.host})` : "no group");
  }
  check("different: Gmail #inbox vs #sent", !st.groups.some((g) => g.host === "mail.google.com"), "");
  check("different: example.com/#a vs /#b (root hash kept)", !st.groups.some((g) => g.host === "example.com"), "");
  const badge = await waitFor(async () => ((await d.main(mBadge)) === "4" ? "4" : ""), 3000);
  check("badge shows 4", badge === "4", `badge "${await d.main(mBadge)}"`);

  // ---------------------------------------------------------------- popup
  await reloadPopup();
  const rows = await d.main(mRows);
  check("popup lists 4 groups", rows.length === 4, rows.map((r) => `${r.host} ${r.copies} [${r.icon}]`).join(" · "));
  if (d.name === "chrome") {
    for (const hs of [["youtube.com", "youtu.be"], ["docs.google.com"], ["github.com"]]) {
      const r = rows.find((x) => hs.includes(x.host));
      check(`Chrome site icon: ${hs[0]} shows its real icon`, r && r.icon === "blob:loaded", r ? `${r.host} ${r.icon}` : "row missing");
    }
    const plain = rows.find((x) => x.host === "example.org");
    check("Chrome site icon: a site with no icon shows its letter circle", plain && plain.icon === "letter E", plain ? plain.icon : "row missing");
  } else {
    check("Firefox: no icon-store addresses in the popup (letter circles or held data: icons)", rows.every((r) => !r.icon.startsWith("blob:")), rows.map((r) => r.icon).join(", "));
  }
  await d.shot(d.mainPage, "body", "popup-groups");

  // Close duplicates (button) → 4 closed, the different pages untouched, undo bar
  await d.mainPage.click("#closeAll");
  st = await waitFor(async () => {
    const s = await status();
    return s.count === 0 ? s : null;
  });
  const afterClose = await urlsIn(W1);
  check("Close duplicates button closes every extra copy", !!st && afterClose.length === tabsNow.length - 4, `${tabsNow.length} → ${afterClose.length} tabs in the test window`);
  check(
    "Close duplicates leaves different pages alone",
    ["https://mail.google.com/mail/u/0/#inbox", "https://mail.google.com/mail/u/0/#sent", "https://example.com/#a", "https://example.com/#b"].every((u) => afterClose.includes(u)),
    "",
  );
  const bar = await d.main(() => ({ shown: !document.getElementById("undoBar").hidden, text: document.getElementById("undoText").textContent }));
  check("undo bar after closing", bar.shown && /4/.test(bar.text), bar.text);
  const badge0 = await waitFor(async () => ((await d.main(mBadge)) === "" ? "empty" : ""), 3000);
  check("badge clears at 0", badge0 === "empty", "");
  await d.shot(d.mainPage, "body", "popup-undo");

  // Undo (button) → the 4 come back in the same window
  await d.mainPage.click("#undoBtn");
  st = await waitFor(async () => {
    const s = await status();
    return s.count === 4 ? s : null;
  }, 8000);
  const afterUndo = await urlsIn(W1);
  check("Undo brings the closed tabs back", !!st && afterUndo.length === afterClose.length + 4, `${afterUndo.length} tabs`);

  // One group's "Close copies" button
  await reloadPopup();
  const isYt = (h) => h === "youtube.com" || h === "youtu.be";
  const ytIndex = (await d.main(mRows)).findIndex((r) => isYt(r.host));
  if (ytIndex >= 0) {
    await d.mainPage.click(`#list .row:nth-child(${ytIndex + 1}) .row-close`);
    st = await waitFor(async () => {
      const s = await status();
      return s.count === 3 ? s : null;
    });
    check("a row's Close copies closes only that group", !!st && !st.groups.some((g) => isYt(g.host)), st ? `count ${st.count}` : "count did not drop to 3");
  } else check("a row's Close copies closes only that group", false, "no YouTube row");

  // Close duplicates · keep pinned
  const gh = (await d.helper(hTabs, { windowId: W1 })).filter((t) => t.url === "https://github.com/octo/hello");
  await d.helper(hUpdate, { id: gh[0].id, props: { pinned: true } });
  await reloadPopup();
  await d.mainPage.click("#closeKeepPinned");
  st = await waitFor(async () => {
    const s = await status();
    return s.count === 0 ? s : null;
  });
  const ghAfter = (await d.helper(hTabs, { windowId: W1 })).filter((t) => t.url === "https://github.com/octo/hello");
  check("keep pinned: the pinned copy stays, the other closes", !!st && ghAfter.length === 1 && ghAfter[0].pinned, ghAfter.map((t) => (t.pinned ? "pinned" : "plain")).join(","));
  await d.helper(hUpdate, { id: ghAfter[0]?.id ?? gh[0].id, props: { pinned: false } });

  // Undo into a window that is gone: a new window
  const w2 = await d.helper(hWindow, { urls: ["https://stackoverflow.com/questions/1", "https://stackoverflow.com/questions/1"] });
  await d.helper(hWait, { ids: w2.tabIds });
  await sleep(500);
  await d.main(mSend, { type: "closeDuplicates", mode: "default" });
  await d.helper(hCloseWindow, { id: w2.id });
  await sleep(500);
  const before = (await d.helper(hTabs, {})).filter((t) => t.url === "https://stackoverflow.com/questions/1").length;
  const restored = await d.main(mSend, { type: "undo" });
  await sleep(1500);
  const soTabs = (await d.helper(hTabs, {})).filter((t) => t.url === "https://stackoverflow.com/questions/1");
  check("Undo into a closed window opens a new window", before === 0 && restored.restored === 1 && soTabs.length === 1 && soTabs[0].windowId !== W1, `before ${before}, restored ${restored.restored}, now ${soTabs.length}`);
  await d.helper(hClose, { ids: soTabs.map((t) => t.id) });
  await cleanW1();

  // ---------------------------------------------------------------- settings page
  const opts = await d.optionsPage();
  // keyboard focus only works in the tab on screen: bring the settings tab forward through the extension API
  // (Firefox's test driver may not switch extension tabs itself)
  const me = await opts.evaluate(async () => {
    const t = await (globalThis.browser ?? globalThis.chrome).tabs.getCurrent();
    return { id: t.id, windowId: t.windowId };
  });
  await d.helper(hUpdate, { id: me.id, props: { active: true } });
  await d.helper(hFocusWindow, { id: me.windowId });
  await sleep(800);
  // real Tab presses from the top of the page: the notes open on keyboard focus (:focus-visible), not on a script's focus()
  const tabTo = async (sel) => {
    await opts.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    for (let i = 0; i < 25; i++) {
      await opts.keyboard.press("Tab");
      if (await opts.evaluate((s) => document.activeElement?.matches(s) ?? false, sel)) return true;
    }
    return false;
  };
  for (const tip of ["autoClose", "showBadge", "shortcut", "language"]) {
    const reached = await tabTo(`[aria-describedby="help-${tip}"]`);
    await sleep(150);
    const shown = await opts.evaluate((id) => {
      const el = document.getElementById(id);
      return el && !el.hidden && el.textContent.trim().length > 0 ? el.textContent.trim().slice(0, 60) : "";
    }, `help-${tip}`);
    check(`"?" note shows on keyboard focus: ${tip}`, !!shown, reached ? shown : "Tab never reached the ? button");
  }
  await opts.hover('[aria-describedby="help-autoClose"]');
  await sleep(200);
  const hover = await opts.evaluate(() => !document.getElementById("help-autoClose").hidden);
  check(`"?" note shows on hover`, hover, "");
  await d.shot(opts, "body", "settings-help");
  await opts.mouse.move(5, 5);

  const shortcutNow = await d.main(mShortcut);
  check("shortcut is Alt+Shift+D", shortcutNow === "Alt+Shift+D", String(shortcutNow));
  if (d.name === "chrome") {
    const changeShown = await opts.evaluate(() => !document.getElementById("shortcutChange").hidden);
    await opts.click("#shortcutChange");
    await sleep(800);
    const all = await d.helper(hTabs, {});
    const sc = all.find((t) => (t.url || "").startsWith("chrome://extensions/shortcuts"));
    check("Chrome: Change opens chrome://extensions/shortcuts", changeShown && !!sc, sc ? sc.url : "no shortcuts tab");
    if (sc) await d.helper(hClose, { ids: [sc.id] });
  } else {
    const editorShown = await opts.evaluate(() => !document.getElementById("shortcutEditor").hidden);
    await opts.focus("#shortcutBox");
    await opts.keyboard.down("Alt");
    await opts.keyboard.down("Shift");
    await opts.keyboard.press("KeyK");
    await opts.keyboard.up("Shift");
    await opts.keyboard.up("Alt");
    const changed = await waitFor(async () => ((await d.main(mShortcut)) === "Alt+Shift+K" ? "yes" : ""), 3000);
    const keysText = await opts.evaluate(() => document.getElementById("shortcutKeys").textContent);
    check("Firefox: recording Alt+Shift+K in settings changes the shortcut", editorShown && changed === "yes", `${await d.main(mShortcut)} · shown "${keysText}"`);
    await opts.click("#shortcutReset");
    const reset = await waitFor(async () => ((await d.main(mShortcut)) === "Alt+Shift+D" ? "yes" : ""), 3000);
    check("Firefox: Reset puts Alt+Shift+D back", reset === "yes", String(await d.main(mShortcut)));
  }

  // Arabic: settings and popup turn right-to-left
  await d.select(opts, "#language", "ar");
  await sleep(600);
  const optDir = await opts.evaluate(() => document.documentElement.dir + " " + document.documentElement.lang);
  await reloadPopup();
  const popDir = await d.main(() => document.documentElement.dir + " " + document.documentElement.lang);
  check("Arabic: settings page turns right-to-left", optDir.startsWith("rtl"), optDir);
  check("Arabic: popup turns right-to-left", popDir.startsWith("rtl"), popDir);
  await d.shot(opts, "body", "settings-ar");
  await d.shot(d.mainPage, "body", "popup-ar");
  await d.select(opts, "#language", "auto");
  await sleep(400);
  const back = await opts.evaluate(() => document.documentElement.dir);
  check("Language back to Auto: left-to-right again", back === "ltr", back);
  await d.shot(opts, "body", "settings-en");

  // ---------------------------------------------------------------- shortcut key
  {
    const a = await open("https://github.com/octo/keys", W1);
    const b = await open("https://github.com/octo/keys", W1, { active: true });
    await sleep(600);
    const page = await d.pageFor("https://github.com/octo/keys");
    let fired = false;
    if (page) {
      await page.bringToFront();
      await page.keyboard.down("Alt");
      await page.keyboard.down("Shift");
      await page.keyboard.press("KeyD");
      await page.keyboard.up("Shift");
      await page.keyboard.up("Alt");
      fired = !!(await waitFor(async () => ((await status()).count === 0 ? "yes" : ""), 2500));
    }
    if (fired) check("pressing Alt+Shift+D closes duplicates", true, "");
    else note("pressing Alt+Shift+D closes duplicates", "the test driver's key presses do not reach the browser's own shortcut keys (they only go to the page) — check by hand");
    await d.helper(hClose, { ids: [a, b] });
    await cleanW1();
  }

  // ---------------------------------------------------------------- auto-close
  await opts.click("#autoClose");
  st = await waitFor(async () => {
    const s = await status();
    return s.autoClose ? s : null;
  }, 3000);
  check("settings: the auto-close switch turns auto-close on", !!st, "");
  await d.reload(d.mainPage);
  await sleep(500);
  const line = await d.main(() => document.getElementById("autoCloseLine").textContent);
  check("popup shows Auto-close: on", /on/i.test(line), line);
  const waitStart = d.startedAt + 21000 - Date.now();
  if (waitStart > 0) await sleep(waitStart); // auto-close stays quiet for 20 s after the browser starts

  // the main case: opening an already-open page closes the OLD tab and keeps the new one
  {
    const U = "https://github.com/octo/auto";
    const old = await open(U, W1);
    await sleep(2200);
    const fresh = await open(U, W1, { active: true });
    await sleep(2500);
    const oldThere = await exists(old);
    const freshThere = await exists(fresh);
    check("auto-close: opening an open page closes the old tab, keeps the new one", !oldThere && freshThere, `old ${oldThere ? "open" : "closed"}, new ${freshThere ? "open" : "closed"}`);
    const u = await d.main(mSend, { type: "getUndo" });
    check("auto-close: the closed tab is in Undo", u.count === 1, `undo ${u.count}`);
    // Undo after an auto-close must not loop
    await d.main(mSend, { type: "undo" });
    await sleep(6000);
    const copies = (await d.helper(hTabs, { windowId: W1 })).filter((t) => t.url === U);
    check("auto-close: Undo brings the old tab back and nothing closes again (no loop)", copies.length === 2 && (await exists(fresh)), `${copies.length} copies after 6 s`);
    await cleanW1();
  }

  // the tab on screen is never closed (same window)
  {
    const U = "https://github.com/octo/screen";
    const onScreen = await open(U, W1, { active: true });
    await sleep(2200);
    const bg = await open(U, W1);
    await sleep(3000);
    check("guard: the tab on screen is never closed (same window)", (await exists(onScreen)) && (await exists(bg)), "");
    await cleanW1();
  }

  // the tab on screen in another window is never closed
  {
    const U = "https://github.com/octo/other-window";
    const w3 = await d.helper(hWindow, { urls: [U] });
    await d.helper(hWait, { ids: w3.tabIds });
    await sleep(2200);
    await d.helper(hFocusWindow, { id: W1 });
    const mine = await open(U, W1, { active: true });
    await sleep(3000);
    const kept = await exists(w3.tabIds[0]);
    check("guard: another window's tab on screen is never closed", kept && (await exists(mine)), kept ? "" : "the other window's visible tab was closed");
    await d.helper(hCloseWindow, { id: w3.id }).catch(() => {});
    await cleanW1();
  }

  // a tab opened in the background closes the older copy only after it has loaded
  {
    const U = "https://reddit.com/r/test";
    const old = await open(U, W1);
    await sleep(2200);
    d.web.delay("reddit.com/r/test", 5000);
    const slow = await d.helper(hOpen, { url: U, windowId: W1 });
    await sleep(3000);
    const midOld = await exists(old);
    const midSlow = (await d.helper(hTabs, { windowId: W1 })).find((t) => t.id === slow);
    await d.helper(hWait, { ids: [slow] });
    await sleep(2500);
    const endOld = await exists(old);
    d.web.clearDelays();
    check(
      "guard: a background tab closes the older copy only after it has loaded",
      midOld && midSlow && midSlow.status === "loading" && !endOld && (await exists(slow)),
      `while loading: old ${midOld ? "open" : "closed"} (new tab ${midSlow ? midSlow.status : "gone"}); after load: old ${endOld ? "open" : "closed"}`,
    );
    await cleanW1();
  }

  // reopening a closed window with several tabs closes nothing
  {
    const R = ["https://en.wikipedia.org/wiki/A", "https://en.wikipedia.org/wiki/B", "https://en.wikipedia.org/wiki/C", "https://en.wikipedia.org/wiki/D"];
    const w4 = await d.helper(hWindow, { urls: R });
    await d.helper(hWait, { ids: w4.tabIds });
    await sleep(1500);
    await d.helper(hCloseWindow, { id: w4.id });
    await d.helper(hFocusWindow, { id: W1 });
    const mine = [];
    for (const u of R) {
      mine.push(await open(u, W1));
      await sleep(450); // not a burst
    }
    await sleep(6000);
    const back = await d.helper(hRestore);
    if (back) await d.helper(hWait, { ids: back.tabIds, timeout: 20000 });
    await sleep(6000);
    let alive = 0;
    for (const id of mine) if (await exists(id)) alive++;
    const restoredAlive = back ? (await d.helper(hTabs, { windowId: back.id })).length : 0;
    check("guard: reopening a closed window with 4 tabs closes nothing", back && alive === 4 && restoredAlive === 4, `older copies left ${alive}/4, reopened window ${restoredAlive}/4`);
    if (back) await d.helper(hCloseWindow, { id: back.id }).catch(() => {});
    await cleanW1();
  }

  // root hashes stay apart under auto-close too
  {
    const a = await open("https://example.com/#a", W1);
    await sleep(2200);
    const b = await open("https://example.com/#b", W1, { active: true });
    await sleep(3000);
    check("guard: example.com/#a stays when /#b opens (root hashes stay apart)", (await exists(a)) && (await exists(b)), "");
    await cleanW1();
  }

  // a pinned old copy is never auto-closed
  {
    const U = "https://amazon.com/dp/B000TEST01";
    const pinned = await open(U, W1, { pinned: true });
    await sleep(2200);
    const fresh = await open(U, W1, { active: true });
    await sleep(3000);
    check("guard: a pinned old copy is never auto-closed", (await exists(pinned)) && (await exists(fresh)), "");
    await cleanW1();
  }

  // auto-close off again
  await d.main(mSet, { autoClose: false });
  await sleep(300);

  // ---------------------------------------------------------------- permissions
  if (d.name === "chrome") {
    const base = { name: "x", version: "1", manifest_version: 3 };
    const warn = await d.main(
      async ({ a, b }) => {
        const w = (s) => new Promise((r) => globalThis.chrome.management.getPermissionWarningsByManifest(s, r));
        return [await w(a), await w(b)];
      },
      { a: JSON.stringify({ ...base, permissions: ["tabs", "storage"] }), b: JSON.stringify({ ...base, permissions: d.manifest.permissions }) },
    );
    check("Chrome: the favicon permission adds no new install warning over 1.1.0", JSON.stringify(warn[0]) === JSON.stringify(warn[1]), `1.1.0: ${warn[0].join(" | ")} · 2.0.0: ${warn[1].join(" | ")}`);
  } else {
    check("Firefox package has no favicon permission", !d.manifest.permissions.includes("favicon"), d.manifest.permissions.join(", "));
  }
  return results;
}
