Lead session: before any work, load the universal-builder skill (plus unity-dev in Unity projects, unreal-dev in Unreal projects, blender-dev for Blender work), then read PROGRESS.md.
Helpers (subagents): skip the line above. Follow your brief and the rules below.

## Rules for all work here
- Browser extension, Manifest V3, one code base for Chrome/Chromium and Firefox 121+ · plain JavaScript with // @ts-check and JSDoc · Node 26 + npm for dev tools only
- No build step: the root folder loads unpacked as it is. Shipped files: manifest.json, *.js, *.html, *.css, icons/, _locales/, LICENSE
- Scripts are plain scripts (no import/export): matcher.js and i18n.js share globals on purpose; every other file keeps its code inside one block or IIFE so names never clash
- Checks: npm run check (tsc --noEmit + the URL cases in test/), npm run lint (web-ext lint), npm run pack (store zips into dist/)
- Never add a permission, host permission, network request, remote code or analytics (the one exception: "favicon", Chrome package only, from Phase 2 of the plan); never change the Firefox id or the extension name
- When unsure whether two addresses are the same page, treat them as different
- Every text a user sees goes through t() and exists in _locales/en and _locales/ar; nothing hard-coded
- Change files with small edits, never rewrite a whole existing file; keep LF line endings
- The repo is public: never commit secrets, node_modules, dist, zips or the two old v1.0 copy folders
- PLAN.md, PROGRESS.md, LESSONS.md and STORE.md are local only in this public repo: ignored by git and not synced through GitHub
- Git: commit messages and pull requests never include Co-Authored-By, Claude-Session or "Generated with Claude Code" lines (the owner's rule).
