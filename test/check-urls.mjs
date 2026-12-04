// @ts-check
// Runs every pair in test/url-cases.json through matchKey() from matcher.js.
// Usage: node test/check-urls.mjs [path-to-matcher.js]
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const MIN_CASES = 100;
const here = path.dirname(fileURLToPath(import.meta.url));
const matcherPath = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(here, '..', 'matcher.js');
const casesPath = path.resolve(here, 'url-cases.json');

/** @param {string} message */
function die(message) {
  console.error(message);
  process.exit(1);
}

// ---- load the matcher in a bare context (no chrome, no window) ----
if (!existsSync(matcherPath)) die(`Matcher file not found: ${matcherPath}`);
/** @type {any} */
const context = vm.createContext({ URL, URLSearchParams, TextEncoder, TextDecoder, console });
try {
  vm.runInContext(readFileSync(matcherPath, 'utf8'), context, { filename: matcherPath });
} catch (err) {
  die(`Matcher failed to load (${matcherPath}): ${err instanceof Error ? err.stack || err.message : String(err)}`);
}
const matchKey = context.matchKey;
if (typeof matchKey !== 'function') {
  die(`matchKey is not a top-level function in ${matcherPath} (found: ${typeof matchKey})`);
}

// ---- load and validate the cases ----
if (!existsSync(casesPath)) die(`Cases file not found: ${casesPath}`);
/** @type {unknown} */
let raw;
try {
  raw = JSON.parse(readFileSync(casesPath, 'utf8'));
} catch (err) {
  die(`Cases file is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
}
if (!Array.isArray(raw)) die('Cases file must contain a JSON array.');
/** @type {Array<{ a: string, b: string, expect: 'same' | 'different', why: string }>} */
const cases = [];
const malformed = [];
raw.forEach((item, i) => {
  const ok =
    item !== null &&
    typeof item === 'object' &&
    typeof item.a === 'string' && item.a !== '' &&
    typeof item.b === 'string' && item.b !== '' &&
    (item.expect === 'same' || item.expect === 'different') &&
    typeof item.why === 'string' && item.why !== '';
  if (ok) cases.push(item);
  else malformed.push(`#${i}: ${JSON.stringify(item)}`);
});
if (malformed.length > 0) die(`Malformed cases (need a, b, expect "same"|"different", why):\n  ${malformed.join('\n  ')}`);
if (cases.length < MIN_CASES) die(`Only ${cases.length} URL cases; at least ${MIN_CASES} are required.`);

// ---- run ----
/** @param {string} url @returns {{ key: string } | { error: string }} */
function keyOf(url) {
  try {
    const key = matchKey(url);
    if (typeof key !== 'string') return { error: `matchKey returned ${typeof key}, not a string` };
    return { key };
  } catch (err) {
    return { error: `threw ${err instanceof Error ? err.message : String(err)}` };
  }
}

let failures = 0;
cases.forEach((c, i) => {
  const ka = keyOf(c.a);
  const kb = keyOf(c.b);
  const show = (/** @type {{ key: string } | { error: string }} */ k) => ('key' in k ? JSON.stringify(k.key) : `ERROR: ${k.error}`);
  let problem = '';
  if ('error' in ka || 'error' in kb) problem = 'matcher error';
  else if (c.expect === 'same' && ka.key !== kb.key) problem = 'expected SAME but keys differ';
  else if (c.expect === 'different' && ka.key === kb.key) problem = 'expected DIFFERENT but keys are equal';
  if (!problem) return;
  failures++;
  console.log(`FAIL #${i} [${c.expect}] ${problem}: ${c.why}`);
  console.log(`  a:    ${c.a}`);
  console.log(`  b:    ${c.b}`);
  console.log(`  keyA: ${show(ka)}`);
  console.log(`  keyB: ${show(kb)}`);
});

if (failures > 0) {
  console.log(`${failures} of ${cases.length} URL cases fail`);
  process.exit(1);
}
console.log(`${cases.length}/${cases.length} URL cases pass`);
