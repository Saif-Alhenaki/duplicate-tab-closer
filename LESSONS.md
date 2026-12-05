# Lessons

What this project taught. The boss moves the ones that help other projects into the Code Brain.

### Computer use on GitHub Desktop: request "GitHub Desktop" and "githubdesktop.exe" together
- Find: GitHub Desktop window hidden in screenshot, githubdesktop.exe not in allowlist, app-3.7.1, computer use masked window, Add repository click
- When: Windows, computer use, GitHub Desktop 3.7
- Problem: the grant for "GitHub Desktop" covers the launcher in AppData\Local\GitHubDesktop, but the window belongs to app-3.7.1\githubdesktop.exe, so screenshots hid it
- Do: ask for both names in the first request_access call; the window may sit on the second monitor (switch_display)
- Status: proven · From: duplicate-tab-closer, Phase 1, 2026-12-05 → brain

### TypeScript checkJs for a WebExtension: @types/chrome 0.3.x already declares the browser global
- Find: declare var browser, duplicate identifier, typeof browser undefined, @types/chrome 0.3.9, TypeScript 7, checkJs, Firefox types
- When: TypeScript 7.0 + @types/chrome 0.3.9, plain JS with // @ts-check, one code base for Chrome and Firefox
- Do: do not declare browser yourself; add only Firefox-only members (tabs.Tab cookieStoreId and hidden, tabs.CreateProperties cookieStoreId, commands.update / reset / openShortcutSettings) by merging into namespace chrome in a .d.ts; set "types": ["chrome"] explicitly
- Status: proven · From: duplicate-tab-closer, Phase 1, 2026-12-05 → brain

### One MV3 manifest for Chrome and Firefox: three web-ext lint warnings are expected and harmless
- Find: BACKGROUND_SERVICE_WORKER_IGNORED, KEY_FIREFOX_UNSUPPORTED_BY_MIN_VERSION, data_collection_permissions, strict_min_version 115, web-ext lint warnings
- When: manifest with background service_worker plus scripts, strict_min_version 115 and data_collection_permissions
- Do: accept these three warnings (Firefox ignores service_worker; older Firefox ignores data_collection_permissions); errors must still be zero
- Status: proven · From: duplicate-tab-closer, Phase 1, 2026-12-05 → brain

