// Scenarios for dev/shoot.mjs: the settings page (English and Arabic, light and dark, Chrome and Firefox mode).

const common = { page: "options.html", width: 900, height: 760 };

/** Taps the "?" button of a setting row, so its note stays open. */
const openHelp = (id) => async (page) => {
  await page.click(`button.help[aria-describedby="help-${id}"]`);
  await page.waitForSelector(`#help-${id}:not([hidden])`);
};

/** Firefox mode: click the shortcut box and press keys, one by one. */
const recordKeys = (...keys) => async (page) => {
  await page.click("#shortcutBox");
  for (const key of keys) await page.keyboard.press(key);
};

const scenarios = [];
for (const [lang, storage] of [["en", {}], ["ar", { language: "ar" }]]) {
  for (const colorScheme of ["light", "dark"]) {
    scenarios.push({ ...common, name: `options-${lang}-${colorScheme}`, colorScheme, fake: { storage } });
  }
}
scenarios.push({
  ...common,
  name: "options-en-firefox-light",
  colorScheme: "light",
  fake: { firefox: true },
});
scenarios.push({
  ...common,
  name: "options-en-help-light",
  colorScheme: "light",
  fake: {},
  action: openHelp("shortcut"),
});
scenarios.push({
  ...common,
  name: "options-ar-help-light",
  colorScheme: "light",
  fake: { storage: { language: "ar" } },
  action: openHelp("autoClose"),
});

// Extra checks of the corners.
scenarios.push({
  ...common,
  name: "options-en-help-dark",
  colorScheme: "dark",
  fake: {},
  action: openHelp("autoClose"),
});
scenarios.push({
  ...common,
  name: "options-ar-help-narrow-light",
  colorScheme: "light",
  width: 340,
  fake: { storage: { language: "ar" } },
  action: openHelp("language"),
});
scenarios.push({
  ...common,
  name: "options-en-help-narrow-dark",
  colorScheme: "dark",
  width: 340,
  fake: {},
  action: openHelp("showBadge"),
});
scenarios.push({
  ...common,
  name: "options-ar-firefox-invalid-light",
  colorScheme: "light",
  fake: { firefox: true, storage: { language: "ar" } },
  action: recordKeys("Shift+A"),
});
scenarios.push({
  ...common,
  name: "options-en-firefox-recording-dark",
  colorScheme: "dark",
  fake: { firefox: true, shortcut: null },
  action: recordKeys(),
});

export default scenarios;
