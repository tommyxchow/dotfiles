import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { UI_FONT } from "../make-layout.mjs";
import { host, loadMod, style } from "../test/fake-host.mjs";
import { folderIn, textPx, twoLines, wordLines } from "./lines.js";

test("text that fits stays on one line", () => {
  assert.deepEqual(twoLines("Running the tests", 12, 280), { first: "Running the tests", rest: "", cut: false });
});

test("longer text breaks between words, and keeps every word", () => {
  const { first, rest, cut } = twoLines("reading the sidebar code, then taking a picture of it before drawing", 12, 250);
  assert.equal(`${first} ${rest}`, "reading the sidebar code, then taking a picture of it before drawing");
  assert.ok(first && rest);
  assert.equal(cut, false);
});

test("text past two lines says it's cut, so its row can show the whole of it on hover", () => {
  assert.equal(twoLines("word ".repeat(60).trim(), 12, 250).cut, true);
});

test("a few lines end after a whole word once there's more to say, and take no more room than they have", () => {
  const long = "Push Home and its list to main, and watch the checks until every one of them has passed";
  assert.deepEqual(wordLines("Push Home", 13, 174, 3), ["Push Home"]);
  const all = wordLines(long, 13, 174, 9), two = wordLines(long, 13, 174, 2);
  assert.equal(all.join(" "), long);
  assert.equal(two.length, 2);
  assert.equal(two[0], all[0]);
  assert.match(two[1], /\w…$/);
  assert.ok(long.includes(` ${two[1].slice(0, -1)} `) || long.includes(` ${two[1].slice(0, -1)},`), "a whole word before it");
  for (const line of [...all, ...two]) assert.ok(textPx(line, 13) * 0.97 <= 174, line);
  assert.deepEqual([wordLines("", 13, 174, 3), wordLines(long, 13, 174, 0)], [[], []]);
});

test("a word longer than the line, like a path, breaks inside itself instead of leaving the first line empty", () => {
  const path = "C:/Users/someone/Developer/project/packages/interface/src/components/settings-page.tsx";
  const { first, rest } = twoLines(path, 12, 200);
  assert.equal(first + rest, path);
  assert.ok(first.length > 20);
});

test("line breaks and runs of spaces read as one space", () => {
  assert.equal(twoLines("one\n  two", 12, 280).first, "one two");
});

test("wide scripts and emoji count as wide, so the first line doesn't run over", () => {
  assert.ok(twoLines("設定ページを別のファイルに移動してからテストを実行しています", 12, 200).first.length <= 16);
});

test("what leads the first line takes its room there and none from the second", () => {
  const says = "reading the sidebar code before the tests";
  assert.ok(twoLines(says, 12, 250, 80).first.length < twoLines(says, 12, 250).first.length);
  assert.ok(twoLines(says, 12, 250).first.length > twoLines(says, 12, 150).first.length);
});

test("a first word that doesn't fit beside what leads the line goes under it, whole", () => {
  assert.deepEqual(twoLines("Refactoring it", 12, 90, 70), { first: "", rest: "Refactoring it", cut: false });
});

test("no words take no line, however narrow", () => {
  assert.deepEqual(twoLines("", 12, -10), { first: "", rest: "", cut: false });
});

test("a line too narrow for one emoji doesn't cut it in half", () => {
  assert.equal(twoLines("🚀🚀 go", 12, 5).first, "🚀");
});

// The advance of each letter in a TrueType file, in em: its character map (format 4) and widths.
function advances(file) {
  const b = readFileSync(new URL(`../../fonts/${file}`, import.meta.url)), tables = new Map();
  for (let i = 0; i < b.readUInt16BE(4); i++) { const at = 12 + i * 16; tables.set(b.toString("latin1", at, at + 4), b.readUInt32BE(at + 8)); }
  const cmap = tables.get("cmap"), em = b.readUInt16BE(tables.get("head") + 18), last = b.readUInt16BE(tables.get("hhea") + 34) - 1, map = new Map();
  for (let i = 0; i < b.readUInt16BE(cmap + 2); i++) {
    const at = cmap + b.readUInt32BE(cmap + 4 + i * 8 + 4);
    if (b.readUInt16BE(at) !== 4) continue;
    const size = b.readUInt16BE(at + 6), ends = at + 14, starts = ends + size + 2, deltas = starts + size, offsets = deltas + size;
    for (let s = 0; s < size; s += 2) {
      const offset = b.readUInt16BE(offsets + s);
      for (let c = b.readUInt16BE(starts + s); c <= b.readUInt16BE(ends + s) && c < 0xffff; c++) {
        const glyph = offset ? b.readUInt16BE(offsets + s + offset + 2 * (c - b.readUInt16BE(starts + s))) : c;
        map.set(c, (glyph + b.readUInt16BE(deltas + s)) & 0xffff);
      }
    }
  }
  return (text) => [...text].reduce((sum, c) => sum + b.readUInt16BE(tables.get("hmtx") + 4 * Math.min(map.get(c.codePointAt(0)), last)) / em, 0);
}

