// The phone page's own fonts and colors. Run: node --test bin/phone-fonts.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { faceFor } from "./phone-fonts.mjs";
import { htmlFor, picksIn } from "./phone-picks.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

// The repo's fonts stand in for the ones installed on a computer, so this one's are never read.
const FONTS = fileURLToPath(new URL("../fonts", import.meta.url)),
  DIRS = [path.join(FONTS, "figtree"), path.join(FONTS, "nordwand-mono")],
  THEMES = fileURLToPath(new URL("../herdr-app/themes", import.meta.url));

function app(settings = {}, theme) {
  const home = tempFolder("phone-fonts-");
  fs.writeFileSync(path.join(home, "settings.json"), JSON.stringify(settings));
  if (theme) {
    fs.mkdirSync(path.join(home, "themes"));
    fs.mkdirSync(path.join(home, "layouts", ".state"), { recursive: true });
    fs.writeFileSync(path.join(home, "shared.json"), JSON.stringify({ layout: "mine" }));
    const dark = JSON.parse(fs.readFileSync(path.join(THEMES, "tidy-dark.json"), "utf8"));
    fs.writeFileSync(path.join(home, "themes", "Ink.json"), JSON.stringify({ ...dark, background: "#010203" }));
    fs.writeFileSync(path.join(home, "layouts", ".state", "mine.json"), JSON.stringify({ theme }));
  }
  return home;
}
const page = (home, text = "Plain words.") => {
  const picks = picksIn(`## 1. Which?\n\n${text}\n\n- **a. One.** Recommended: it is.\n- **b. Two.**`, () => null);
  const html = htmlFor({ ...picks, round: "r" }, { home, dirs: DIRS });
  return {
    html,
    warnings: picks.warnings,
    faces: [...html.matchAll(/@font-face\{font-family:"([^"]+)";font-weight:([\d ]+)/g)].map((m) => `${m[1]} ${m[2]}`),
  };
};

test("a face is found by the family the font says it is, in the nearest weight, and never an italic", () => {
  assert.match(faceFor("figtree", 400, DIRS).file, /Figtree-Regular/);
  assert.match(faceFor("Figtree", 600, DIRS).file, /Figtree-SemiBold/);
  assert.match(faceFor("Figtree", 900, DIRS).file, /Figtree-Bold/);
  assert.equal(faceFor("Not Installed", 400, DIRS), undefined);
});

// A made-up font with only what's read of one: its family, its style's name and its weight.
function madeUp(file, family, style, weight) {
  const words = [family, style].map((text) => Buffer.from(text, "utf16le").swap16()),
    name = Buffer.alloc(6 + 2 * 12),
    os2 = Buffer.alloc(78),
    head = Buffer.alloc(12 + 2 * 16);
  name.writeUInt16BE(2, 2);
  name.writeUInt16BE(name.length, 4);
  words.reduce((from, bytes, i) => {
    [3, 1, 0x409, [16, 17][i], bytes.length, from].forEach((n, at) => name.writeUInt16BE(n, 6 + i * 12 + at * 2));
    return from + bytes.length;
  }, 0);
  os2.writeUInt16BE(weight, 4);
  const tables = [
    ["OS/2", os2],
    ["name", Buffer.concat([name, ...words])],
  ];
  head.writeUInt32BE(0x00010000);
  head.writeUInt16BE(tables.length, 4);
  tables.reduce((from, [tag, body], i) => {
    head.write(tag, 12 + i * 16, "latin1");
    head.writeUInt32BE(from, 20 + i * 16);
    head.writeUInt32BE(body.length, 24 + i * 16);
    return from + body.length;
  }, head.length);
  fs.writeFileSync(file, Buffer.concat([head, ...tables.map(([, body]) => body)]));
}

test("another cut under the same family, like a headline one, never stands in for the plain one", () => {
  const dir = tempFolder("phone-cuts-");
  madeUp(path.join(dir, "a.ttf"), "Two Cuts", "Regular", 400);
  madeUp(path.join(dir, "b.ttf"), "Two Cuts", "Display Regular", 400);
  madeUp(path.join(dir, "c.ttf"), "Two Cuts", "SemiBold", 600);
  // The headline one is the newer file, which otherwise wins between two alike.
  fs.utimesSync(path.join(dir, "a.ttf"), 1, 1);
  assert.match(faceFor("Two Cuts", 400, [dir]).file, /a\.ttf$/);
  assert.match(faceFor("Two Cuts", 600, [dir]).file, /c\.ttf$/);
});

test("the page carries the picked family, and code's only where there's code", () => {
  const home = app({ ui_font: "Figtree", font: "Nordwand Mono" });
  const plain = page(home);
  assert.deepEqual(plain.faces, ["Figtree 400", "Figtree 600"]);
  assert.deepEqual(plain.warnings, []);
  assert.match(plain.html, /--font:"Figtree","Allo TT"/);
  assert.deepEqual(page(home, "Run `ls`.").faces, ["Figtree 400", "Figtree 600", "Nordwand Mono 400"]);
});

test("a picked font that isn't installed gives way to Allo, and says so", () => {
  const made = page(app({ ui_font: "Not Installed" }));
  assert.deepEqual(made.faces, ["Allo TT 400", "Allo TT 600"]);
  assert.match(made.warnings.join(), /Not Installed isn't installed here, so the page is in Allo TT/);
});

test("the page takes the theme picked for each side, and Tidy where none is or its file is gone", () => {
  assert.match(page(app({}, { dark: "Ink" })).html, /--page:light-dark\(#[0-9a-f]{6},#010203\)/);
  const tidy = JSON.parse(fs.readFileSync(path.join(THEMES, "tidy-dark.json"), "utf8")).background;
  for (const home of [app(), app({}, { dark: "Gone" })])
    assert.ok(page(home).html.includes(`,${tidy});`), "dark is Tidy's");
});
