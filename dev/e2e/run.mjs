// dev/e2e/run.mjs — the quick browser test (dev tooling, never shipped).
//
//   npm run pack, then:  node dev/e2e/run.mjs [chrome|firefox|all] [--headed]
//
// Chrome: the cached Playwright Chromium (branded Chrome refuses --load-extension) with dist/package-chrome.
// Firefox: the installed Firefox through puppeteer-core (WebDriver BiDi) with dist/package-firefox as a
// temporary add-on. Both load dev/e2e/helper-ext (a dev-only helper that opens and restores tabs) and send
// every page through the fake web (fake-web.mjs), so no real site is touched. Screenshots go to
// dev/screens/test/, the results to dist/e2e/results-<browser>.json. Exits 1 when a check fails.

import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { startFakeWeb } from "./fake-web.mjs";
import { runSuite } from "./suite.mjs";

const e2eDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(e2eDir, "..", "..");
const helperDir = join(e2eDir, "helper-ext");
const shotsDir = join(root, "dev", "screens", "test");
const outDir = join(root, "dist", "e2e");
const FIREFOX = process.env.FIREFOX_EXE || "C:\\Program Files\\Mozilla Firefox\\firefox.exe";

async function withChrome(web, headed, fn) {
  const { chromium } = await import("playwright-core");
  const pkg = join(root, "dist", "package-chrome");
  const manifest = JSON.parse(await readFile(join(pkg, "manifest.json"), "utf8"));
  const profile = await mkdtemp(join(tmpdir(), "dtc-e2e-chrome-"));
  const startedAt = Date.now();
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: !headed,
    ignoreHTTPSErrors: true,
    viewport: { width: 1100, height: 800 },
    args: [
      `--disable-extensions-except=${pkg},${helperDir}`,
      `--load-extension=${pkg},${helperDir}`,
      `--proxy-server=http://127.0.0.1:${web.port}`,
      "--ignore-certificate-errors",
      "--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable",
    ],
  });
  try {
    let workers = ctx.serviceWorkers();
    while (workers.length < 2) {
      await ctx.waitForEvent("serviceworker", { timeout: 15000 });
      workers = ctx.serviceWorkers();
    }
    const idOf = (file) => new URL(workers.find((w) => w.url().endsWith("/" + file)).url()).host;
    const mainId = idOf("background.js");
    const helperId = idOf("bg.js");
    const control = ctx.pages()[0] ?? (await ctx.newPage());
    await control.goto(`chrome-extension://${helperId}/page.html`);
    // both extension pages open now, in the control window (a page opened later lands in the test window)
    const mainPage = await ctx.newPage();
    await mainPage.goto(`chrome-extension://${mainId}/popup.html`);
    const options = await ctx.newPage();
    await options.goto(`chrome-extension://${mainId}/options.html`);
    await fn({
      name: "chrome",
      manifest,
      startedAt,
      web,
      mainPage,
      helper: (f, arg) => control.evaluate(f, arg),
      main: (f, arg) => mainPage.evaluate(f, arg),
      optionsPage: async () => options,
      pageFor: async (prefix) => ctx.pages().find((p) => p.url().startsWith(prefix)) ?? null,
      reload: (page) => page.reload(),
      select: (page, sel, v) => page.selectOption(sel, v),
      shot: (page, sel, name) => page.locator(sel).screenshot({ path: join(shotsDir, `chrome-${name}.png`) }),
    });
  } finally {
    await ctx.close();
  }
}

/**
 * Firefox only lets the test driver into extension pages with MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1, and even
 * then it never reports their navigations: navigate, give up waiting quickly, then ask the page itself.
 */
async function openExtensionPage(page, url) {
  await page.goto(url, { timeout: 1500 }).catch(() => {});
  await waitLoaded(page, url);
}

