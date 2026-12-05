// dev/shoot.mjs — screenshots extension pages with a fake extension API (dev tooling, never shipped).
//
//   node dev/shoot.mjs popup        loads dev/scenarios/popup.mjs and writes dev/screens/<name>.png
//
// A scenario file exports an array (default export) of
//   { name, page, colorScheme, width, height, fake, action }
// page is a path inside the project (e.g. "popup.html"); fake becomes globalThis.__FAKE__
// (see dev/fake-api.js). action is optional: async (page) => {} run after the page is ready and before the
// screenshot (e.g. click a button to open a note). Optional too: scale (device scale factor, default 2) and
// copyTo (a project-relative path the finished PNG is copied to). Uses the installed Chrome through playwright-core; downloads nothing.
//
// The server also plays Chrome's icon store: GET /_favicon/?pageUrl=...&size=... answers with an SVG from
// dev/icons/ chosen by the page's host (see ICONS), or with dev/icons/globe.svg (the "no icon" answer),
// always with status 200. The request checker accepts the server origin, data: and blob: addresses
// (the popup shows store icons from blob: URLs); anything else fails the shot.

import { createServer } from "node:http";
import { readFile, mkdir, copyFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, extname, resolve, sep } from "node:path";
import { chromium } from "playwright-core";

const devDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(devDir, "..");
const screensDir = join(devDir, "screens");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

/** host (without a leading www.) to its icon file in dev/icons/; any other host gets globe.svg */
const ICONS = {
  "youtube.com": "youtube.svg",
  "mail.google.com": "gmail.svg",
  "github.com": "github.svg",
  "docs.google.com": "docs.svg",
  "amazon.com": "amazon.svg",
  "reddit.com": "reddit.svg",
  "stackoverflow.com": "stackoverflow.svg",
  "ar.wikipedia.org": "wikipedia.svg",
  "en.wikipedia.org": "wikipedia.svg",
};

/** The icon file for a ?pageUrl= value. */
function iconFor(pageUrl) {
  let host = "";
  try {
    host = new URL(pageUrl ?? "").hostname.replace(/^www\./, "");
  } catch {}
  return join(devDir, "icons", Object.hasOwn(ICONS, host) ? ICONS[host] : "globe.svg");
}

/** A tiny read-only static server for the project root, on 127.0.0.1. */
function startServer() {
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405).end();
        return;
      }
      const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
      if (reqUrl.pathname === "/_favicon/") {
        const svg = await readFile(iconFor(reqUrl.searchParams.get("pageUrl")));
        res.writeHead(200, { "Content-Type": "image/svg+xml" });
        res.end(req.method === "HEAD" ? undefined : svg);
        return;
      }
      const pathname = decodeURIComponent(reqUrl.pathname);
      const file = resolve(root, "." + pathname);
      const rel = file.slice(root.length + 1);
      const hidden = rel.split(sep).some((part) => part.startsWith(".") || part === "node_modules");
      if ((file !== root && !file.startsWith(root + sep)) || hidden) {
        res.writeHead(403).end();
        return;
      }
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": MIME[extname(file).toLowerCase()] ?? "application/octet-stream" });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => done(server));
  });
}

async function loadScenarios(arg) {
  if (!arg || !/^[\w.-]+$/.test(arg)) throw new Error("usage: node dev/shoot.mjs <scenario-file-name>   (e.g. popup)");
  const file = join(devDir, "scenarios", arg.endsWith(".mjs") ? arg : arg + ".mjs");
  const mod = await import(pathToFileURL(file).href);
  const list = mod.default ?? mod.scenarios;
  if (!Array.isArray(list) || list.length === 0) throw new Error(file + " must export an array of scenarios");
  return list;
}

async function shoot(browser, origin, sc) {
  const width = sc.width ?? 340;
  const height = sc.height ?? 800;
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: sc.scale ?? 2,
    colorScheme: sc.colorScheme ?? "light",
  });
  try {
    const page = await context.newPage();
    const problems = [];
    page.on("pageerror", (e) => problems.push("page error: " + e.message));
    page.on("console", (m) => {
      // a failed load is reported by the response listener below (with its address)
      if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) problems.push("console error: " + m.text());
    });
    page.on("response", (r) => {
      if (r.status() >= 400 && !r.url().endsWith("/favicon.ico")) problems.push(r.status() + " for " + r.url());
    });
    page.on("request", (r) => {
      const url = r.url();
      if (!url.startsWith(origin + "/") && !url.startsWith("data:") && !url.startsWith("blob:")) problems.push("outside request: " + url);
    });
    await page.addInitScript((fake) => {
      globalThis.__FAKE__ = fake;
    }, sc.fake ?? {});
    await page.addInitScript({ path: join(devDir, "fake-api.js") });
    await page.goto(origin + "/" + sc.page);
    await page.waitForSelector('body[data-ready="1"]', { timeout: 3000 });
    await page.evaluate(() => document.fonts.ready);
    if (sc.action) await sc.action(page);
    const clip = await page.evaluate(() => {
      const r = document.body.getBoundingClientRect();
      const mb = parseFloat(getComputedStyle(document.body).marginBottom) || 0;
      return { x: 0, y: 0, width: window.innerWidth, height: Math.ceil(r.bottom + mb) };
    });
    const out = join(screensDir, sc.name + ".png");
    await page.screenshot({ path: out, clip, fullPage: true });
    if (problems.length) throw new Error(sc.name + ": " + problems.join("; "));
    if (sc.copyTo) {
      // optional: a final place inside the project (e.g. "assets/store/popup-en.png")
      const dest = resolve(root, sc.copyTo);
      if (!dest.startsWith(root + sep)) throw new Error(sc.name + ": copyTo must stay inside the project");
      await mkdir(dirname(dest), { recursive: true });
      await copyFile(out, dest);
    }
    console.log(out);
  } finally {
    await context.close();
  }
}

async function main() {
  const scenarios = await loadScenarios(process.argv[2]);
  await mkdir(screensDir, { recursive: true });
  const server = await startServer();
  const origin = "http://127.0.0.1:" + server.address().port;
  let browser;
  let failed = false;
  try {
    browser = await chromium.launch({ channel: "chrome" });
    for (const sc of scenarios) {
      try {
        await shoot(browser, origin, sc);
      } catch (e) {
        failed = true;
        console.error("FAILED " + (sc.name ?? "?") + ": " + (e instanceof Error ? e.message : e));
      }
    }
  } finally {
    if (browser) await browser.close();
    server.close();
  }
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
