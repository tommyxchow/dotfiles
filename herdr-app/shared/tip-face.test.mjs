// Run: node --test herdr-app/shared/tip-face.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findAll, host, loadMod, style, text } from "../test/fake-host.mjs";

const { faceOf, pathTip, saysOf } = await loadMod("../shared/tip-face.js");
const { keysFor, searchTip } = await import("./shortcut.js");
const { badgeColor, badgeTip } = await loadMod("tc-side/badge-words.js");
const { dress, inkOn, tipFill } = await import("./look.js");
const { contrast } = await import("../bearded.mjs");
const { div } = await import("gpui-kit");
const { theme } = await import("herdr");

const t = dress(theme()),
  shown = (tip) => text(div().map(faceOf(t, tip).boxed(true)));

test("Send and its shortcut stay inside the window even with a long next title", (test) => {
  const was = globalThis.window;
  test.after(() => (globalThis.window = was));
  globalThis.window = { ...was, viewport_size: () => ({ width: 266, height: 400 }) };
  const tip = {
    title:
      "Send to HQ, then open “Move every saved card and billing address to the new checkout tables, one country at a time, and keep the old ones readable until the last”",
    keys: ["Ctrl", "Enter"],
    under: "Closes this one. Ctrl+click pins it.",
  };
  assert.ok(faceOf(t, tip).wide <= 266 - 16);
  assert.match(shown(tip), /CtrlEnter/);
});

test("a long text of more than one sentence has its first one as the title", () => {
  const words = "The PC is ready. You describe a scene, and a session builds it from code and shows it to you.",
    named = "A name that goes on for a good while without ever coming to the end of its only sentence";
  assert.equal(shown(words).replace(/\s/g, ""), words.replace(/\s/g, ""), "and nothing is lost");
  assert.ok(faceOf(t, words).tall > faceOf(t, named).tall);
  assert.equal(saysOf(words), words);
  const short = "Ask the U.S. Treasury about which date goes on an invoice that was sent and came back again";
  assert.equal(faceOf(t, short).tall, faceOf(t, named).tall, "a short form doesn't end one");
});

test("a long line to paste is shown whole, where other words end at about seven lines", () => {
  const line = `v=DKIM1; k=rsa; p=${"MIIBIjANBgkq".repeat(35)}`;
  assert.ok(shown(line).endsWith("…"));
  assert.equal(shown({ title: line, whole: true }).replace(/\s/g, ""), line.replace(/\s/g, ""));
});

test("two long parts share one allowance, so it isn't twice as tall", () => {
  const long = "words that go on ".repeat(30).trim(),
    one = faceOf(t, long).tall;
  assert.ok(faceOf(t, { title: long, under: [long, long] }).tall <= one + 18);
  assert.ok(
    shown({ title: "Sent", under: long, rows: [{ label: "To", value: "HQ" }] }).includes("HQ"),
    "and a fact is kept",
  );
});

test("facts with no title over them don't count a gap that isn't drawn", () => {
  const rows = [
    { label: "Building", value: "2 hours" },
    { label: "Checks", value: "12 minutes" },
  ];
  assert.equal(faceOf(t, { title: "Took 3 hours", rows }).tall - faceOf(t, { rows }).tall, 18 + 3);
});

test("a file has its name first, its folder under it, and where it was", () => {
  assert.equal(pathTip("README.md"), "README.md");
  assert.equal(saysOf(pathTip("a/b/c.js")), "c.js\na/b");
  assert.equal(saysOf(pathTip("a/new.js", "a/old.js")), "new.js\na\nwas a/old.js");
  assert.match(
    shown(pathTip("a/new.js", "a/old.js", "a long note ".repeat(40))),
    /was a\/old\.js/,
    "however long the note is",
  );
});

test("what stands on a badge is said in words, one fact a row", () => {
  for (const [badge, words] of [
    ["#12 approved ✓", "Pull request #12\nReview approved\nCI passed"],
    ["#12 changes ✗", "Pull request #12\nReview changes requested\nCI failed"],
    ["#12 rereview ◌", "Pull request #12\nReview waiting for another look\nCI running"],
    ["#12 draft –", "Pull request #12 draft\nCI GitHub had no machine for it"],
    ["#12 merged", "Pull request #12 merged"],
    ["#12", "Pull request #12"],
    ["CI ⊘", "Default branch\nCI cancelled"],
    ["CI", "Default branch\nCI none"],
  ])
    assert.equal(saysOf(badgeTip(t, badge)), words);
});

test("a CI run that failed has the one color of what went wrong, on its badge and in its tooltip", () => {
  const own = { wrong: "orange", error: "red", error_words: "red" };
  for (const badge of ["#12 ✗", "CI ⊘"]) {
    assert.equal(badgeColor(own, badge), "orange");
    assert.equal(badgeTip(own, badge).rows.at(-1).color, "orange");
  }
  assert.equal(badgeColor(own, "#12 changes"), "red", "a change asked of you still needs you");
});

