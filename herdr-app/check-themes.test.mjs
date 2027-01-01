import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { documentedColors, panelPairs, themeGaps } from "./check-themes.mjs";
import { OUR_THEMES } from "./shared/bearded.js";
import { dress, seenOver } from "./shared/look.js";
import { tempFolder } from "./test/temp-folder.mjs";

// theme()'s comment as Herdr 0.1.20 writes it into herdr.d.ts.
const DTS_0_1_20 = `
/** Every theme color by name: background (the terminals'), surface, canvas (behind cards),
 *  chrome (sidebars and bars), popover, raised, hover, selected, border, input, foreground,
 *  muted, dim, accent, accent_foreground, solid and solid_foreground (a primary button: ink on
 *  paper, paper on ink), selection, working, blocked, done, idle, unknown, ansi0..ansi15.
 *  Light and dark themes name the same colors, so a mod that uses them follows both. */
export function theme(): Record<string, string>;
`;

test("reads every color name from Herdr 0.1.20's theme() comment", () => {
  assert.deepEqual(documentedColors(DTS_0_1_20), [
    "background",
    "surface",
    "canvas",
    "chrome",
    "popover",
    "raised",
    "hover",
    "selected",
    "border",
    "input",
    "foreground",
    "muted",
    "dim",
    "accent",
    "accent_foreground",
    "solid",
    "solid_foreground",
    "selection",
    "working",
    "blocked",
    "done",
    "idle",
    "unknown",
  ]);
});

test("both themes set each panel color 0.1.20 lists, plus ring and every role our mods ask for", () => {
  const documented = documentedColors(DTS_0_1_20);
  for (const name of ["tidy-dark", "tidy-light"]) {
    const theme = JSON.parse(readFileSync(new URL(`./themes/${name}.json`, import.meta.url), "utf8"));
    assert.deepEqual(themeGaps(documented, ["ring"], theme), { missing: [], unknown: [], unset: [] }, name);
  }
});

test("a color Herdr adds shows as missing, and a renamed one as unknown", () => {
  const documented = [...documentedColors(DTS_0_1_20), "scrollbar"];
  const theme = JSON.parse(readFileSync(new URL("./themes/tidy-dark.json", import.meta.url), "utf8"));
  const { chrome, ...rest } = theme.colors;
  const renamed = { ...theme, colors: { ...rest, sidebar: chrome } };
  assert.deepEqual(themeGaps(documented, ["ring"], renamed), {
    missing: ["chrome", "scrollbar"],
    unknown: ["sidebar"],
    unset: [],
  });
});

const checker = fileURLToPath(new URL("./check-themes.mjs", import.meta.url));
function check(home, ...files) {
  const run = spawnSync(process.execPath, [checker, home, "0.1.20", ...files], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout;
}

test("a theme file with a typo warns and exits cleanly, so the installer carries on", (t) => {
  const home = tempFolder("check-themes-");
  t.after(() => rmSync(home, { recursive: true }));
  writeFileSync(join(home, "herdr.d.ts"), DTS_0_1_20);
  writeFileSync(join(home, "tidy-dark.json"), '{"colors": {');
  assert.deepEqual(
    check(home, join(home, "tidy-dark.json"))
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim()),
    [
      "WARN  herdr-app theme tidy-dark.json is not valid JSON",
      ...OUR_THEMES.filter((name) => name !== "tidy-dark").map(
        (name) => `WARN  herdr-app theme ${name}.json is missing`,
      ),
    ],
  );
});

test("the installer checks installed colors without requiring optional themes or printing contrast results", (t) => {
  const home = tempFolder("check-themes-");
  t.after(() => rmSync(home, { recursive: true }));
  writeFileSync(join(home, "herdr.d.ts"), DTS_0_1_20);
  mkdirSync(join(home, "themes"));
  writeFileSync(join(home, "themes", "win98.json"), JSON.stringify({ colors: { ring: "#000000" } }));
  const tidy = ["tidy-dark", "tidy-light"].map((name) =>
    fileURLToPath(new URL(`./themes/${name}.json`, import.meta.url)),
  );
  const run = () => check(home, "--summary", ...tidy);
  assert.match(run().trim(), /^OK +herdr-app themes set [^\n]+$/);
  const theme = JSON.parse(readFileSync(tidy[0], "utf8"));
  delete theme.colors.link;
  writeFileSync(join(home, "themes", "OLED.json"), JSON.stringify(theme));
  assert.match(run(), /WARN.*OLED.json has no colors.link/);
  assert.match(check(home, "--summary", ...tidy, join(home, "absent.json")), /WARN.*absent.json is missing/);
});