test("the tabular font's digits are all one width, and figuresPx leaves them room at every weight, and signs at the two that are measured", async () => {
  const { figuresPx, TABULAR } = await loadMod("../shared/figures.js");
  assert.equal(TABULAR, `${UI_FONT} Tabular`);
  for (const weight of ["Regular", "Medium", "SemiBold"]) {
    const em = advances(`allo-tt/AlloTTTabular-${weight}.ttf`);
    assert.equal(new Set([..."0123456789"].map(em)).size, 1, weight);
    for (const label of ["0", "888", ...(weight === "SemiBold" ? [] : ["11/16", "+1,204", "↑12", "100%"])]) assert.ok(figuresPx(label, 100) >= em(label) * 100, `${weight} ${label}`);
  }
});

test("a number takes the tabular font once the window has it, and keeps the font around it until then", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e6 });
  const { figures, TABULAR } = await loadMod("../shared/figures.js"), family = () => style(figures(16, 13), "font_family");
  host.reset({ fonts: [] });
  assert.equal(family(), undefined);
  host.state.fonts = [TABULAR];
  t.mock.timers.tick(4000);
  assert.equal(family(), undefined, "it asks only now and then");
  t.mock.timers.tick(2000);
  assert.equal(family(), TABULAR);
});

test("text measures at least as wide as the UI font draws it, and at most a tenth over", () => {
  assert.equal(UI_FONT, "Allo TT", "another font needs its own letter widths in lines.js, and its files here");
  const labels = ["Uncommitted", "Last commit", "VS Code", "vs main · 2 commits", "+1,204 −40 ↑2 ↓1", "WWW.README.MD", "illicit-titles.test.mjs", "Can’t read plan…", "herdr-app/mods/tc-changes/", "100% (3 of 12)"];
  for (const weight of ["Regular", "Medium"]) {
    const em = advances(`allo-tt/AlloTT-${weight}.ttf`);
    for (const label of labels) {
      // At 100px, so rounding up to a whole pixel doesn't hide a letter that's off.
      const over = textPx(label, 100) / (em(label) * 100);
      assert.ok(over >= 1 && over <= 1.1, `${label} in ${weight} measures ${over.toFixed(3)} of what it draws`);
    }
  }
});

test("what the sidebar's page buttons hold is measured as it draws", async () => {
  const { DRAWN, DIGIT_EM } = await loadMod("../shared/page-buttons.js"), { PAGES } = await loadMod("../shared/pages.js"), em = advances("allo-tt/AlloTT-Medium.ttf");
  assert.deepEqual(PAGES.map((page) => [page.id, em(page.name).toFixed(2)]), Object.entries(DRAWN).map(([id, { em }]) => [id, em.toFixed(2)]), "a new name needs its width in page-buttons.js");
  assert.equal(advances("allo-tt/AlloTTTabular-Medium.ttf")("8").toFixed(3), String(DIGIT_EM));
});

test("a title with an emoji or capitals in another alphabet isn't measured narrower than it draws", () => {
  // Segoe UI Emoji's 1.37em beside Allo's own letters, and Allo's Cyrillic, read from the files.
  for (const [label, em] of [["✅", 1.37], ["⚡⏳", 2.74], ["🚀", 1.37], ["ОБНОВЛЕНИЕ НАСТРОЕК", 164 / 13]]) assert.ok(textPx(label, 100) >= em * 100, label);
});

test("a folder too long for its room loses its first parts, never half a name", () => {
  const path = "src/components/customers/invoices", room = (words) => textPx(words, 13);
  assert.equal(folderIn(path, room(path), 13), path);
  assert.equal(folderIn(path, room(path) - 1, 13), "…/components/customers/invoices");
  assert.equal(folderIn(path, room("…/invoices"), 13), "…/invoices");
  assert.equal(folderIn(path, 1, 13), "…/invoices", "for the caller to cut");
  assert.equal(folderIn("invoices", 1, 13), "invoices");
  assert.equal(folderIn(path, 0, 13), path, "before the first layout");
});

test("a path too long for a line starts on the one it's named on, and breaks after a slash", () => {
  const { first, rest } = twoLines("Approve C:/Users/someone/worktrees/shop/src/customers/verification/banner.js", 16, 400);
  assert.match(first, /^Approve C:\/Users\/.+\/$/);
  assert.equal(first + rest, "Approve C:/Users/someone/worktrees/shop/src/customers/verification/banner.js");
  assert.equal(twoLines("Approve src/customers/banner.js for the shop", 16, 200).first, "Approve", "one that fits a line of its own goes there whole");
});
