// dev/e2e/fake-web.mjs — a fake web for the browser tests (dev tooling, never shipped).
//
// An HTTP proxy on 127.0.0.1 that answers EVERY address with a small local page, so test tabs
// can open youtube.com, mail.google.com and the rest without touching the real sites. https goes
// through CONNECT and is answered with a throwaway self-signed certificate made by openssl into
// dist/e2e/ (ignored by git); the browser is started with certificate errors ignored.
//
//   const web = await startFakeWeb();   // web.port, web.delay(match, ms), web.requests, web.close()
//
// Pages: the title is "<host><path>" so every tab is easy to tell apart. Hosts listed in ICONS get a
// <link rel="icon"> to an SVG from dev/icons/; every other host has no icon (favicon.ico answers 404).

import { createServer } from "node:http";
import { TLSSocket } from "node:tls";
import { readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const e2eDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(e2eDir, "..", "..");
const certDir = join(root, "dist", "e2e");

/** host (without www.) to its icon in dev/icons/ */
const ICONS = {
  "youtube.com": "youtube.svg",
  "youtu.be": "youtube.svg",
  "mail.google.com": "gmail.svg",
  "github.com": "github.svg",
  "docs.google.com": "docs.svg",
  "amazon.com": "amazon.svg",
  "reddit.com": "reddit.svg",
};

function findOpenssl() {
  const candidates = ["openssl", "C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe", "C:\\Program Files\\Git\\usr\\bin\\openssl.exe"];
  for (const c of candidates) {
    try {
      execFileSync(c, ["version"], { stdio: "ignore" });
      return c;
    } catch {}
  }
  throw new Error("openssl not found (Git for Windows ships one)");
}

async function certificate() {
  const key = join(certDir, "key.pem");
  const cert = join(certDir, "cert.pem");
  if (!existsSync(key) || !existsSync(cert)) {
    await mkdir(certDir, { recursive: true });
    execFileSync(findOpenssl(), ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "30", "-subj", "/CN=fake-web.test"], { stdio: "ignore" });
  }
  return { key: await readFile(key), cert: await readFile(cert) };
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export async function startFakeWeb() {
  const tls = await certificate();
  /** @type {{ match: string, ms: number }[]} */
  const delays = [];
  /** every address asked for, in order */
  const requests = [];

  async function answer(req, res, scheme) {
    const host = (req.headers.host || "").replace(/:\d+$/, "");
    const path = req.url.startsWith("http") ? new URL(req.url).pathname + new URL(req.url).search : req.url;
    const full = `${scheme}://${req.headers.host}${path}`;
    requests.push(full);
    const bare = host.replace(/^www\./, "");
    if (path === "/__icon.svg" && ICONS[bare]) {
      res.writeHead(200, { "content-type": "image/svg+xml", "cache-control": "max-age=3600" });
      res.end(await readFile(join(root, "dev", "icons", ICONS[bare])));
      return;
    }
    if (path.startsWith("/favicon")) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("no icon");
      return;
    }
    const wait = delays.find((d) => full.includes(d.match));
    if (wait) await new Promise((r) => setTimeout(r, wait.ms));
    const title = esc(host + path);
    const icon = ICONS[bare] ? '<link rel="icon" type="image/svg+xml" href="/__icon.svg">' : "";
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(`<!doctype html><meta charset="utf-8"><title>${title}</title>${icon}<h1>${title}</h1><p>Fake page for the browser tests.</p>`);
  }

  // https: the decrypted requests land here
  const inner = createServer((req, res) => answer(req, res, "https").catch(() => res.destroy()));
  // the proxy itself: plain http requests come with a full address; https comes as CONNECT
  const proxy = createServer((req, res) => answer(req, res, "http").catch(() => res.destroy()));
  proxy.on("connect", (req, socket) => {
    socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    const secure = new TLSSocket(socket, { isServer: true, key: tls.key, cert: tls.cert });
    secure.on("error", () => socket.destroy());
    inner.emit("connection", secure);
  });
  proxy.on("clientError", (_e, socket) => socket.destroy());
  await new Promise((r) => proxy.listen(0, "127.0.0.1", r));
  const port = /** @type {import("node:net").AddressInfo} */ (proxy.address()).port;

  return {
    port,
    requests,
    /** pages whose address contains match answer only after ms */
    delay(match, ms) {
      delays.push({ match, ms });
    },
    clearDelays() {
      delays.length = 0;
    },
    close() {
      proxy.closeAllConnections?.();
      inner.closeAllConnections?.();
      proxy.close();
      inner.close();
    },
  };
}