async function waitLoaded(page, url) {
  const end = Date.now() + 15000;
  for (;;) {
    const ok = await page.evaluate((u) => (!u || location.href === u) && document.readyState === "complete", url ?? "").catch(() => false);
    if (ok) return;
    if (Date.now() > end) throw new Error(`page did not load: ${url ?? "reload"}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

async function withFirefox(web, headed, fn) {
  const puppeteer = (await import("puppeteer-core")).default;
  const pkg = join(root, "dist", "package-firefox");
  const manifest = JSON.parse(await readFile(join(pkg, "manifest.json"), "utf8"));
  const t0 = Date.now();
  const step = (what) => console.log(`  [firefox ${Math.round((Date.now() - t0) / 1000)}s] ${what}`);
  const MAIN_UUID = "5b0c6f2e-0d1a-4a77-9e1b-1d7a2f0e0a01";
  const HELPER_UUID = "5b0c6f2e-0d1a-4a77-9e1b-1d7a2f0e0a02";
  const browser = await puppeteer.launch({
    browser: "firefox",
    executablePath: FIREFOX,
    headless: !headed,
    acceptInsecureCerts: true,
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" },
    defaultViewport: { width: 1100, height: 800 },
    extraPrefsFirefox: {
      "network.proxy.type": 1,
      "network.proxy.http": "127.0.0.1",
      "network.proxy.http_port": web.port,
      "network.proxy.ssl": "127.0.0.1",
      "network.proxy.ssl_port": web.port,
      "network.proxy.share_proxy_settings": false,
      "network.proxy.no_proxies_on": "",
      "dom.security.https_first": false,
      "dom.security.https_first_schemeless": false,
      "dom.security.https_first_pbm": false,
      "extensions.webextensions.uuids": JSON.stringify({
        "duplicate-tab-closer@local.extension": MAIN_UUID,
        "dtc-test-helper@local.test": HELPER_UUID,
      }),
    },
  });
  step("started");
  try {
    await browser.installExtension(helperDir);
    await browser.installExtension(pkg);
    const startedAt = Date.now();
    step("add-ons installed");
    // puppeteer's newPage() stalls for minutes here, so the helper opens the two extra tabs itself
    const [control] = await browser.pages();
    await openExtensionPage(control, `moz-extension://${HELPER_UUID}/page.html`);
    const before = new Set(await browser.pages());
    await control.evaluate(async () => {
      for (let i = 0; i < 2; i++) await browser.tabs.create({ url: "about:blank", active: false });
    });
    let extra = [];
    for (let i = 0; i < 50 && extra.length < 2; i++) {
      extra = (await browser.pages()).filter((p) => !before.has(p));
      if (extra.length < 2) await new Promise((r) => setTimeout(r, 100));
    }
    const [mainPage, options] = extra;
    await openExtensionPage(mainPage, `moz-extension://${MAIN_UUID}/popup.html`);
    await openExtensionPage(options, `moz-extension://${MAIN_UUID}/options.html`);
    step("pages open");
    await fn({
      name: "firefox",
      manifest,
      startedAt,
      web,
      mainPage,
      helper: (f, arg) => control.evaluate(f, arg),
      main: (f, arg) => mainPage.evaluate(f, arg),
      optionsPage: async () => options,
      pageFor: async (prefix) => (await browser.pages()).find((p) => p.url().startsWith(prefix)) ?? null,
      reload: async (page) => {
        await page.evaluate(() => location.reload()).catch(() => {});
        await new Promise((r) => setTimeout(r, 600));
        await waitLoaded(page, null);
      },
      select: (page, sel, v) => page.select(sel, v),
      shot: async (page, sel, name) => (await page.$(sel)).screenshot({ path: join(shotsDir, `firefox-${name}.png`) }),
    });
  } finally {
    step("closing");
    // closing over WebDriver BiDi can hang for minutes: give it 10 s, then end the process
    await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 10000))]).catch(() => {});
    browser.process()?.kill();
    step("closed");
  }
}

// navigations the Firefox driver never reports end later as rejected promises: not test failures
process.on("unhandledRejection", () => {});
const which = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "all";
const headed = process.argv.includes("--headed");
await mkdir(shotsDir, { recursive: true });
await mkdir(outDir, { recursive: true });
const web = await startFakeWeb();
let failed = 0;
try {
  for (const [name, launch] of [["chrome", withChrome], ["firefox", withFirefox]]) {
    if (which !== "all" && which !== name) continue;
    console.log(`\n=== ${name} ===`);
    const t0 = Date.now();
    /** @type {{ name: string, pass: boolean | null, detail: string }[]} */
    const results = [];
    try {
      await launch(web, headed, (d) => runSuite(d, results));
    } catch (e) {
      results.push({ name: "suite ran to the end", pass: false, detail: String(e && e.stack ? e.stack : e) });
      console.log(`FAIL  suite ran to the end  — ${e && e.stack ? e.stack : e}`);
    }
    const bad = results.filter((r) => r.pass === false).length;
    failed += bad;
    console.log(`--- ${name}: ${results.filter((r) => r.pass).length} pass, ${bad} fail, ${results.filter((r) => r.pass === null).length} note · ${Math.round((Date.now() - t0) / 1000)} s`);
    await writeFile(join(outDir, `results-${name}.json`), JSON.stringify(results, null, 2));
  }
} finally {
  web.close();
}
const outside = web.requests.filter((u) => !/^(https?):\/\/(www\.)?(example\.(net|org|com)|youtube\.com|youtu\.be|docs\.google\.com|mail\.google\.com|github\.com|stackoverflow\.com|reddit\.com|en\.wikipedia\.org|amazon\.com)(:\d+)?\//.test(u));
console.log(`\nfake web: ${web.requests.length} requests, ${outside.length} to other addresses (the browsers' own background calls)`);
for (const u of new Set(outside)) console.log("  " + u.slice(0, 140));
process.exit(failed ? 1 : 0);
