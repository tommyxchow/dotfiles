import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { BESIDE_AT, ROLES, listColumn, dress, lookOf, LOOKS } from "./look.js";

test("a list's column grows with its panel, stops before names sit far from their counts, and is always even", () => {
  const widths = Array.from({ length: 3000 }, (_, i) => BESIDE_AT + i), columns = widths.map(listColumn);

  assert.equal(listColumn(830), 280, "at the side panel's usual width");
  assert.ok(columns.every((column, i) => !i || column >= columns[i - 1]));
  assert.equal(Math.max(...columns), 360);
  assert.ok(columns.every((column) => column % 2 === 0));
  assert.ok(BESIDE_AT - listColumn(BESIDE_AT) >= 500, "the diff keeps nearly 50 characters a line");
});

// Our themes, and the two from before, as Herdr hands them over, and what a see-through color comes out as on a solid one.
const themes = ["tidy-dark", "tidy-light", "flexoki-dark", "flexoki-light"].map((name) => { const { background, ansi, colors } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8")); return [name, { background, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors }]; });
const channels = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const on = (under, color) => { const alpha = color.length > 7 ? parseInt(color.slice(7), 16) / 255 : 1; return `#${channels(under).map((a, i) => Math.round(a + (channels(color)[i] - a) * alpha).toString(16).padStart(2, "0")).join("")}`; };
const light = (c) => channels(c).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const away = (page, fill) => channels(page).reduce((sum, a, i) => sum + Math.abs(a - channels(on(page, fill))[i]), 0);

test("in either theme an open row stands well apart from one under the pointer, and a text box is sunk below the page", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme, LOOKS.approved(theme)); // The looks kept to go back to don't promise this.
    assert.ok(away(t.background, t.selected) >= 1.5 * away(t.background, t.hover), `${name}: open against pointed at`);
    assert.ok(light(t.look.field) < light(t.background), `${name}: a sunk box is darker than its page`);
  }
});

test("words stay readable on everything the look fills, a small gray detail included", () => {
  for (const [name, theme] of themes) for (const [look, make] of Object.entries(LOOKS)) {
    if (look === "today") continue; // Its gray on a filled row is what the sheet set out to fix.
    const t = dress(theme, make(theme)), { over, on: open, page, card, key, field } = t.look;
    for (const fill of [over, open, page, card, key, field, t.popover]) for (const word of ["foreground", "muted"]) {
      assert.ok(contrast(t[word], on(t.background, fill)) >= 4.5, `${name} ${look}: ${word} on ${fill}`);
    }
    // A button under the pointer and pressed, on the page and on a card.
    for (const under of [t.background, card]) for (const more of [t.look.keyOver, t.look.keyPress]) for (const word of ["foreground", "muted"]) {
      assert.ok(contrast(t[word], on(on(on(t.background, under), key), more)) >= 4.5, `${name} ${look}: ${word} in a button on ${under}, ${more} over it`);
    }
    for (const more of [t.look.solidOver, t.look.solidPress]) assert.ok(contrast(t.solid_foreground, on(t.solid, more)) >= 4.5, `${name} ${look}: the solid button, ${more} over it`);
    for (const fill of [over, open, field, t.popover]) assert.ok(contrast(t.look.faint, on(t.background, fill)) >= 4.5, `${name} ${look}: a detail on ${fill}`);
  }
});

test("a finished step stands out from the page and from a card, the line behind the work from the line ahead, and a time on a card is readable", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme, LOOKS.approved(theme)), { steps, card, faint } = t.look;
    for (const fill of [t.background, on(t.background, card)]) for (const mark of [steps.done, steps.plain]) assert.ok(contrast(on(fill, mark), fill) >= 3, `${name}: ${contrast(on(fill, steps.done), fill).toFixed(2)} on ${fill}`);
    assert.ok(contrast(steps.done, steps.ahead) >= 2, `${name}: how far it got, ${contrast(steps.done, steps.ahead).toFixed(2)}`);
    assert.equal(new Set([steps.done, steps.plain, steps.ahead, steps.next, t.ansi2]).size, 5);
    assert.ok(contrast(t.ansi2, t.background) > contrast(steps.done, t.background) + 0.5, `${name}: a finished step is quieter than work that shipped`);
    for (const [look, of] of Object.entries(LOOKS)) assert.deepEqual(["done", "plain", "ahead", "next", "skipped"].filter((kind) => !of(theme).steps[kind]), [], `${look} has a color for each`);
    assert.ok(contrast(faint, on(t.background, card)) >= 4.5, `${name}: a time, ${contrast(faint, on(t.background, card)).toFixed(2)}`);
  }
});

