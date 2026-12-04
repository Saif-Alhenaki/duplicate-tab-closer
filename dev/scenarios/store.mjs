// Scenarios for dev/shoot.mjs: the README picture and the store screenshots (frame pages in dev/store/).
// Run: node dev/shoot.mjs store   — results land in dev/screens/ and are copied to assets/.
import { pick, status } from "./popup.mjs";

const groups3 = () => pick(3);
const popupConfig = (storage, extra = {}, dark = false) => ({ storage, dark, status: status(groups3(), extra) });

const named = {
  "en-light": popupConfig({}),
  "en-dark": popupConfig({}, {}, true),
  "ar-light": popupConfig({ language: "ar" }),
  "en-undo": popupConfig({}, { undoCount: 2 }),
  "ar-undo": popupConfig({ language: "ar" }, { undoCount: 2 }),
  en: { storage: {} },
  ar: { storage: { language: "ar" } },
};

/**
 * Taps the "?" of a setting row inside the options iframe so its note stays open.
 * Clicked in the page itself: the frame is zoomed, so a mouse click at
 * computed coordinates would miss.
 */
const openHelp = (id) => async (page) => {
  const frame = page.frames().find((f) => f.url().includes("/options.html"));
  await frame.$eval(`button.help[aria-describedby="help-${id}"]`, (b) => b.click());
  await frame.waitForSelector(`#help-${id}:not([hidden])`);
};

const store = { width: 1280, height: 800, scale: 1, colorScheme: "light", fake: { named } };

export default [
  { name: "store-readme", page: "dev/store/readme.html", width: 1240, height: 620, scale: 2, colorScheme: "light", fake: { named }, copyTo: "assets/popup.png" },
  { ...store, name: "store-popup-en", page: "dev/store/popup-en.html", copyTo: "assets/store/popup-en.png" },
  { ...store, name: "store-popup-ar", page: "dev/store/popup-ar.html", copyTo: "assets/store/popup-ar.png" },
  { ...store, name: "store-settings-en", page: "dev/store/settings-en.html", action: openHelp("language"), copyTo: "assets/store/settings-en.png" },
  { ...store, name: "store-settings-ar", page: "dev/store/settings-ar.html", action: openHelp("language"), copyTo: "assets/store/settings-ar.png" },
];