### Mixed-direction titles in a list: set the text side per page direction, not with match-parent
- Find: Arabic title right aligned in English list, dir=auto, text-align match-parent, RTL text in LTR popup, bidi alignment
- When: Chrome 158, a list item title with dir="auto" inside a page whose own dir is ltr or rtl
- Problem: text-align: match-parent still put an Arabic title on the right in the English popup (Chrome resolved it against the child's own direction)
- Do: keep dir="auto" for reading order, and align with :root[dir="ltr"] .title { text-align: left } and :root[dir="rtl"] .title { text-align: right }
- Status: proven · From: duplicate-tab-closer, Phase 1, 2026-12-05 → brain

### One MV3 manifest with both background.service_worker and background.scripts: set Firefox strict_min_version to 115.11
- Find: background page fails to load, service_worker and scripts both present, Firefox 115 ESR, bug 1860304, strict_min_version, cross-browser manifest, extension does nothing in Firefox
- When: one manifest for Chrome (service_worker) and Firefox (scripts), supporting Firefox ESR 115
- Problem: Firefox 115.0 to 115.10 (and 116 to 120) refuse to load the background when both keys are there, so the add-on installs but nothing runs; fixed in Firefox 121 and uplifted to ESR 115.11
- Do: set browser_specific_settings.gecko.strict_min_version to "115.11" (not "115.0"); found by the fresh-head review, confirmed in Bugzilla's REST API (bug 1860304 comments)
- Status: proven · From: duplicate-tab-closer, Phase 1, 2026-12-05 → brain

### Playwright: a click inside a zoomed iframe keeps "retrying click action": click from inside the page
- Find: retrying click action, element is outside of the viewport, iframe, CSS zoom, frame.click hangs, store screenshot harness, playwright-core
- When: Playwright 1.5x (playwright-core with channel chrome), a frame element shown in an iframe whose parent has CSS zoom
- Problem: frame.click computed the wrong spot under the zoom and retried until the run stalled
- Do: frame.$eval(selector, (el) => el.click()) and then wait for the result (waitForSelector), when a real mouse hit is not what the shot tests
- Status: proven · From: duplicate-tab-closer, Phase 1, 2026-12-05 → brain

### Tab dedupe: treat the part after # as a page on site roots, local files, cloud consoles and app-state hashes
- Find: duplicate tabs, same page, hash route, anchor ignored, wrong match, AWS console #Instances, Azure portal #home, SAP Fiori #Shell-home, mermaid #pako, file:// anchor
- When: deciding whether two tab addresses are the same page (a dedupe or tab-manager extension)
- Problem: dropping "plain-looking" hashes merged different app views: example.com/#inbox vs #sent, Azure #home vs #allservices, Fiori #Shell-home vs #SalesOrder-display, two local HTML apps
- Do: keep the hash when it starts with / ! @, holds = ? & / : , ( ) ~ + ; { } [ ] $ or an encoded ASCII sign, has a 25+ character run without - _ . (a data blob); always on the site root or /index.html, in file:// pages and on known hash-routed hosts. Arabic and slug anchors stay plain. When unsure, different
- Status: new · From: duplicate-tab-closer, Phase 1, 2026-12-05 → brain

### Auto-closing tabs: act only when sure, never on a tab the user can see
- Find: auto-close duplicate tab, closed the wrong tab, session restore closed tabs, burst of new tabs, visible tab closed, container tab, discarded tab, tab still loading
- When: an extension that closes tabs on its own (duplicate auto-close)
- Do: never close any active tab (any window), a pinned or audible tab, a container tab or a tab in a popup or app window; the new page must be loaded (status complete, no pendingUrl) and the old copies settled; only the active tab or a tab opened in the last 30 s may trigger; stay quiet 20 s after browser start and 5 s after 4+ new tabs within 1 s; skip offline and discarded tabs; run closing, Undo and auto-close on one queue; a tab reopened by Undo has its first page only remembered
- Status: new · From: duplicate-tab-closer, Phase 1, 2026-12-05 → brain

### Inline Python in a Bash heredoc mangles backslashes in JS regexes: use the Edit tool for exact code edits
- Find: SyntaxWarning invalid escape sequence, AssertionError not found, heredoc python replace, backslash lost, regex in replace string
- When: Windows, Bash tool, a python heredoc doing exact-text replacements in a JS file full of regexes
- Problem: the backslashes in the search strings did not survive, the exact-match assert failed and nothing was written
- Do: for exact multi-line code edits use the Edit tool; for bulk edits write a node or python script file with the Write tool and run it
- Status: proven · From: duplicate-tab-closer, Phase 1, 2026-12-05 → brain

### Generic tracking names are content on some sites: drop share_id, trk, ref, source and friends only inside a site rule
- Find: tracking parameters, share_id, share_token, trk, ref, source, wrong match, global tracking list
- When: stripping tracking parameters to compare tab addresses
- Do: keep the global list to names that are never content; drop generic words only in the rule of a site where they are known tracking (LinkedIn trk, Reddit share_id); on search pages keep everything that changes the results (Google hl, gl, safe, num, as_*)
- Status: new · From: duplicate-tab-closer, Phase 1, 2026-12-05 → brain

### Before adding a Chrome permission, prove the install warning with chrome.management.getPermissionWarningsByManifest
- Find: new permission prompt on update, extension disabled after update, permission warning, favicon permission, Read your browsing history, Read the icons of the websites you visit, getPermissionWarningsByManifest
- When: a shipped Chrome extension gains a permission (here "favicon" next to "tabs"), Chromium 1255 through playwright-core
- Problem: a permission that adds a new warning disables the extension on update until the user accepts; docs pages are vague about which permissions fold into another's warning
- Do: from any page of the loaded extension call chrome.management.getPermissionWarningsByManifest(JSON.stringify({ name, version, manifest_version: 3, permissions })) for the old and the new list (no "management" permission needed) and compare the strings. Here tabs+storage and tabs+storage+favicon both gave only "Read your browsing history"; favicon alone gives "Read the icons of the websites you visit"
- Status: proven · From: duplicate-tab-closer, Phase 2, 2026-12-05 → brain

### Chrome _favicon icons: spot the grey "no icon" globe by comparing bytes with the answer for a never-visited .invalid address
- Find: _favicon, favicon permission, pageUrl size 32, default globe icon, letter fallback, site icon in popup, chrome-extension _favicon fetch, MV3 favicon API
- When: an MV3 extension page (popup, options) showing site icons from Chrome's local icon store
- Problem: _favicon answers 200 with Chrome's grey globe for any page it holds no icon for, so an img onerror fallback never fires
- Do: fetch() the _favicon address for the page and for https://<something>.invalid/ (same size); identical bytes = no icon, show your own fallback; otherwise show the bytes through URL.createObjectURL. fetch works from extension pages, the answer has no Content-Type (blob type empty, img still decodes), the globe was 646 bytes at size 32 and every unknown page gave the same bytes; nothing leaves the device (the only request besides chrome-extension:// is the blob:)
- How it was checked: playwright-core with channel "chromium" (the cached bundled Chromium, headless) and --load-extension of the staged package; a local server served one page with a link rel=icon PNG and one without; after 3 s the popup opened as a tab showed the PNG for the first and the letter for the second. Branded Chrome refuses --load-extension, the bundled Chromium does not
- Status: proven · From: duplicate-tab-closer, Phase 2, 2026-12-05 → brain
