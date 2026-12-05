// Scenarios for dev/shoot.mjs: the popup with sample duplicate groups.

const icon = (svg) => "data:image/svg+xml;utf8," + encodeURIComponent(svg);
const MAIL_ICON = icon(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="1" y="3" width="14" height="10" rx="1.5" fill="#d93025"/><path d="M2 4.5l6 4.5 6-4.5" fill="none" stroke="#fff" stroke-width="1.3"/></svg>',
);
const CODE_ICON = icon(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#24292f"/><path d="M6 5L3.5 8 6 11M10 5l2.5 3L10 11" fill="none" stroke="#fff" stroke-width="1.3"/></svg>',
);

let nextTab = 100;
/** One duplicate group: copies tabs, the first is the most recently used. */
function group(n, title, host, copies, favIconUrl = "", pinned = false) {
  return {
    key: "https://" + (host || "unknown") + "/" + n,
    title,
    favIconUrl,
    host,
    pageUrl: host ? "https://" + host + "/page-" + n : "",
    tabs: Array.from({ length: copies }, (_, i) => ({
      id: nextTab++,
      title,
      windowId: 1,
      pinned: pinned && i === copies - 1,
    })),
  };
}

const ALL = [
  group(1, "Lofi Hip Hop Radio - Beats to Relax/Study To - YouTube", "www.youtube.com", 3),
  group(2, "Inbox (12) - sam@example.com - Gmail", "mail.google.com", 2, MAIL_ICON),
  group(3, "microsoft/vscode: Visual Studio Code", "github.com", 2, CODE_ICON),
  group(4, "الذكاء الاصطناعي - ويكيبيديا", "ar.wikipedia.org", 2),
  group(5, "Q3 planning – Google Docs", "docs.google.com", 4, "", true),
  group(6, "Amazon.com : Anker USB C Charger 40W, 521 Charger (Nano Pro), Compact and Portable", "www.amazon.com", 2),
  group(7, "r/programming on Reddit: Why I stopped using ORMs and wrote plain SQL instead", "www.reddit.com", 2),
  group(
    8,
    "A very long page title that keeps going and going so that it can never fit on a single line of this small popup window, even at the smallest font size",
    "example.org",
    2,
  ),
  group(9, "javascript - How to remove duplicates from an array? - Stack Overflow", "stackoverflow.com", 2),
  group(10, "Array.prototype.includes() - JavaScript | MDN", "developer.mozilla.org", 2),
  group(11, "الجزيرة نت - أخبار عاجلة وتغطية شاملة", "www.aljazeera.net", 3),
  group(12, "Roadmap – Notion", "www.notion.so", 2),
  group(13, "Landing page v3 – Figma", "www.figma.com", 2),
  group(14, "Spotify – Discover Weekly", "open.spotify.com", 2),
  group(15, "BBC News - Home", "www.bbc.com", 2),
  group(16, "Dashboard", "localhost:3000", 2),
  group(17, "Router admin", "192.168.1.1", 2),
  group(18, "", "", 2),
  group(19, "Board: Sprint 42 | Trello", "trello.com", 2),
  group(20, "Artificial intelligence - Wikipedia", "en.wikipedia.org", 2),
];

const count = (groups) => groups.reduce((n, g) => n + g.tabs.length - 1, 0);
const status = (groups, extra = {}) => ({ count: count(groups), autoClose: false, undoCount: 0, groups, ...extra });

const pick = (n) => ALL.slice(0, n);
const schemes = ["light", "dark"];
const common = { page: "popup.html", width: 340, height: 800 };

/** @type {Array<{ name: string, page: string, colorScheme: string, width: number, height: number, fake: object }>} */
const scenarios = [];
for (const [lang, storage] of [["en", {}], ["ar", { language: "ar" }]]) {
  for (const colorScheme of schemes) {
    for (const n of [0, 3, 20]) {
      scenarios.push({
        ...common,
        name: `popup-${lang}-${n}-${colorScheme}`,
        colorScheme,
        fake: { storage, status: status(pick(n)) },
      });
    }
    scenarios.push({
      ...common,
      name: `popup-${lang}-undo-${colorScheme}`,
      colorScheme,
      fake: { storage, status: status(pick(3), { undoCount: 2 }) },
    });
  }
}
for (const colorScheme of schemes) {
  scenarios.push({
    ...common,
    name: `popup-en-autoclose-${colorScheme}`,
    colorScheme,
    fake: { status: status(pick(3), { autoClose: true }) },
  });
}
// Firefox: no icon store, so only data: icons and letter circles
for (const n of [3, 20]) {
  scenarios.push({
    ...common,
    name: `popup-en-${n}-firefox-light`,
    colorScheme: "light",
    fake: { storage: {}, status: status(pick(n)), firefox: true },
  });
}
scenarios.push({
  ...common,
  name: "popup-en-error-light",
  colorScheme: "light",
  fake: { status: status(pick(3)), fail: "throw" },
});

export default scenarios;

export { pick, status };
