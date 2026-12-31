import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, text } from "../test/fake-host.mjs";
import { evenLines, textPx, twoLines, wide, wordLines } from "./lines.js";

test("missing families give one notice per change and code keeps the selected weight", async () => {
  const { measureFonts } = await loadMod("../shared/interface-font.js"),
    { codeFont } = await import("./code-font.js"),
    { div } = await import("gpui-kit"),
    { style } = await import("../test/fake-host.mjs"),
    notes = [];
  host.reset({
    fonts: ["Allo TT", "JetBrains Mono", "Another Mono"],
    settings: { ui_font_family: "Gone Sans", font_family: "Gone Mono", font_weight: 550 },
    notify: (note) => notes.push(note.title),
  });
  try {
    measureFonts();
    measureFonts();
    assert.equal(notes.length, 1);
    assert.match(notes[0], /Gone Sans.*Allo.*Gone Mono.*JetBrains Mono/);
    assert.equal(style(codeFont()(div()), "font_family"), "JetBrains Mono");
    host.state.settings = { font_family: "Another Mono", font_weight: 550 };
    assert.equal(style(codeFont()(div()), "font_family"), "Another Mono");
    assert.equal(style(codeFont()(div()), "font_weight"), 550);
  } finally {
    host.reset({});
  }
});

test("a font with proportional digits gets equal cells only for the digits", async () => {
  const { measureFonts, useFonts } = await loadMod("../shared/interface-font.js"),
    { figures } = await import("./figures.js"),
    { findAll, style } = await import("../test/fake-host.mjs");
  host.reset({ fonts: ["Proportional"], settings: { ui_font_family: "Proportional" } });
  try {
    for (const el of measureFonts()) el.handlers.on_size_change({ width: text(el) === "1" ? 35 : 60 }, { notify() {} });
    useFonts();
    const number = figures("1:00", 12);
    assert.equal(text(number), "1:00");
    const cells = findAll(number, (el) => Boolean(style(el, "w")));
    assert.deepEqual(cells.map(text), ["1", "0", "0"]);
    assert.equal(new Set(cells.map((el) => style(el, "w"))).size, 1);
  } finally {
    host.reset({});
    useFonts();
  }
});

test("measuring a new family replaces cached breaks and widths, and returning to it reuses the measurements", async () => {
  const { measureFonts, useFonts } = await loadMod("../shared/interface-font.js"),
    { codeWordsPx } = await import("./code-font.js"),
    { figureWidth } = await import("./figures.js"),
    { actionWidth } = await import("./actions.js"),
    { isCut } = await import("./tab-name.js"),
    { datesPx } = await loadMod("tc-docs/activity-dates.js");
  const widths = () => [
    textPx("iiii", 10),
    wordLines("iiii iiii", 10, 40, 2),
    codeWordsPx("test"),
    figureWidth(10),
    actionWidth(),
    datesPx(900),
    isCut("iiii", 24, 10),
  ];
  host.reset({ settings: {}, fonts: ["Wide Sans", "Wide Mono"] });
  const before = widths();
  try {
    host.state.settings = { ui_font_family: "Wide Sans", font_family: "Wide Mono", zoom: 1.5 };
    const measure = measureFonts();
    for (const el of measure) {
      el.handlers.on_size_change({ width: text(el).length * 0.8 * 100 * 1.5 }, { notify() {} });
    }
    useFonts();
    const after = widths();
    assert.ok(after[0] > before[0]);
    assert.deepEqual(after[1], ["iiii", "iiii"]);
    assert.ok(after[2] > before[2] && after[3] > before[3]);
    assert.ok(after[4] > before[4], "action labels get room in the wider font");
    assert.ok(after[5] > before[5], "the date and Today button get room too");
    assert.deepEqual([before[6], after[6]], [false, true], "a tab that no longer fits gets a tooltip");
    const wide = host.state.settings;
    host.state.settings = {};
    useFonts();
    assert.deepEqual(widths(), before);
    host.state.settings = wide;
    useFonts();
    assert.deepEqual(widths(), after);
    assert.deepEqual(measureFonts(), []);
  } finally {
    host.reset({});
    useFonts();
  }
});

