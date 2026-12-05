# Changelog

## 2.0.0 — December 2026

### Added

- Undo for every close (button, shortcut or auto-close), for the rest of the browser session.
- Popup list of duplicate groups, with jump to tab and **Close copies** per row.
- Real site icons in the popup list in Chrome and other Chromium browsers, read from the browser's own icon store (new `favicon` permission, Chrome only; no new prompt, nothing downloaded).
- Auto-close setting (off by default, also for people updating from 1.1.0). It never closes the tab on screen, pinned tabs, tabs playing sound or Firefox container tabs, and stays quiet while the browser restores tabs.
- Keyboard shortcut **Close duplicates**, Alt+Shift+D by default.
- Settings page: auto-close, count on the icon, shortcut and language.
- Arabic, right to left, for the whole popup and settings page.
- Site rules for YouTube, Google Search, Google Docs/Sheets/Slides/Drive, Amazon, X/Twitter, Reddit, Wikipedia mobile, Instagram, TikTok, Facebook, LinkedIn and Spotify.
- Separate matching for private and normal windows and for Firefox containers.
- Dev tooling: type checks, 300+ URL test cases, web-ext lint and a pack script.

### Changed

- New matcher: `http`/`https`, `www.`/`m.`, trailing slash, parameter order, empty parameters and percent-encoding no longer make a different page.
- 60+ tracking parameters are removed. Web-app routes and app state after `#` are kept, plain anchors are ignored; on a site's front page and in local files the part after `#` always counts.
- Background rewritten.
- When unsure, two addresses are treated as different pages.

### Fixed

- Missed duplicates from encoded addresses.
- Missed duplicates from YouTube, Google Docs and Amazon link variants.
- Wrong matches caused by generic words like `ref` and `source` being dropped as tracking.
- Lost last-used updates when events arrive together.

## 1.1.0

- Live count on the icon.
- Keeps the most recently used tab.
- Pinned-safe mode.
- Tracking-code matching.
- Light and dark mode.

## 1.0.0

- First release.