test("the full table includes generated themes and lists the worst contrast first", (t) => {
  const home = tempFolder("check-themes-");
  t.after(() => rmSync(home, { recursive: true }));
  writeFileSync(join(home, "herdr.d.ts"), DTS_0_1_20);
  mkdirSync(join(home, "themes"));
  writeFileSync(join(home, "themes", "win98.json"), JSON.stringify({ colors: { ring: "#000000" } }));
  const theme = JSON.parse(readFileSync(new URL("./themes/tidy-dark.json", import.meta.url), "utf8"));
  for (const name of OUR_THEMES) {
    const colors = { ...theme.colors, link: theme.background };
    writeFileSync(join(home, "themes", `${name}.json`), JSON.stringify({ ...theme, colors }));
  }
  const table = check(home, ...["tidy-dark", "tidy-light"].map((name) => join(home, "themes", `${name}.json`)));
  assert.doesNotMatch(table, /WARN|win98/);
  const standalone = spawnSync(process.execPath, [checker], {
    encoding: "utf8",
    env: { ...process.env, HERDR_APP_HOME: home },
  });
  assert.equal(standalone.status, 0, standalone.stderr);
  assert.equal(standalone.stdout.replace("Herdr lists", "Herdr 0.1.20 lists"), table);
  const rows = table.split("\n").filter((line) => /\d\.\d+:1/.test(line));
  for (const name of OUR_THEMES)
    assert.ok(
      rows.some((line) => line.includes(name) && line.includes("link") && line.includes("1.00:1")),
      name,
    );
  const ratios = rows.map((line) => Number(line.match(/(\d+\.\d+):1/)[1]));
  assert.deepEqual(
    ratios,
    ratios.toSorted((a, b) => a - b),
  );
  writeFileSync(join(home, "themes", "tidy-dark.json"), JSON.stringify({ ...theme, ansi: null }));
  theme.colors.link = ["#ffffff"];
  writeFileSync(join(home, "themes", "tidy-light.json"), JSON.stringify(theme));
  const summary = check(home, "--summary");
  assert.match(summary, /WARN.*tidy-dark.json.*ansi/);
  assert.match(summary, /WARN.*tidy-light.json.*colors.link/);
  assert.doesNotMatch(summary, /NOTE|1\.00:1/);
});

test("the same ink can pass for a mark and fail for text, or fail only over a diff tint", () => {
  const theme = JSON.parse(readFileSync(new URL("./themes/tidy-dark.json", import.meta.url), "utf8"));
  theme.background = "#000000";
  Object.assign(theme.colors, {
    working: "#666666",
    working_words: "#666666",
    added: "#ffffff",
    code_keyword: "#808080",
  });
  const pairs = panelPairs(theme);
  const reads = (place, role) => {
    const pair = pairs.find((one) => one.place === place && one.role === role);
    assert.ok(pair, `${place}: ${role}`);
    return pair.ratio >= pair.least;
  };
  assert.ok(reads("page", "working"));
  assert.ok(!reads("page", "working_words"));
  assert.ok(reads("code", "keyword"));
  assert.ok(!reads("+ line", "keyword"));
  assert.ok(reads("- line", "comment"));
  assert.ok(reads("selected row", "dim"));
  assert.ok(reads("quiet row under pointer", "muted"));
  assert.ok(reads("Inbox choice", "foreground"));
  assert.ok(reads("primary button", "solid_foreground"));
  const t = dress({ background: theme.background, ...theme.colors });
  const selected = seenOver(t.chrome, t.selected);
  const over = pairs.find(({ place, role }) => place === "sidebar selected row under pointer" && role === "working");
  assert.equal(over.ground, seenOver(selected, `${t.foreground}0a`));
  assert.ok(pairs.some(({ place, role }) => place === "Analytics" && role === "usage 5"));
});

test("a filled button can lose its label when pressed even if its base color passes", () => {
  const theme = JSON.parse(readFileSync(new URL("./themes/tidy-dark.json", import.meta.url), "utf8"));
  theme.background = "#000000";
  theme.colors.ends = "#808080";
  const pairs = panelPairs(theme);
  assert.ok(pairs.some(({ place, ratio }) => place === "end button" && ratio > 4.5));
  assert.ok(pairs.some(({ place, ratio }) => place === "end button pressed" && ratio < 4.5));
});
