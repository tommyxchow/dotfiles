// Tests for program-mark.js. Run: node --test herdr-app/shared/program-mark.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { findAll, loadMod, style, theme } from "../test/fake-host.mjs";
import { HQ_WEARS, THINGS } from "./worn.js";

const ALL = [...THINGS, HQ_WEARS];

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
  assert.equal(files.length, 23);
  for (const name of files) {
    const source = readFileSync(new URL(name, drawings), "utf8"),
      size = /-(\d\d)\.svg$/.exec(name)?.[1] ?? (/-(body|carries|legs-.)\.svg$/.test(name) ? "36" : "30");
    assert.match(source, new RegExp(`viewBox="0 0 ${size} ${size}"`), name);
    assert.match(/ d="([^"]+)"/.exec(source)[1], /^[MHVz\d ]+$/, `${name}: whole numbers and straight lines only`);
    assert.doesNotMatch(source, /fill="|transform|stroke/, name);
  }
});

test("so does every edge of what one wears (worn.js), in colors of its own", () => {
  const files = readdirSync(drawings).filter((name) => /^(claude|opencode)-wears-/.test(name)),
    small = files.filter((name) => /-14\.svg$/.test(name));
  assert.deepEqual(
    files.filter((name) => /^claude-wears-[a-z]+\.svg$/.test(name)).sort(),
    ALL.map((thing) => `claude-wears-${thing}.svg`).sort(),
  );
  assert.deepEqual(
    small.sort(),
    ["claude", "opencode"].flatMap((art) => ALL.map((thing) => `${art}-wears-${thing}-14.svg`)).sort(),
    "and the icon beside a name has one of each for either",
  );
  for (const name of files) {
    const source = readFileSync(new URL(name, drawings), "utf8");
    const size = small.includes(name) ? 14 : name.endsWith(`-${HQ_WEARS}.svg`) ? 36 : 30; // HQ is only ever drawn that big.
    assert.match(source, new RegExp(`viewBox="0 0 ${size} ${size}"`), name);
    for (const [, d] of source.matchAll(/ d="([^"]+)"/g))
      assert.match(d, /^[MHVhvz\d -]+$/, `${name}: whole numbers and straight lines only`);
    assert.doesNotMatch(source, /transform|stroke/, name);
  }
});

test("a session's icon has on what it wears beside words, and nothing does at another size or on another program", () => {
  const art = (program, size) =>
    findAll(programMark(program, size, "#123456"), (n) => n.kind === "image" || n.kind === "svg").map((n) => n.arg);
  for (const who of ["claude", "opencode"]) {
    const program = { icon: `icons/${who}.svg`, wears: "scarf" };
    assert.deepEqual(art(program, 14), [`mods/tc-docs/${who}-14.svg`, `mods/tc-docs/${who}-wears-scarf-14.svg`]);
    assert.deepEqual(art(program, 30), [`mods/tc-docs/${who}-30.svg`]);
    assert.deepEqual(art({ ...program, wears: null }, 14), [`mods/tc-docs/${who}-14.svg`]);
  }
  assert.deepEqual(art({ icon: "icons/codex.svg", wears: "scarf" }, 14), ["icons/codex.svg"]);
});

test("none of what's worn is in a status's color, or it would say one", () => {
  const { needs, wrong, finished, working } = theme();
  const statuses = [needs, wrong, finished, working].map((color) => String(color).toUpperCase());
  for (const name of readdirSync(drawings).filter((name) => /-wears-/.test(name)))
    for (const [, fill] of readFileSync(new URL(name, drawings), "utf8").matchAll(/fill="(#[^"]+)"/g))
      assert.ok(!statuses.includes(fill.toUpperCase()), `${name}: ${fill}`);
});
