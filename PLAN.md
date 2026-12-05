# PLAN — Duplicate Tab Closer 2.0

folder: duplicate-tab-closer
type: Chrome + Firefox browser extension (Manifest V3, plain JavaScript with type checks)
guide: no — one small extension with a handful of files; "How it's built" below is enough
Code effort: his choice in Code, and it may change from session to session — the plan works the same at any effort. Never ultracode.
how to use: put this file in the project root, then say "do phase 1". After each phase: /clear, then "do phase N". Tests run only when you say "test phases X–Y".
workers: [opus] = the main session (Opus 5.5, at whatever effort is set in Code) · [opus:effort] = Opus 5.5 helper · [sonnet:effort] = Sonnet 5.5 helper · [haiku:effort] = Haiku 5.5 helper · efforts: low < medium < high < xhigh < max. Code may raise a model or an effort, never lower one. Change any tag you disagree with.

## At a glance
| Phase | Name | Mode | Run on | You get |
|-------|------|------|--------|---------|
| 1 | Version 2.0 | live (code only), then headless: pack zips | Opus · xhigh | Accurate matching, duplicates list, undo, auto-close, shortcut, Arabic, settings page with help notes, store zips + store texts |
| 2 | Real site icons | live (code only), then headless: pack zips | Opus · xhigh | Real site icons in the Chrome popup list instead of letter circles |
| Test | Phases 1–2 | quick | — | The extension loaded in Chrome and Firefox and every feature tried |
| 3 | Public repo polish | live (code only) | Opus · xhigh | A tidy public repo: contributing guide, issue forms, topics, a 2.0.0 release with the zips; working notes kept on this computer only |

## Vision
The same small, private duplicate-tab tool, rebuilt as version 2.0: it never misses a real duplicate and never closes a different page. New: a list of duplicate groups in the popup, undo, optional auto-close, a keyboard shortcut, Arabic, and a simple settings page where every setting has a "?" note. Quality bar: feels like a polished store extension, zero network requests, no new permissions.

## Targets
- Platform: Chrome and every Chromium browser (Edge, Brave, Opera) + Firefox 115 and newer, desktop. One code base, one manifest.
- Performance: badge right within about 300 ms of a tab change; smooth with 500+ open tabs.
- Permissions: only "tabs" and "storage", exactly like 1.1.0.
- Privacy: no network requests, no analytics, nothing leaves the device.
- Tech: plain JavaScript with // @ts-check and JSDoc, checked by tsc --noEmit. No build step: the folder loads unpacked as it is.

## Decisions (change any before phase 1 if wrong)
- Version 2.0.0.
- Code: JavaScript + type checks, not full TypeScript, so Firefox reviewers get the real files and no source-code upload is ever needed.
- Project moved by Claude from the Desktop to E:\Claude Workspace\duplicate-tab-closer (same repo, same history, same GitHub link). Code deletes the old Desktop folder and its GitHub Desktop entry at the end of this phase.
- The repo stays public: it is his showcase project.
- Auto-close is a setting, off by default (also for users updating from 1.1.0, so nobody gets surprised). When on: when a tab becomes a duplicate (a new tab, or a tab navigated to a page that is already open), the OLD copies close and the new tab stays. A pinned old tab is never auto-closed. An old tab playing sound is never auto-closed. Auto-closed tabs go into the undo list.
- Matching scope: all windows (as now), but private and normal windows never match each other, and Firefox containers never match each other.
- YouTube: the same video counts as the same page whatever the extras (timestamp, playlist, share code).
- The two close buttons stay: "Close duplicates" (keeps the most recently used copy) and "Close duplicates · keep pinned".
- Shortcut: "Close duplicates", suggested Alt+Shift+D. Chrome does not let an extension change its own shortcut, so in Chrome the settings page shows the current shortcut and a button that opens chrome://extensions/shortcuts. Firefox changes it right in the settings page (commands.update), with commands.openShortcutSettings as fallback.
- Languages: English + Arabic. Setting "Language: Auto / English / العربية". Auto follows the browser. Arabic turns the popup and settings right-to-left. The extension name stays "Duplicate Tab Closer" in both languages; the store description gets an Arabic version.
- Undo: keeps the tabs from the last close action (button, shortcut or auto-close) for the browser session and reopens them in their windows and places, pinned state restored. A tab's back history and scroll can't come back (that would need a new permission).
- Help notes: every setting has a small "?" that shows a short note on hover, keyboard focus or tap.
- Same Chrome Web Store item and same Firefox add-on. The Firefox id duplicate-tab-closer@local.extension never changes.
- Not in 2.0 (picked out): sites to never touch, choosing which copy to keep, right-click menu. They sit under Later.

