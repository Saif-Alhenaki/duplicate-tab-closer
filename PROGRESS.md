# PROGRESS
plan: PLAN.md
phase: 1 — Version 2.0
status: in-progress
tested: none
untested: none
brain: not yet
updated: 2026-12-05 02:10

## About
- Duplicate Tab Closer: Chrome/Chromium + Firefox 115+ extension, MV3, plain JS with // @ts-check
- Node 26.13.0, npm 11.20.0 · Chrome 158, Edge 158, Firefox installed · Playwright chromium-1255 cached
- Public repo, store items live (Chrome Web Store + Firefox add-on dupe-tab-closer)
- github: https://github.com/Saif-Alhenaki/duplicate-tab-closer

## Steps
- [x] 1.1 Add E folder to GitHub Desktop — listed there, marker made
- [x] 1.2 Dev tooling — sonnet:medium · TS 7.0.2, web-ext 10.9, stage list ok
- [x] 1.3 matcher.js — opus · all 274 cases pass
- [x] 1.4 URL cases + check script — sonnet:high · 274 cases, 0.08 s
- [x] 1.5 background.js rewrite — opus · tsc clean
- [x] 1.6 i18n core — opus · 58 keys, Arabic six plural forms
- [x] 1.7 Popup redesign + preview harness — sonnet:high · lead checked 19 shots, count moved to site line
- [x] 1.8 Settings page — sonnet:high · lead checked shots, RTL and Firefox mode ok
- [~] 1.9 Fresh-head review — opus:xhigh (background, read-only)
- [~] 1.10 Manifest 2.0.0, check + lint clean — opus · manifest written early for the pages
- [x] 1.11 Docs: README, PRIVACY, CHANGELOG, STORE — sonnet:medium · Arabic checked, Firefox texts made full
- [ ] 1.12 Pack store zips — opus (one command)
- [~] 1.13 Store + README screenshots — sonnet:medium (background)
- [ ] 1.14 Remove old Desktop copy — opus

## Done
- v1.1.0 shipped before this plan

## Parked

## Map
- dev/shoot.mjs + dev/fake-api.js + dev/scenarios/ — preview screenshots with a fake extension API (npm run shots popup)
- PLAN.md — the plan · CLAUDE.md — rules for every session and helper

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
- Added: if auto-close removes the tab on screen in that window, the new copy is shown first; auto-closes within 3 s share one Undo
- Undo: a window that is gone gets a new window; a Firefox container tab comes back in its container, or in the default one if Firefox refuses (no cookies permission)

## Later

## Next
Finish 1.1 → 1.2 and 1.4 in background while 1.3 is written
