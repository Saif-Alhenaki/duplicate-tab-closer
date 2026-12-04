// Stages the shipped files into dist/package and zips them for the stores.
// Usage: node scripts/pack.mjs [--stage-only]
import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import webExt from "web-ext";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(root, "dist");
const stageDir = join(distDir, "package");

function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else out.push(relative(base, full).split("\\").join("/"));
  }
  return out.sort();
}

function stage() {
  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(stageDir, { recursive: true });

  const files = ["manifest.json", "LICENSE"];
  for (const name of readdirSync(root)) {
    if (/\.(js|html|css)$/.test(name) && statSync(join(root, name)).isFile()) files.push(name);
  }
  for (const name of files) {
    if (existsSync(join(root, name))) copyFileSync(join(root, name), join(stageDir, name));
  }
  for (const folder of ["icons", "_locales"]) {
    if (existsSync(join(root, folder))) cpSync(join(root, folder), join(stageDir, folder), { recursive: true });
  }
  return listFiles(stageDir);
}

function report(zipPath) {
  const size = statSync(zipPath).size;
  console.log(`${zipPath} (${size} bytes)`);
}

async function main() {
  const version = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8")).version;
  const staged = stage();
  console.log(`Staged ${staged.length} files in ${stageDir}:`);
  for (const f of staged) console.log(`  ${f}`);
  if (process.argv.includes("--stage-only")) return;

  const firefoxName = `duplicate-tab-closer-${version}-firefox.zip`;
  const chromeName = `duplicate-tab-closer-${version}-chrome.zip`;
  const firefoxZip = join(distDir, firefoxName);
  const chromeZip = join(distDir, chromeName);

  await webExt.cmd.build(
    { sourceDir: stageDir, artifactsDir: distDir, filename: firefoxName, overwriteDest: true },
    { shouldExitProgram: false },
  );
  copyFileSync(firefoxZip, chromeZip);

  for (const zip of [firefoxZip, chromeZip]) {
    report(zip);
    for (const f of staged) console.log(`  ${f}`);
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(`pack failed: ${err && err.message ? err.message : err}`);
    process.exit(1);
  },
);