test("keys are the ones that are set, and asking for them on every draw reads Herdr's once", (it) => {
  let reads = 0;
  const now = Date.now() + 60_000;
  it.mock.method(Date, "now", () => now);
  const bound = [
    { section: "global", keys: "ctrl-shift-t", action: "tab.new" },
    { section: "terminal", keys: "ctrl-w", action: "tab.close" },
    { section: "global", keys: "ctrl-k ctrl-p", action: "sheet.toggle" },
    { section: "global", keys: "ctrl-b", action: "layout.toggle:sidebar" },
  ];
  Object.defineProperty(host.state, "keys", { configurable: true, get: () => ((reads += 1), bound) });
  assert.deepEqual(keysFor("tab.new"), ["Ctrl", "⇧", "T"]);
  assert.deepEqual(keysFor("layout.toggle", "sidebar"), ["Ctrl", "B"]);
  assert.deepEqual(keysFor("tab.close"), [], "not one that's only a terminal's");
  assert.deepEqual(keysFor("sheet.toggle"), [], "nor one of two strokes");
  assert.equal(searchTip().title, "Search or run");
  assert.equal(reads, 1);
});

// ---- over a card, and numbers

const parts = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)),
  sum = (color) => parts(color).reduce((all, part) => all + part, 0);
const boxOf = (theme, tip) => div().map(faceOf(theme, tip).boxed(true));
const themeOf = (name, more = {}) => {
  const { background, ansi, colors } = JSON.parse(
    readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"),
  );
  return dress({ ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors, background, ...more });
};

test("in dark a tooltip is a clear step lighter than the card under it, and in light it's as white", () => {
  const dark = themeOf("tidy-dark"),
    light = themeOf("tidy-light");
  assert.ok(sum(tipFill(dark)) - sum(dark.popover) >= 36);
  assert.equal(tipFill(light), light.popover);
  for (const theme of [dark, light]) assert.equal(style(boxOf(theme, "Split right"), "bg"), tipFill(theme));
});

test("words in a color can be read on it, and one that can be already is left alone", () => {
  for (const name of ["tidy-dark", "tidy-light"]) {
    const theme = themeOf(name);
    for (const role of [
      "foreground",
      "muted",
      "removed",
      "added_words",
      "needs_words",
      "error_words",
      "finished_words",
    ])
      assert.ok(contrast(inkOn(theme, theme[role], tipFill(theme)), tipFill(theme)) >= 4.5, `${name}: ${role}`);
    assert.equal(inkOn(theme, theme.foreground, tipFill(theme)), theme.foreground);
  }
});

test("numbers end on one right edge, and words and signs start on one left edge", () => {
  const ends = (rows) => findAll(boxOf(t, { title: "Used", rows }), (el) => style(el, "justify_end")).length;
  assert.equal(
    ends([
      { label: "Used", value: "$1.20" },
      { label: "Most in 20 seconds", value: "$114.05" },
    ]),
    2,
  );
  assert.equal(
    ends([
      { label: "Used", value: "Nothing" },
      { label: "Most in 20 seconds", value: "$114.05" },
    ]),
    2,
  );
  assert.equal(ends([{ label: "To", value: "HQ" }]), 0);
  assert.equal(ends([{ label: "CI", value: "failed 2 of 9", icon: "x.svg" }]), 0);
  assert.equal(
    ends([{ label: "Why", value: "It waited 20 minutes for a computer and then ran twice over the same files" }]),
    0,
  );
});

test("every line it draws can be read on its own fill, in a theme with a dimmer gray too", () => {
  const dim = themeOf("tidy-dark", { popover: "#25272b", muted: "#8c8e91", foreground: "#eeeeef" }),
    box = boxOf(dim, {
      title: "Used",
      under: "On this computer",
      code: "git log",
      ends: [{ text: "−40", color: "#c75f54" }],
      rows: [{ label: "Today", value: "$1.20" }],
    }),
    fill = style(box, "bg"),
    inks = findAll(box, (el) => style(el, "text_color")).map((el) => style(el, "text_color"));
  assert.ok(inks.length >= 6);
  for (const ink of inks) assert.ok(contrast(ink, fill) >= 4.5, `${ink} on ${fill} is ${contrast(ink, fill)}`);
});

test("a color made brighter to be read stays that color, and a sign has the one of its word", () => {
  const dark = themeOf("tidy-dark"),
    [r, g, b] = parts(inkOn(dark, "#c75f54", tipFill(dark)));
  assert.ok(Math.abs(g / r - 0x5f / 0xc7) < 0.02 && Math.abs(b / r - 0x54 / 0xc7) < 0.02, "as red as it was");
  const box = boxOf(dark, {
      title: "Can't show it",
      icon: "sign.svg",
      color: "#c75f54",
      rows: [{ label: "CI", value: "failed", color: "#c75f54", icon: "x.svg" }],
    }),
    colors = findAll(box, (el) => el.kind === "svg" || text(el) === "failed")
      .map((el) => style(el, "text_color"))
      .filter(Boolean);
  assert.ok(colors.length >= 3);
  assert.deepEqual([...new Set(colors)], [inkOn(dark, "#c75f54", tipFill(dark))]);
});
