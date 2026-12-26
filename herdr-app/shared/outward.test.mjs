import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { find, loadMod, style, theme } from "../test/fake-host.mjs";

// Where the links are words in a sentence, which have no arrow of their own.
const PROSE = ["mods/tc-docs/main.js"];

test("what opens an address does it through outward.js, and draws its arrow", () => {
  const cwd = fileURLToPath(new URL("..", import.meta.url));
  for (const file of globSync(["mods/*/*.js", "shared/*.js"], { cwd }).map((path) => path.replace(/\\/g, "/"))) {
    if (["shared/outward.js", "shared/row-views.js"].includes(file)) continue;
    const code = readFileSync(`${cwd}/${file}`, "utf8");
    assert.doesNotMatch(code, /\.open_url\(/, `${file} opens an address itself: use openOut from outward.js`);
    if (/\bopenOut\(/.test(code) && !PROSE.includes(file) && file !== "shared/work-rows.js")
      assert.match(code, /outArrow\(t|out: /, `${file} leaves the app with no arrow: use outArrow from outward.js`);
  }
});

// Every row of the sidebar's Cloud leaves Herdr and its heading says so, so there the arrow only comes with the pointer (row-end.js, `sign`).
const ONLY_UNDER = ["mods/tc-side/sections.js"];
test("an arrow that waits for the pointer is for the sidebar's Cloud alone", () => {
  const cwd = fileURLToPath(new URL("..", import.meta.url));
  const waits = globSync(["mods/*/*.js", "shared/*.js"], { cwd })
    .map((path) => path.replace(/\\/g, "/"))
    .filter((file) => /\bOUT_ARROW\b/.test(readFileSync(`${cwd}/${file}`, "utf8")) && file !== "shared/outward.js");
  assert.deepEqual(waits, ONLY_UNDER, "what leaves the app has its arrow in sight: use outArrow from outward.js");
});

// A link in a sentence, and the wavy line under a mistake in code.
const UNDERLINED = ["shared/session-line.js", "mods/tc-files/code-view.js"];
test("words that are pressed light up as a row does, and only a link in a sentence is underlined", async () => {
  const cwd = fileURLToPath(new URL("..", import.meta.url));
  for (const file of globSync(["mods/*/*.js", "shared/*.js"], { cwd }).map((path) => path.replace(/\\/g, "/")))
    if (!UNDERLINED.includes(file))
      assert.doesNotMatch(
        readFileSync(`${cwd}/${file}`, "utf8"),
        /\.underline\(/,
        `${file} underlines what's pressed: use lightsWords from motion.js`,
      );
  const { Motion, lightsWords, more } = await import("./motion.js"),
    { dress } = await import("./look.js"),
    { div } = await import("gpui-kit");
  const t = dress(new Motion().on(theme(), { spawn() {}, notify: () => assert.fail("Herdr lights it by itself") }));
  const light = (id, look) => {
    const el = div()
      .id(id)
      .map(lightsWords(t, id, look));
    assert.deepEqual(
      ["mx", "my"].map((side) => style(el, side)),
      [-style(el, "px"), -style(el, "py")],
      "nothing moves",
    );
    const lit = find(el, `${id}-lit`);
    lit.handlers.on_hover(true, t.motion.cx);
    lit.handlers.on_mouse_move();
    lit.handlers.on_hover(false, t.motion.cx);
    return style(lit.hoverStyle, "bg");
  };
  assert.equal(light("line"), t.hover);
  assert.equal(light("count", { inside: true }), more(t).color, "it adds to its row's light");
});

test("the web, a folder and a file only its program shows are out, and a path that's only copied isn't", async () => {
  const { isOut } = await loadMod("../shared/outward.js");
  for (const link of ["https://a.b/c", "C:/a/b/", "~/a.pdf#page=3", "/a/film.mp4"]) assert.ok(isOut(link), link);
  for (const link of ["C:/a/b.md", "~/run.ps1", "src/", "a.pdf", null]) assert.ok(!isOut(link), String(link));
});

test("in a row, what leaves the app stands at the far end, and a kind that's alone stays where it is", async () => {
  const { outAtEnd } = await loadMod("../shared/outward.js"),
    { div } = await import("gpui-kit");
  const one = (id) => div().id(id);
  const row = outAtEnd([one("report"), one("reply")], [one("commit")], 14);
  assert.equal(row.length, 3);
  assert.ok(style(row[2], "ml_auto") !== undefined && find(row[2], "commit"), "the commit is pushed to the end");
  // Three issues and a commit are wider than a card, so they go on under each other and never past its edge.
  assert.equal(style(row[2], "flex_none"), undefined, "it can shrink");
  assert.ok(style(row[2], "flex_wrap") !== undefined && style(row[2], "justify_end") !== undefined);
  const alone = one("commit");
  assert.deepEqual(outAtEnd([], [alone], 14), [alone]);
  assert.deepEqual(outAtEnd([alone], [], 14), [alone]);
});
