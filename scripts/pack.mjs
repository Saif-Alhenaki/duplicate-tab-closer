// Stages the shipped files into dist/package-chrome and dist/package-firefox and zips them for the stores.
// The two packages differ only in manifest.json: the Firefox one has no "favicon" permission
// (Firefox doesn't know it; Chrome uses it for the site icons in the popup list).
// Usage: node scripts/pack.mjs [--stage-only]
import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import webExt from "web-ext";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(root, "dist");
const chromeDir = join(distDir, "package-chrome");
const firefoxDir = join(distDir, "package-firefox");
/** Permissions only Chromium knows: left out of the Firefox package. */
const CHROME_ONLY_PERMISSIONS = ["favicon"];

function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else out.push(relative(base, full).split("\\").join("/"));
  }
  return out.sort();
}

/**
 * Copies the shipped files into stageDir. manifest.json is the root one as it is, or,
 * when editManifest returns a manifest, that one.
 * @param {string} stageDir
 * @param {(manifest: any) => any} editManifest
 */
function stage(stageDir, editManifest) {
  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(stageDir, { recursive: true });

  const files = ["LICENSE"];
  for (const name of readdirSync(root)) {
    if (/\.(js|html|css)$/.test(name) && statSync(join(root, name)).isFile()) files.push(name);
  }
  for (const name of files) {
    if (existsSync(join(root, name))) copyFileSync(join(root, name), join(stageDir, name));
  }
  for (const folder of ["icons", "_locales"]) {
    if (existsSync(join(root, folder))) cpSync(join(root, folder), join(stageDir, folder), { recursive: true });
  }
  const manifestText = readFileSync(join(root, "manifest.json"), "utf8");
  const edited = editManifest(JSON.parse(manifestText));
  writeFileSync(join(stageDir, "manifest.json"), edited ? JSON.stringify(edited, null, 2) + "\n" : manifestText);
  return listFiles(stageDir);
}

/** @param {any} manifest */
function firefoxManifest(manifest) {
  manifest.permissions = (manifest.permissions || []).filter((p) => !CHROME_ONLY_PERMISSIONS.includes(p));
  return manifest;
}

/**
 * Firefox Add-ons only accepts a strict_min_version it knows, and it knows release versions
 * like "121.0", not point releases: "115.11" passed web-ext lint but the store's upload check
 * refused it (Unknown "strict_min_version" 115.11 for Firefox).
 * @param {any} manifest
 */
function checkFirefoxMinVersion(manifest) {
  const settings = manifest.browser_specific_settings || {};
  for (const key of ["gecko", "gecko_android"]) {
    const min = settings[key] && settings[key].strict_min_version;
    if (min === undefined) continue;
    if (typeof min !== "string" || !/^\d+\.0$/.test(min)) {
      throw new Error(
        `browser_specific_settings.${key}.strict_min_version is "${min}", but Firefox Add-ons only accepts ` +
          `versions in the form number.0 (for example "121.0"); fix manifest.json`,
      );
    }
  }
}

/** @param {string} stageDir */
function permissionsOf(stageDir) {
  return JSON.parse(readFileSync(join(stageDir, "manifest.json"), "utf8")).permissions || [];
}

function report(zipPath) {
  const size = statSync(zipPath).size;
  console.log(`${zipPath} (${size} bytes)`);
}

async function main() {
  const rootManifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  checkFirefoxMinVersion(rootManifest);
  const version = rootManifest.version;
  rmSync(join(distDir, "package"), { recursive: true, force: true }); // the single package of 2.0.0's first build
  const chromeFiles = stage(chromeDir, () => null); // the root manifest as it is
  const firefoxFiles = stage(firefoxDir, firefoxManifest);
  const firefoxPermissions = permissionsOf(firefoxDir);
  if (CHROME_ONLY_PERMISSIONS.some((p) => firefoxPermissions.includes(p))) throw new Error("the Firefox manifest still has a Chrome-only permission");
  for (const [dir, files] of [[chromeDir, chromeFiles], [firefoxDir, firefoxFiles]]) {
    console.log(`Staged ${files.length} files in ${dir} (permissions: ${permissionsOf(dir).join(", ")})`);
  }
  if (process.argv.includes("--stage-only")) return;

  const firefoxName = `duplicate-tab-closer-${version}-firefox.zip`;
  const chromeName = `duplicate-tab-closer-${version}-chrome.zip`;
  const firefoxZip = join(distDir, firefoxName);
  const chromeZip = join(distDir, chromeName);

  for (const [dir, name] of [[chromeDir, chromeName], [firefoxDir, firefoxName]]) {
    await webExt.cmd.build(
      { sourceDir: dir, artifactsDir: distDir, filename: name, overwriteDest: true },
      { shouldExitProgram: false },
    );
  }

  for (const [zip, dir, files] of [[chromeZip, chromeDir, chromeFiles], [firefoxZip, firefoxDir, firefoxFiles]]) {
    report(zip);
    console.log(`  permissions: ${permissionsOf(dir).join(", ")}`);
    for (const f of files) console.log(`  ${f}`);
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(`pack failed: ${err && err.message ? err.message : err}`);
    process.exit(1);
  },
);