test("longer text breaks between words, and keeps every word", () => {
  const { first, rest, cut } = twoLines(
    "reading the sidebar code, then taking a picture of it before drawing",
    12,
    250,
  );
  assert.equal(`${first} ${rest}`, "reading the sidebar code, then taking a picture of it before drawing");
  assert.ok(first && rest);
  assert.equal(cut, false);
});

test("a line too narrow for one emoji doesn't cut it in half", () => {
  assert.equal(twoLines("🚀🚀 go", 12, 5).first, "🚀");
});

test("a text over several lines has them about as long, so none ends with a word or two", () => {
  for (const words of [
    "Wednesday, December 23, 2026 at 10:39pm, 8 minutes ago",
    "Older versions and agents inside tmux may not report it.",
    "It goes once you send or clear what you typed there. After a minute without a key it goes in behind your draft, and both are sent.",
  ]) {
    const lines = evenLines(words, 13, 300),
      wide = lines.map((line) => textPx(line, 13));
    assert.equal(lines.join(" "), words);
    assert.equal(lines.length, Math.ceil(textPx(words, 13) / 300), "in as few lines as it takes");
    assert.ok(Math.max(...wide) <= 300);
    assert.ok(Math.min(...wide) > Math.max(...wide) * 0.6, `${lines.join(" / ")}`);
  }
});

test("words that fit stay on one line, and one too long for any is broken", () => {
  assert.deepEqual(evenLines("Split right", 13, 300), ["Split right"]);
  const path = "C:/Users/someone/Developer/dotfiles/herdr-app/mods/tc-changes/reader-view.test.mjs",
    lines = evenLines(path, 13, 200);
  assert.equal(lines.join(""), path);
  assert.ok(lines.length > 1 && lines.every((line) => textPx(line, 13) <= 200));
});

test("a word too long for a line breaks at its own marks, and the rest stays even", () => {
  const words =
      "Moved here from herdr-app/mods/tc-changes/some/really/long/folder/of/things/reader-view.test.mjs by the last commit",
    lines = evenLines(words, 13, 200);
  assert.equal(lines.join("").replace(/ /g, ""), words.replace(/ /g, ""), "every letter, in order");
  assert.ok(lines.every((line) => wide(line, 13) <= 200));
  assert.ok(textPx(lines.at(-1), 13) > 60, `no word alone at the end of ${JSON.stringify(lines)}`);
  // In another font, by that font's own width.
  const broad = function broad(text) {
    return text.length * 12;
  };
  assert.ok(evenLines(words, 13, 200, broad).every((line) => broad(line) <= 200));
});

test("the same words over the same lines are broken once, as every draw of a row asks again", () => {
  const says = "Each step waits for the one before it, and the last one says what to look at next.",
    first = wordLines(says, 14, 160, 2);
  assert.equal(wordLines(says, 14, 160, 2), first);
  assert.equal(first.length, 2);
  assert.match(first[1], /…$/);
  assert.equal(wordLines(says, 14, 160, 3).length, 3);
  assert.equal(wordLines(says, 14, 90, 2).length, 2);
  assert.notDeepEqual(wordLines(says, 14, 90, 2), first);
});

test("the same words asked for at another room or size aren't given the first answer", () => {
  const words = "one two three four five six seven eight nine ten eleven twelve",
    at = (size, room) => evenLines(words, size, room).length;
  assert.ok(at(13, 100) > at(13, 200));
  assert.ok(at(20, 200) > at(13, 200));
  assert.ok(at(13, 100) > at(13, 200), "and the first still has its own");
});

test("a line in the middle isn't left nearly empty so the last has two words", () => {
  assert.deepEqual(wordLines("Reading how each country rounds", 12, 90, 4), ["Reading how", "each country", "rounds"]);
  assert.deepEqual(wordLines("A second reader goes over the ranking", 12, 100, 4).slice(-2), [
    "goes over",
    "the ranking",
  ]);
});

test("a line cut inside a long address gets no space where it broke", () => {
  const address = `https://example.com/${"a".repeat(80)}`;
  for (let room = 90; room < 300; room += 7) {
    const said = wordLines(address, 13, room, 1)[0];
    assert.ok(!/\s/.test(said), `${room}: ${said}`);
  }
});
