# PROGRESS
plan: PLAN.md
phase: 2 — Real site icons
status: done
tested: none
untested: Phases 1–2
brain: updated after Phase 2
updated: 2026-12-05 13:30

## About
- Duplicate Tab Closer: Chrome/Chromium + Firefox 115.11+ extension, MV3, plain JS with // @ts-check
- Node 26.13.0, npm 11.20.0 · Chrome 158, Edge 158, Firefox installed · Playwright chromium-1255 cached
- Public repo, store items live (Chrome Web Store + Firefox add-on dupe-tab-closer)
- github: https://github.com/Saif-Alhenaki/duplicate-tab-closer

## Steps

## Done
- v1.1.0 shipped before this plan
- Phase 1 — Version 2.0: new matcher (304 URL cases), background rewrite with auto-close and Undo, popup groups list, settings page, Arabic RTL, Alt+Shift+D, review fixes, docs and store texts, store shots, zips in dist/ (71 KB: manifest, LICENSE, 6 scripts, popup and options pages, icons, _locales en/ar); old Desktop copy in the Recycle Bin and out of GitHub Desktop (untested)
- Phase 2 — Real site icons: Chrome popup icons from the browser's icon store ("favicon" permission, no new prompt), separate Chrome and Firefox packages, docs and store texts, re-shot popup, store and README pictures (untested)
  - Chrome zip 72.5 KB, 20 entries, permissions tabs, storage, favicon · Firefox zip 72.5 KB, same 20 entries, permissions tabs, storage · entries: manifest.json, LICENSE, background.js, i18n.js, matcher.js, options.css/html/js, popup.css/html/js, icons/icon16, 48, 128.png, _locales/en and ar messages.json

## Parked

## Map
- dev/shoot.mjs + dev/fake-api.js + dev/scenarios/ — preview screenshots with a fake extension API (npm run shots popup · node dev/shoot.mjs store)
- dev/store/ — frame pages for the store and README pictures → assets/store/, assets/popup.png
- test/url-cases.json — the "same / different" address pairs (npm run check) · npm run pack → dist/package-chrome, dist/package-firefox and the two zips (ignored) · npm run lint lints dist/package-firefox
- dev/icons/ — SVG test icons the preview server answers /_favicon/ with (globe.svg = no icon); fake-api.js with firefox: true has no icon store
- STORE.md — store texts and upload checklists · PLAN.md — the plan · CLAUDE.md — rules for every session and helper

## Decisions
- Scripts load as plain scripts, not ES modules: Firefox 115 safe; Chrome service worker uses importScripts("matcher.js"), Firefox background lists matcher.js then background.js
- Guide: no (plan says so)
- Arabic wording follows Chrome's Arabic UI: علامة تبويب for tab, verbal nouns on buttons (إغلاق، تغيير، تراجع), Western digits like the badge
- Added: popup copy count moved onto the site line so titles get the full width
- Dev only: playwright-core added for preview screenshots, driving the installed Chrome (channel chrome), never shipped
- Matcher, stricter than 1.1.0: pk_, ga_ and fb_ prefixes became exact name lists (pk_id can be a real id); share_token is no longer dropped (it can be an access token); bare flags like ?print are kept; + vs %20 and / vs %2F stay different
- Added: more hash-routed hosts (diagrams.net, Telegram Web, Outlook, iCloud, Zoho, Excalidraw…) and a Wikipedia mobile rule — Telegram #chat ids and draw.io #G file ids would otherwise wrongly match
- Added: Firefox tabs hidden by tab-group extensions are never counted or closed
- Popup favicons: only icons the browser already holds as data: addresses are shown, others get the letter circle — loading a site's icon URL would be a network request (Chrome gives https icon URLs, so Chrome users mostly see letters)
- Auto-close: a fresh browser session counts every open tab as settled, so start-up session restore never auto-closes; after a worker wake, an unseen loading tab is checked
- Auto-closes within 3 s of the first one share one Undo
- Review fix, deviates from the plan: auto-close never closes ANY tab on screen (the plan only protected other windows' visible tab); the old "show the new copy first" step is gone
- Review fixes, auto-close only acts when sure: the new page must be fully loaded (rechecked up to ~1 min), the old copies settled and not mid-navigation; only the tab on screen or a tab opened in the last 30 s triggers it; quiet for 20 s after browser start and 5 s after 4+ new tabs within 1 s (those tabs' first page is only remembered); never offline, never discarded, never Firefox container tabs, never popup or app windows
- Review fixes: closing, Undo and auto-close run on one queue; a tab reopened by Undo has its first page only remembered (up to 60 s) instead of a 10 s clock
- Matcher review fixes: the hash is kept on a site's root and /index.html, in file:// pages, on Azure/Entra/Intune/M365 admin, AWS console and SAP Fiori, and whenever it holds : , ( ) ~ + ; { } [ ] $, an encoded ASCII sign or a 25+ character blob; Arabic and slug anchors stay plain
- Matcher review fixes: trk, share_id, share_source and share_from are no longer global tracking (real ids on some sites; LinkedIn and Reddit rules still drop them) → 67 names, docs say 60+; Google search also keeps hl, gl, lr, cr, safe, num, filter, nfpr, ibp, uule, tbo and as_*; file:// hosts keep www. and m.
- Firefox strict_min_version 115.11: Firefox 115.0–115.10 can't load a background with both service_worker and scripts (bug 1860304, fixed in 121 and ESR 115.11); docs say 115.11
- Undo: a window that is gone gets a new window; a Firefox container tab comes back in its container, or in the default one if Firefox refuses (no cookies permission)
- Phase 2 checked in Chromium 1255 (playwright, unpacked Chrome package): getPermissionWarningsByManifest gives only "Read your browsing history" for tabs+storage and for tabs+storage+favicon (favicon alone: "Read the icons of the websites you visit") → no new prompt on update
- Site icons (Chromium): the popup fetches /_favicon/?pageUrl=&size=32 and compares the bytes with the store's answer for https://duplicate-tab-closer.invalid/ (the grey globe, 646 bytes); same → data: icon if the tab has one, else the letter circle; a real icon shows from a blob: address; the icon place stays empty while the local store answers; Firefox is told apart by runtime.getBrowserInfo
- Version stays 2.0.0 (not uploaded yet): the icons go into the 2.0.0 changelog and store texts
- Packages: dist/package-chrome keeps the root manifest byte for byte; dist/package-firefox gets it rewritten without "favicon"; npm run lint lints dist/package-firefox; the old dist/package folder is removed by pack
- CLAUDE.md permission rule now names "favicon" (Chrome package only) as the one exception

## Later

## Next
Plan's phases are done → "test phases 1-2" (PLAN.md Test — Phases 1–2), then he uploads the two zips in dist/ with STORE.md · no app left open