## How it's built
- matcher.js: pure functions with no browser API, so the same file runs in the browser and in Node. matchKey(url) gives the page key; the site rules live in one data table in the same file (or rules.js next to it).
- background.js (service worker in Chrome, background script in Firefox): owns tab tracking, the last-used map, grouping, the badge, closing, auto-close, the undo list, the shortcut and all messages. Uses matcher.js.
- popup.html / popup.css / popup.js: count, duplicate groups list, close buttons, undo bar, link to settings. Talks to background only through messages.
- options.html / options.css / options.js: the settings page. Reads and writes settings in storage.sync; background listens to storage changes.
- i18n.js: a small t(key, subs) helper that loads the chosen language's _locales/<lang>/messages.json (a local file inside the extension, no network) and sets the page's lang and dir. _locales/en and _locales/ar also feed the manifest name and description for the stores.
- Storage: settings in storage.sync; last-used map and undo list in storage.session (cleared when the browser closes), each behind one in-memory copy with a single write queue so updates never overwrite each other.
- Dev tooling (never shipped): package.json with typescript, @types/chrome and web-ext; tsconfig.json with checkJs; scripts check (tsc + URL cases), lint (web-ext lint), pack (store zips). node_modules and dist are ignored by git.

## Risks
- A wrong close is worse than a miss (it can lose a page the user needed) → rule: when unsure, two addresses are different pages; the URL cases file has as many "must stay different" pairs as "must match" pairs; the fresh-head review (item 9) hunts for wrong matches first.
- Auto-close closes something the user wanted (redirects, login pages, single-page apps) → it acts only once the new tab's address has settled, skips pinned and sound-playing tabs, every close goes to Undo, and it is off by default.
- Site rules miss sites or go out of date → rules are one data table, easy to extend; global rules stay conservative.
- One manifest for both browsers gives store warnings → web-ext lint plus loading in both browsers; keep 1.1.0's background layout (service_worker + scripts), which already passed both stores.
- Store review delays → no new permissions and a short, plain changelog.

## Global rules
- Never add a permission or host permission; never add network requests, remote code or analytics.
- Never change the Firefox id or the extension name.
- When unsure whether two addresses are the same page, treat them as different.
- Every text a user sees goes through t() and exists in English and Arabic; nothing hard-coded.
- The repo is public: never commit secrets, node_modules, dist or zips; the two old v1.0 copy folders stay out of git (already ignored).
- Helpers: change files with small edits, never rewrite a whole existing file, keep LF line endings.