test("each look sets the same values, so changing the one in use leaves nothing undrawn", () => {
  const [[, theme]] = themes, names = (look) => Object.keys(look(theme)).sort();
  for (const look of Object.values(LOOKS)) {
    assert.deepEqual(names(look), names(LOOKS.approved));
    assert.ok(Object.values(look(theme)).every((value) => value !== undefined && !String(value).includes("NaN")));
  }
});

test("a panel that isn't dressed keeps the theme's own fills, and the corners and gaps it had", () => {
  const [[, theme]] = themes, look = lookOf(theme);
  assert.deepEqual([look.over, look.on, look.picked, look.line, look.corner, look.box, look.apart, look.drop], [theme.hover, theme.selected, theme.raised, theme.border, 7, 10, 0, 8]);
});

// Every file of ours that draws, as its path from here.
const drawn = () => [["../shared/", readdirSync(new URL("./", import.meta.url))], ...readdirSync(new URL("../mods/", import.meta.url)).map((mod) => [`../mods/${mod}/`, readdirSync(new URL(`../mods/${mod}/`, import.meta.url))])]
  .flatMap(([folder, names]) => names.filter((name) => name.endsWith(".js")).map((name) => folder + name));
const linesWith = (files, wrong) => files.flatMap((file) => readFileSync(new URL(file, import.meta.url), "utf8").split("\n").filter(wrong).map((line) => `${file}: ${line.trim().slice(0, 100)}`));

test("a mod asks for a color by what it's for, and never by its hue", () => {
  // Code is drawn in the terminal's own colors, and so are the marks of spaces, files and a doc's kind.
  const CODE = /const (tokenColor|syntaxColors) = |t\.added_words : t\.ansi2|=== "current" \? t\.ansi0/, HUE = /\bt\.(ansi\d+|accent|blocked|done|idle|unknown)\b|"(ansi\d+|accent)"/;
  const files = drawn().filter((file) => !["look.js", "code-font.js", "space-colors.js", "about.js", "files.js"].includes(file.split("/").at(-1)));
  assert.deepEqual(linesWith(files, (line) => HUE.test(line) && !CODE.test(line)), []);
});

test("a shadow is one of the three in look.js, by what floats, and never drawn by its size", () => {
  assert.deepEqual(linesWith(drawn().filter((file) => file !== "../shared/look.js"), (line) => /\.shadow_\w+\(/.test(line)), []);
});

test("every role has a color, in our themes and in one that names none of them", () => {
  for (const [name, theme] of themes) {
    const { ansi } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8")), plain = { ...theme, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])) };
    for (const role of Object.keys(ROLES)) delete plain[role];
    for (const t of [dress(theme), dress(plain)]) for (const role of Object.keys(ROLES)) assert.match(t[role], /^#[0-9a-f]{6}$/, `${name}: ${role}`);
  }
});

// The words a role draws, on what they're drawn on: the page, a card, the sidebar.
test("in our themes a role's color reads as words, and what needs you isn't the red of a removed line", () => {
  for (const [name, theme] of themes.filter(([name]) => name.startsWith("tidy"))) {
    const t = dress(theme, LOOKS.approved(theme));
    // 4.5, or what it was before in the few places that was less.
    const before = dress(themes.find(([other]) => other === name.replace("tidy", "flexoki"))[1]), grounds = [t.background, on(t.background, t.look.card), t.chrome, on(t.background, t.selected), on(t.chrome, t.selected)];
    for (const role of ["needs_count", "working_words", "finished_words", "verdict_words", "added_words", "removed", "changed_words", "nearly_full_words", "error_words", "wrong", "link", "match_words", "match_words_on"]) {
      for (const under of grounds) assert.ok(contrast(t[role], under) >= Math.min(4.5, contrast(before[role], under)) - 0.01, `${name}: ${role} on ${under}, ${contrast(t[role], under).toFixed(2)}`);
    }
    for (const under of [t.background, t.chrome]) assert.ok(contrast(t.needs_words, under) >= 4.5, `${name}: needs_words on ${under}`);
    assert.notEqual(t.needs, t.removed);
    assert.equal(t.needs, t.needs_words, "one red says it");
  }
});
