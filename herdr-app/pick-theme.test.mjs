// A theme of ours on a private window, by its name. Run: node --test herdr-app/pick-theme.test.mjs
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { pageCss, pickTheme, slugOf, themeNamed } from "./pick-theme.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

const here = dirname(fileURLToPath(import.meta.url));

test("new diagrams and reports use the current families, with safe fallbacks for unavailable or invalid names", () => {
  const home = tempFolder("page-fonts-"),
    set = (ui_font, font) => writeFileSync(join(home, "settings.json"), JSON.stringify({ ui_font, font }));
  set("Segoe UI", "Mono Two");
  assert.match(pageCss(home), /--font:"Segoe UI","Allo TT",system-ui,sans-serif;--mono:"Mono Two","JetBrains Mono"/);
  set("Geist", "JetBrains Mono");
  assert.match(pageCss(home), /--font:"Geist","Allo TT"/);
  set("</style><script>alert(1)</script>", 42);
  assert.doesNotMatch(pageCss(home), /script|--mono:"42"/);
  writeFileSync(join(home, "settings.json"), "{");
  assert.match(pageCss(home), /--font:"Allo TT",system-ui,sans-serif;--mono:"JetBrains Mono"/);
});

test("a theme goes by its name in any capitals, with spaces or dashes, and one that isn't ours has none", () => {
  assert.deepEqual(["OLED", "oled", "monokai-black", "black & ruby", "tidy-light", "dracula"].map(themeNamed), [
    "OLED",
    "OLED",
    "Monokai Black",
    "Black & Ruby",
    "tidy-light",
    undefined,
  ]);
  assert.equal(slugOf("Black & Ruby"), "black-and-ruby");
});

test("it's picked in the window whose home it's told, which turns as light as the theme is and keeps its other settings", () => {
  const home = tempFolder("pick-theme-"),
    program = join(home, "herdr-app.mjs"),
    ran = join(home, "ran.json");
  mkdirSync(join(home, "themes"));
  cpSync(join(here, "themes", "tidy-light.json"), join(home, "themes", "tidy-light.json"));
  writeFileSync(join(home, "settings.json"), JSON.stringify({ appearance: "dark", zoom: 1.2 }));
  // Herdr's own command, as a program that writes down what it was asked.
  writeFileSync(
    program,
    `import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(ran)}, JSON.stringify([process.env.HERDR_APP_HOME, ...process.argv.slice(2)]));`,
  );
  assert.equal(pickTheme(home, "Tidy-Light", [process.execPath, program]), "light");
  assert.deepEqual(JSON.parse(readFileSync(ran, "utf8")), [home, "do", "app.theme", "--name", "tidy-light"]);
  assert.deepEqual(JSON.parse(readFileSync(join(home, "settings.json"), "utf8")), { appearance: "light", zoom: 1.2 });
});

test("with no home it stops, since Herdr's command would then change the real window", () => {
  for (const home of ["", undefined])
    assert.throws(() => pickTheme(home, "tidy-dark", ["no-such-program"]), /private window/);
});
