// Tests for program-mark.js. Run: node --test herdr-app/shared/program-mark.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { loadMod, style } from "../test/fake-host.mjs";
import { THINGS } from "./worn.js";

const { programMark } = await loadMod("../shared/program-mark.js");
const drawings = new URL("../mods/tc-docs/", import.meta.url);

test("Claude's and OpenCode's marks are our own at the sizes they're drawn, and Herdr's at any other", () => {
  const drawn = (program, size) => {
    const el = programMark(program, size, "#123456");
    return [el.kind, el.arg, style(el, "text_color")];
  };
  const claude = { icon: "icons/claude.svg", tint: false },
    opencode = { icon: "icons/opencode.svg", tint: true };
  for (const size of [14, 30, 36]) {
    assert.deepEqual(drawn(claude, size), ["svg", `mods/tc-docs/claude-${size}.svg`, "#D97757"]);
    assert.deepEqual(drawn(opencode, size), ["svg", `mods/tc-docs/opencode-${size}.svg`, "#123456"]);
  }
  assert.deepEqual(
    drawn(claude, 18),
    ["svg", "icons/claude.svg", "#D97757"],
    "never as a picture, or its edges go gray",
  );
  assert.deepEqual(drawn({ icon: "icons/codex.svg" }, 14).slice(0, 2), ["image", "icons/codex.svg"]);
  assert.deepEqual(drawn({ icon: "icons/gemini.svg", tint: true }, 14), ["svg", "icons/gemini.svg", "#123456"]);
});

test("every edge of a character sits on a whole pixel, in one color, at the size it's drawn", () => {
  const files = readdirSync(drawings).filter((name) => /^(claude|opencode)-(?!ghost|wears).*\.svg$/.test(name));
  assert.equal(files.length, 21);
  for (const name of files) {
    const source = readFileSync(new URL(name, drawings), "utf8"),
      size = /-(\d\d)\.svg$/.exec(name)?.[1] ?? (/-(body|carries|legs-.)\.svg$/.test(name) ? "36" : "30");
    assert.match(source, new RegExp(`viewBox="0 0 ${size} ${size}"`), name);
    assert.match(/ d="([^"]+)"/.exec(source)[1], /^[MHVz\d ]+$/, `${name}: whole numbers and straight lines only`);
    assert.doesNotMatch(source, /fill="|transform|stroke/, name);
  }
});

test("so does every edge of what one wears (worn.js), in colors of its own", () => {
  const files = readdirSync(drawings).filter((name) => /^claude-wears-/.test(name));
  assert.deepEqual(files.sort(), THINGS.map((thing) => `claude-wears-${thing}.svg`).sort());
  for (const name of files) {
    const source = readFileSync(new URL(name, drawings), "utf8");
    assert.match(source, /viewBox="0 0 30 30"/, name);
    for (const [, d] of source.matchAll(/ d="([^"]+)"/g))
      assert.match(d, /^[MHVhvz\d -]+$/, `${name}: whole numbers and straight lines only`);
    assert.doesNotMatch(source, /transform|stroke/, name);
  }
});
