# Lessons

What this project taught. The boss moves the ones that help other projects into the Code Brain.

### Computer use on GitHub Desktop: request "GitHub Desktop" and "githubdesktop.exe" together
- Find: GitHub Desktop window hidden in screenshot, githubdesktop.exe not in allowlist, app-3.7.1, computer use masked window, Add repository click
- When: Windows, computer use, GitHub Desktop 3.7
- Problem: the grant for "GitHub Desktop" covers the launcher in AppData\Local\GitHubDesktop, but the window belongs to app-3.7.1\githubdesktop.exe, so screenshots hid it
- Do: ask for both names in the first request_access call; the window may sit on the second monitor (switch_display)
- Status: proven · From: duplicate-tab-closer, Phase 1, 2026-12-05

### TypeScript checkJs for a WebExtension: @types/chrome 0.3.x already declares the browser global
- Find: declare var browser, duplicate identifier, typeof browser undefined, @types/chrome 0.3.9, TypeScript 7, checkJs, Firefox types
- When: TypeScript 7.0 + @types/chrome 0.3.9, plain JS with // @ts-check, one code base for Chrome and Firefox
- Do: do not declare browser yourself; add only Firefox-only members (tabs.Tab cookieStoreId and hidden, tabs.CreateProperties cookieStoreId, commands.update / reset / openShortcutSettings) by merging into namespace chrome in a .d.ts; set "types": ["chrome"] explicitly
- Status: proven · From: duplicate-tab-closer, Phase 1, 2026-12-05

### One MV3 manifest for Chrome and Firefox: three web-ext lint warnings are expected and harmless
- Find: BACKGROUND_SERVICE_WORKER_IGNORED, KEY_FIREFOX_UNSUPPORTED_BY_MIN_VERSION, data_collection_permissions, strict_min_version 115, web-ext lint warnings
- When: manifest with background service_worker plus scripts, strict_min_version 115 and data_collection_permissions
- Do: accept these three warnings (Firefox ignores service_worker; older Firefox ignores data_collection_permissions); errors must still be zero
- Status: proven · From: duplicate-tab-closer, Phase 1, 2026-12-05
