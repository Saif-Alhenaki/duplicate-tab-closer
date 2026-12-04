# Privacy Policy — Duplicate Tab Closer

**Last updated: December 2026**

Duplicate Tab Closer is built to respect your privacy. This policy covers version 2.0.0.

## What the extension reads

To detect duplicate tabs, the extension reads the URLs, titles, pinned state and sound state of your open tabs locally inside your browser. This happens only while the extension is running and only on your own device. Site icons are shown only when the browser already holds them; the extension never downloads one.

## What the extension stores

- **Settings** (auto-close, count on the icon, language) are kept in your browser's sync storage. If you have browser sync turned on, the browser's own sync carries them to your other devices. The extension itself sends nothing.
- **Last-used times, each open tab's page address as the matcher sees it (so auto-close can tell when a tab becomes a duplicate) and the undo list** (the addresses and titles of the tabs from your last close) are kept in your browser's session storage and are cleared when you close your browser.

## What is shared, sold, or transmitted

**Nothing.** The extension:

- Does **not** send any data to any server.
- Does **not** make any network requests. The only files it loads are its own, like its language files.
- Does **not** include analytics, tracking, ads, or third-party SDKs.
- Does **not** sell, share, or transfer any data to third parties.
- Does **not** use your data for purposes unrelated to its single function (closing duplicate tabs).

## Permissions used

- `tabs` — to read tab URLs, titles and pinned state so duplicates can be detected, and to close and reopen tabs when you ask (or when auto-close is on).
- `storage` — to keep your settings, the last-used time of each tab (so the most recently used duplicate is kept) and the undo list.

## Contact

If you have questions about this policy, open an issue at https://github.com/Saif-Alhenaki/duplicate-tab-closer or contact the developer through the store listing.
