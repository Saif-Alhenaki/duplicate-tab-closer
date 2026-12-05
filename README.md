<p align="center">
  <img src="icons/icon128.png" alt="Duplicate Tab Closer icon" width="96">
</p>

<h1 align="center">Duplicate Tab Closer</h1>

<p align="center">
  A small browser extension that finds duplicate tabs and closes the older copies with one click.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/duplicate-tab-closer/kdbobogifbmlcflffffmkmjhfofomagj"><b>Get it for Chrome</b></a>
  &nbsp;·&nbsp;
  <a href="https://addons.mozilla.org/firefox/addon/dupe-tab-closer/"><b>Get it for Firefox</b></a>
</p>

<p align="center">
  <img src="assets/popup.png" alt="The extension popup in light, dark and Arabic, listing the groups of duplicate tabs with a Close copies button for each" width="720">
</p>

## Features

**New in 2.0**

- **Undo:** every close, by button, shortcut or auto-close, can be undone. Tabs come back in their windows and places, pinned again, for the rest of the browser session. A tab's back history and scroll position can't come back.
- **Duplicate groups:** the popup lists each page that is open more than once (icon, title, site, ×N copies). Click a row to jump to that tab, or press **Close copies** to clean up one page.
- **Auto-close (off by default):** open a page that is already open and the old tab closes while the new one stays. The tab on screen in any window, pinned tabs, tabs playing sound and Firefox container tabs are never closed, and it waits while the browser restores tabs.
- **Keyboard shortcut:** **Close duplicates** on Alt+Shift+D.
- **Settings page:** auto-close, count on the icon, shortcut and language, each with a short "?" note. Changes save instantly.
- **Arabic:** the whole popup and settings page in Arabic, right to left.
- **More accurate matching:** site rules for YouTube, Google Docs, Amazon and more, plus encoded addresses (see below).

**Since 1.x**

- **Live count:** the toolbar icon shows how many duplicate tabs you have open.
- **Keeps the right tab:** closes older copies and keeps the one you used most recently.
- **Pinned-safe mode:** **Close duplicates · keep pinned** closes only the non-pinned copies.
- **Light and dark mode:** follows your browser or system theme.
- **Private by design:** no network requests, no analytics, nothing leaves your device. See the [privacy policy](PRIVACY.md).

## How matching works

- **Same page, different address:** `http` and `https`, `www.` and `m.`, a trailing slash, parameter order, empty parameters and percent-encoding (an Arabic address and its encoded form) don't make a different page, and 60+ tracking parameters (`utm_`, `fbclid`, `gclid`, `msclkid` and more) are removed.
- **Anchors:** plain `#anchors` are ignored, but web-app routes and app state after `#` are kept, so Gmail `#inbox` and `#sent` stay different. On a site's front page and in local files the part after `#` always counts.
- **Site rules:** YouTube, Google Search, Google Docs/Sheets/Slides/Drive, Amazon, X/Twitter, Reddit, Wikipedia mobile, and share codes on Instagram, TikTok, Facebook, LinkedIn and Spotify. GitHub keeps every parameter.

Private and normal windows never match each other, and neither do Firefox containers. When unsure, two addresses are treated as different pages.

## Keyboard shortcut

**Close duplicates** is Alt+Shift+D by default. In Chrome and other Chromium browsers, change it on the browser's shortcuts page (the settings page has a button that opens it). In Firefox, change it right on the settings page.

## Arabic support

Choose **Auto**, **English** or **العربية** under Language in the settings page. Auto follows the browser's language.

## Privacy

Only the `tabs` and `storage` permissions, plus `favicon` in Chrome and other Chromium browsers (site icons from the browser's own icon store; nothing is downloaded). No network requests, no analytics, nothing leaves your device. Read the full [privacy policy](PRIVACY.md).

## Browser support

Chrome, Edge, Brave, Opera, Vivaldi and other Chromium browsers, plus Firefox 115.11 and newer.

## Install from this code

**Chrome, Edge, Brave, Opera or Vivaldi:** open `chrome://extensions`, turn on Developer mode, press **Load unpacked** and pick this folder.

**Firefox:** open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on** and pick `manifest.json`.

## Development

There is no build step: the folder loads unpacked as it is.

```
npm install
npm run check   # type checks + 300+ URL cases
npm run lint    # web-ext lint
npm run pack    # store zips in dist/
npm run e2e     # browser test in Chromium and Firefox (see dev/e2e/run.mjs)
```

`npm run pack` writes `duplicate-tab-closer-2.0.0-chrome.zip` and `duplicate-tab-closer-2.0.0-firefox.zip` to `dist/`.

See the [changelog](CHANGELOG.md) for what changed in each version.

## Reuse the matcher

`matcher.js` is one standalone file with no browser APIs, so other extensions and scripts can use the same matching. `matchKey(url)` returns the page key: two addresses are the same page exactly when their keys are equal. It is a plain script (no `export`), so in Node load it the way `test/check-urls.mjs` does:

```js
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sandbox = vm.createContext({ URL, URLSearchParams, TextEncoder, TextDecoder });
vm.runInContext(readFileSync('matcher.js', 'utf8'), sandbox);
const { matchKey } = sandbox;

const same = (a, b) => matchKey(a) === matchKey(b);
console.log(same('https://www.youtube.com/watch?v=M7lc1UVf-VE&t=42s', 'https://youtu.be/M7lc1UVf-VE?si=abc')); // true
console.log(same('https://example.com/news?utm_source=mail', 'http://example.com/news/'));                    // true
console.log(same('https://mail.google.com/mail/u/0/#inbox', 'https://mail.google.com/mail/u/0/#sent'));        // false
```

In an extension, load `matcher.js` before your own script (or `importScripts("matcher.js")` in a service worker) and call `matchKey` directly. The site rules are one table, `SITE_RULES`, in the same file.

## Contributing

Missed or wrong matches, bug reports and new site rules are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to report a match and how to add a site rule with its test pairs.

## License

[MIT](LICENSE)
