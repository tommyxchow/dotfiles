import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { documentedColors, themeGaps } from "./check-themes.mjs";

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
    "background", "surface", "canvas", "chrome", "popover", "raised", "hover", "selected", "border", "input", "foreground",
    "muted", "dim", "accent", "accent_foreground", "solid", "solid_foreground", "selection", "working", "blocked", "done", "idle", "unknown",
  ]);
});

test("a typings file without the comment gives no list rather than an empty one", () => {
  assert.equal(documentedColors("export function theme(): Record<string, string>;"), null);
});

test("all four themes set each panel color 0.1.20 lists, plus ring and every role our mods ask for", () => {
  const documented = documentedColors(DTS_0_1_20);
  for (const name of ["tidy-dark", "tidy-light", "flexoki-dark", "flexoki-light"]) {
    const theme = JSON.parse(readFileSync(new URL(`./themes/${name}.json`, import.meta.url), "utf8"));
    assert.deepEqual(themeGaps(documented, ["ring"], theme), { missing: [], unknown: [], unset: [] }, name);
  }
});

test("a color Herdr adds shows as missing, and a renamed one as unknown", () => {
  const documented = [...documentedColors(DTS_0_1_20), "scrollbar"];
  const theme = JSON.parse(readFileSync(new URL("./themes/flexoki-dark.json", import.meta.url), "utf8"));
  const { chrome, ...rest } = theme.colors;
  const renamed = { ...theme, colors: { ...rest, sidebar: chrome } };
  assert.deepEqual(themeGaps(documented, ["ring"], renamed), { missing: ["chrome", "scrollbar"], unknown: ["sidebar"], unset: [] });
});

test("a role our mods ask for that a theme leaves out, or misspells, shows", () => {
  const { needs, ...colors } = JSON.parse(readFileSync(new URL("./themes/flexoki-dark.json", import.meta.url), "utf8")).colors;
  const { unknown, unset } = themeGaps(documentedColors(DTS_0_1_20), ["ring"], { colors: { ...colors, need: needs } });
  assert.deepEqual([unknown, unset], [["need"], ["needs"]]);
});

test("a theme file with a typo warns and exits cleanly, so the installer carries on", () => {
  const home = mkdtempSync(join(tmpdir(), "check-themes-"));
  writeFileSync(join(home, "herdr.d.ts"), DTS_0_1_20);
  writeFileSync(join(home, "flexoki-dark.json"), '{"colors": {');
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("./check-themes.mjs", import.meta.url)), home, "0.1.20", join(home, "flexoki-dark.json")], { encoding: "utf8" });
  rmSync(home, { recursive: true });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), "WARN  herdr-app theme flexoki-dark.json is not valid JSON");
});