## Phase 1 — Version 2.0
Goal: ship version 2.0.0, accurate and feature-complete, with store zips and store texts ready for him to upload.
Mode: live — code only, no app (Node for the checks); then headless: pack the store zips
Run on: Opus · xhigh
Build:
- [haiku:low] Add E:\Claude Workspace\duplicate-tab-closer to GitHub Desktop.
- [sonnet:medium] Dev tooling: package.json (private, dev dependencies only: typescript, @types/chrome, web-ext), tsconfig.json (allowJs, checkJs, noEmit, strict, target ES2022, lib DOM + ES2022), a small types file for the Firefox-only bits (the browser global, commands.update, commands.openShortcutSettings, tab.cookieStoreId); npm scripts: check = tsc then node test/check-urls.mjs, lint = web-ext lint, pack = node scripts/pack.mjs. Add node_modules/ and dist/ to .gitignore. Put // @ts-check at the top of every JS file. Keep LF line endings.
- [opus] matcher.js — the main fix. matchKey(url) must make these the same page:
  - http and https; host case; a leading www. or m.; default ports; a trailing slash; empty parameters; parameter order.
  - percent-encoding: decode encoded safe characters and make hex upper case, so %d8%b3 = %D8%B3 = the Arabic letter itself.
  - plain anchors (#section, #:~:text=...) are dropped, BUT the hash is kept when it is a route: it starts with / or !, or contains / or =, and always on hosts that route by hash (start with mail.google.com, where #inbox and #sent are different pages; add the other big hash-routed apps you know).
  - global tracking parameters: keep 1.1.0's list, add safe ones (srsltid, mkt_tok, _kx, rb_clickid, s_cid, irclickid, epik, ck_subscriber_id, and others you know), and REMOVE the risky generic ones that are real content on many sites (source, src, from, ref, ref_url, referrer, campaign, campaignid); those only get dropped inside site rules where they are known tracking.
  - site rules, one data table, starting with:
    - YouTube: youtu.be/ID, /shorts/ID, /live/ID, m.youtube.com and music links of the same video → youtube.com/watch?v=ID; keep only v (drop si, t, start, feature, pp, ab_channel, list, index).
    - Google search on any google TLD (/search): keep only q, tbm, udm, tbs, start.
    - Google Docs, Sheets, Slides, Drive files: /d/ID/edit, /view, /preview and their ?usp=sharing, ?usp=drive_link, ouid, rtpof, sd are one file; KEEP authuser (another account), Docs tab= and Sheets #gid= (another sheet).
    - Amazon on any amazon TLD: /dp/ASIN, /gp/product/ASIN and /Product-Name/dp/ASIN/ref=... → amazon.<tld>/dp/ASIN, no parameters.
    - X / Twitter: twitter.com = x.com (and mobile.); drop s, t, ref_src.
    - Reddit: www., old., new., np. and m. are one site; drop share_id, rdt, ref_source.
    - Instagram, TikTok, Facebook, LinkedIn, Spotify: drop their share parameters (igsh, igshid, _r, _t, is_from_webapp, sender_device, mibextid, rcm, trk, si).
    - GitHub: keep every parameter (ref can be a branch) — the example of why risky parameters are not global.
  - groupKey(tab) = private flag + Firefox container (cookieStoreId) + matchKey(tab.pendingUrl or tab.url), so tabs that are still loading match by where they are going.
  - Plain-word comments; the rules table easy for anyone to extend.
  - If Firefox 115 can't load the background as an ES module, load matcher.js and background.js as plain scripts in order, and have the Node check load matcher.js the same way (node:vm).
- [sonnet:high] test/url-cases.json + test/check-urls.mjs, written from the matcher spec above (independent from the matcher's writer): at least 90 pairs, each with "same" or "different" and a short reason, about half of each. Must cover every rule above plus: Arabic and other encoded addresses, Gmail #inbox vs #sent (different), plain #section anchors (same), GitHub ?ref=main vs ?ref=dev (different), localhost:3000 vs localhost:3001 (different), file:// paths, Docs authuser=0 vs authuser=1 (different), Sheets #gid=0 vs #gid=5 (different), YouTube watch vs youtu.be with si and t (same), Google search same q with ved/ei/sca_esv (same), different q (different), http vs https (same), query order (same). The script prints each failing pair with both keys and exits 1 on any failure; it runs in well under a second. Every pair must pass before the phase ends.
- [opus] background.js rewrite:
  - grouping with groupKey; skip browser and extension pages (chrome://, edge://, brave://, opera://, about:, chrome-extension://, moz-extension://, view-source:, devtools://) and blank new tabs, as 1.1.0 does.
  - last-used map: in-memory copy + one write queue to storage.session (fixes lost updates when events come together); on wake, fill missing entries from tab.lastAccessed instead of stamping active tabs as "now".
  - badge: debounced about 150 ms; number = tabs that "Close duplicates" would close; can be turned off in settings.
  - closing: save the tabs to the undo list first (url, title, window, index, pinned), then remove them one by one with Promise.allSettled so one already-gone tab never stops the rest.
  - auto-close (only when the setting is on): when a tab's address changes, wait until it has settled (status complete, or 1.5 s after the last address change, whichever comes first); if other tabs share its groupKey, close those older copies, never the tab that just became a duplicate, never a pinned tab, never a tab playing sound, never the active tab of another window. Tabs reopened by Undo are ignored by auto-close for 10 seconds so Undo never loops.
  - shortcut: commands entry "close-duplicates" (suggested Alt+Shift+D) runs the normal close.
  - messages: getStatus → count + groups (each: key, title and favicon of the newest-used tab, host, tabs with id, title, windowId, pinned); closeDuplicates {mode}; closeGroup {key}; focusTab {id} (also focuses its window); undo; getUndo.
  - update from 1.1.0: onInstalled with reason "update" writes the default settings without touching anything else.
- [opus] i18n core: _locales/en/messages.json and _locales/ar/messages.json with every string (popup, settings, help notes, shortcut description, store name and description; manifest uses __MSG_ keys, default_locale "en"); i18n.js with t() and the language setting (Auto / English / العربية) that switches pages at once and sets dir="rtl" for Arabic. Arabic written the way an Arabic user would say it, not word for word.
- [sonnet:high] Popup redesign (popup.html, popup.css, popup.js), same light/dark Google-like look as 1.1.0, width 340 px, RTL-ready (logical CSS properties), every text through t():
  - header: the name, the big count (red above 0, grey at 0) and a gear button that opens settings (runtime.openOptionsPage).
  - groups list: favicon (letter circle when missing), page title on one line with an ellipsis, host in small grey, "×N"; clicking a row focuses that group's most recently used tab and its window; a small "Close copies" button per row; the list scrolls past about 300 px.
  - empty state: a short friendly "No duplicate tabs right now" line.
  - the two close buttons at the bottom as in 1.1.0.
  - undo bar after any close, and when the popup opens while the undo list has tabs: "Closed N tabs · Undo".
  - a small line showing "Auto-close: on/off" that opens settings.
  - full keyboard use (Tab, Enter, visible focus).
  - check: a test page that loads popup.html with a fake messages API; screenshots of light, dark and Arabic with 0, 3 and 20 groups into dev/screens/. The lead looks at the screenshots himself before calling the item done.
- [sonnet:high] Settings page (options.html, options.css, options.js; options_ui in the manifest with open_in_tab true), one simple column in the same style, saves instantly with a small "Saved" tick, no save button. Settings, each with a "?" help note:
  - Auto-close duplicates (off) — note: "When this is on and you open a page that is already open, the old tab closes and the new one stays. Pinned tabs and tabs playing sound are never closed. Changed your mind? Press Undo in the popup."
  - Show the count on the icon (on) — note on what the number means.
  - Keyboard shortcut: shows the current one (commands.getAll). Chrome and Chromium: a "Change" button that opens chrome://extensions/shortcuts with tabs.create. Firefox: a box that records the keys and saves them with commands.update, a "Reset" button, and openShortcutSettings as fallback. Note explains both.
  - Language: Auto / English / العربية — note: "Auto follows your browser's language."
  - "?" behaviour: note shows on hover, on keyboard focus and on tap (stays until tapping elsewhere), never leaves the window, flips side in RTL, linked with aria-describedby.
  - footer: version, links to GitHub and the privacy policy.
- [opus:xhigh] Fresh-head review, read-only, of matcher.js, the auto-close and undo code and the storage queue. Questions: can any rule make two different pages match? can auto-close ever close the tab the user just opened, a pinned tab or a sound-playing tab, or loop with Undo? any race when two copies open at the same moment, or when the service worker wakes mid-event? anything that breaks in Firefox 115 or in a private window? Each finding with file and line, plus a checked-and-fine list. The lead proves each finding against the code before fixing; leave time for the fixes.
- [opus] manifest.json 2.0.0: version, default_locale, __MSG_ name and description, commands, options_ui, the same two permissions, same Firefox id. Run npm run check and npm run lint and fix every error; note any remaining lint warnings with the reason in PROGRESS.md.
- [sonnet:medium] Docs: README (new features, how matching works in three lines, the screenshots, install from code, privacy, Arabic support, link to the changelog), PRIVACY.md (settings in sync storage, undo list in session storage, still nothing leaves the device, "Last updated: December 2026"), CHANGELOG.md (2.0.0 entry), STORE.md for him in Notepad Formatted-view style (no backticks, code blocks, three-dash lines or quote lines): Chrome short description (132 characters max) and full description in English and Arabic, Firefox summary and description in English and Arabic, "What's new in 2.0" text, and a short upload checklist for both stores.
- [haiku:low] Headless pack: npm run pack makes dist/duplicate-tab-closer-2.0.0-chrome.zip and dist/duplicate-tab-closer-2.0.0-firefox.zip with manifest.json at the zip root and only the shipped files (manifest, js, html, css, icons, _locales, LICENSE); never node_modules, test, dev, scripts, docs, assets or the old copy folders. List each zip's files in PROGRESS.md.
- [sonnet:medium] Store and README screenshots from the popup test page: assets/popup.png replaced with light + dark + Arabic shots, and 1280×800 store shots (popup and settings page) in assets/store/. (can wait)
- [opus] Remove the old copy, as the very last step: first prove the E folder is complete (same files as C:\Users\saif7\Desktop\duplicate-tab-closer, including the two old v1.0 copy folders, and this phase pushed to GitHub), then delete C:\Users\saif7\Desktop\duplicate-tab-closer and remove its now-missing entry in GitHub Desktop (computer use if nothing else reaches it). If either can't be done, say so in the report.
Done when:
- npm run check passes every URL pair and npm run lint shows no errors.
- Loaded unpacked in Chrome and Firefox: youtu.be links with ?si= and the same youtube.com/watch link, http vs https, and a Docs link with ?usp=sharing all count as duplicates; Gmail #inbox and #sent do not.
- The popup lists the groups; closing and Undo work; with auto-close on, opening an already-open page closes the old tab and keeps the new one.
- Switching the language to Arabic turns the popup and settings right-to-left; the shortcut closes duplicates and can be changed; every "?" shows its note.

## Phase 2 — Real site icons
Goal: show each site's real icon in the popup list in Chrome, with no new permission prompt and no network request.
Mode: live — code only, no app (Node for the checks); then headless: pack the store zips
Run on: Opus · xhigh
Build:
- [opus] Chrome: add the "favicon" permission to the root manifest.json. Chrome's docs say it shows no new warning when "tabs" is already there, so users get no new prompt. The popup builds each group's icon from Chrome's local icon store: runtime.getURL("/_favicon/") with pageUrl = the group's newest-used tab address and size = 32 (twice the shown size, for sharp icons). It is a local extension address, never a network request. Use it only where the favicon permission exists (Chromium); Firefox keeps today's rule (data: icons, else the letter circle). If an icon fails to load or comes back as Chrome's grey default globe, show the letter circle instead.
- [opus] scripts/pack.mjs: build two different packages: the Chrome zip keeps "favicon"; the Firefox zip's manifest.json has "favicon" removed (Firefox doesn't know it). Lint the Firefox package with web-ext lint. The two zips are no longer the same file.
- [sonnet:medium] PRIVACY.md and STORE.md: list "favicon" (Chrome only): shows site icons from the browser's own local icon store, nothing is downloaded. Keep LF line endings and change files with small edits.
- [sonnet:medium] Redo the popup screenshots, store shots and assets/popup.png with real icons (the fake API returns _favicon-style icons from local test images). (can wait)
- [opus] npm run check, npm run lint and npm run pack; list both zips' files and the Firefox manifest's permissions in PROGRESS.md.
Done when:
- In Chrome the popup list shows the real YouTube, Gmail and GitHub icons; a site with no icon shows its letter circle.
- Installing the new Chrome zip over 1.1.0 shows no new permission prompt.
- The Firefox zip has no "favicon" permission and Firefox lint shows no errors.

## Test — Phases 1–2 (done)
Run only when the user says so ("test phases 1-2"). Done 2026-12-05: npm run e2e (dev/e2e/) — Chromium 44 pass, Firefox 42 pass; pressing the shortcut key is left to his hand check.
Size: quick
Test:
- Chrome: Playwright with Chromium and the unpacked extension loaded (--load-extension): open the "same" and "different" example pairs as real tabs, read the badge and getStatus, press Close duplicates and Undo, turn auto-close on and open an already-open page, press the shortcut. Screenshots of the popup and settings into dev/screens/test/.
- Firefox: web-ext run with Firefox, the same short pass; the shortcut change in settings.
- Auto-close guards from the review: the tab on screen is never closed (in any window); a tab opened in the background closes the older copy only after it has loaded; reopening a closed window with several tabs closes nothing; Undo after an auto-close does not loop; azure-style root hashes (example.com/#a vs /#b) stay apart.
- He loads both zips himself and clicks through for a minute before uploading.
Done when:
- every "Done when" item of Phases 1–2 passes

## Phase 3 — Public repo polish
Goal: make the public GitHub repo look cared for and easy to contribute to, with no internal working notes in it.
Mode: live — code only, no app
Run on: Opus · xhigh
Build:
- [opus] Take the working notes out of the public repo but keep them on this computer: stop tracking PLAN.md, PROGRESS.md, LESSONS.md and STORE.md (git rm --cached, the files stay on disk), add the four names to .gitignore, and add one line to CLAUDE.md: these four files are local only in this public repo and are not synced through GitHub. No history rewrite and no force-push.
- [sonnet:medium] CONTRIBUTING.md, short and friendly: how to report a missed or wrong match (the two addresses and what was expected); how to add a site rule in matcher.js together with a "same" or "different" pair in test/url-cases.json; npm install and npm run check before a pull request; the house rules in five lines (no new permissions, no network requests, every text in both _locales/en and _locales/ar, when unsure two addresses are different pages, small pull requests). Add two GitHub issue forms in .github/ISSUE_TEMPLATE: "Wrong or missed match" (address A, address B, expected same or different, browser and version) and "Bug report". Keep LF line endings.
- [sonnet:medium] README, small edits only: a "Reuse the matcher" section (matcher.js is one standalone file with no browser APIs; matchKey(url) returns the page key; a short Node example that loads it the same way test/check-urls.mjs does — run the example before writing it down), a "Contributing" section that links CONTRIBUTING.md, and npm run e2e added to the Development list. Keep LF line endings.
- [haiku:low] GitHub repo settings (gh if it is installed and signed in, else the GitHub API with the stored git credential, else computer use): description "Browser extension for Chrome and Firefox that finds and closes duplicate tabs. Site-aware matching, undo, auto-close, Arabic. No network requests."; website = the Chrome Web Store link from the README; topics: browser-extension, chrome-extension, firefox-addon, webextension, manifest-v3, tabs, duplicate-tabs, productivity, arabic.
- [opus] Release, after everything above is pushed: tag v2.0.0 on main and create the GitHub Release "2.0.0" with the 2.0.0 text from CHANGELOG.md and the two zips already in dist/ attached exactly as they are (do not rebuild them: they are the tested ones he uploads to the stores).
Done when:
- The GitHub page shows the new description, the topics and a 2.0.0 release with both zips, and its file list has no PLAN.md, PROGRESS.md, LESSONS.md or STORE.md; the four files still exist in E:\Claude Workspace\duplicate-tab-closer.
- The README shows "Reuse the matcher" and "Contributing", and npm run check still passes.

## Later
- Sites to never touch (a list of sites the extension ignores).
- Choose which copy to keep (most recently used / oldest / the one in this window).
- Right-click menu: "Close copies of this tab".
- Microsoft Edge Add-ons store (the same Chrome zip, free to publish).
- Only this window mode.
- Publish matcher.js as a small standalone library (npm) with its test cases, so other extensions can reuse it.
