// Which colors in a line of code get a square, and which color that is.
// node --test herdr-app/shared/color-spots.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
const { colorSpots, isCss } = await import("./color-spots.js");

const found = (line, css) => colorSpots(line, css).map(({ at, color }) => `${at} ${color}`);
const close = (line, want) => {
  const [{ color }] = colorSpots(line, true);
  const nums = (hex) => hex.match(/[\da-f]{2}/g).map((one) => parseInt(one, 16));
  nums(color).forEach((one, i) => assert.ok(Math.abs(one - nums(want)[i]) <= 1, `${line} is ${color}, not ${want}`));
};

test("a stylesheet's hex colors are found, and its ids aren't", () => {
  assert.deepEqual(found("  color: #0f62fe;", true), ["9 #0f62feff"]);
  assert.deepEqual(found("a { color: #abc; background: #1234 }", true), ["11 #aabbccff", "29 #11223344"]);
  assert.deepEqual(found("  border: 1px solid #333;", true), ["20 #333333ff"]);
  assert.deepEqual(found("  #fff 0%,", true), ["2 #ffffffff"], "a gradient's own line");
  for (const line of ["#add {", "a:hover #fade {", "#decade .x,", "a[href='#abc'] {"])
    assert.deepEqual(found(line, true), [], line);
});

test("in other code a hex needs the look of a color, so issues, words and anchors have none", () => {
  assert.deepEqual(found("ink: \"#fff\", paper: '#1a2b3c'"), ["6 #ffffffff", "21 #1a2b3cff"]);
  assert.deepEqual(found("shade of #1a2b3c here"), ["9 #1a2b3cff"]);
  assert.deepEqual(found('className="bg-[#1da1f2] text-[#fff]"'), ["15 #1da1f2ff", "30 #ffffffff"]);
  for (const line of [
    "fixes #123",
    "(#1234)",
    "see #facade",
    "[a](#add)",
    "a/#1a2b3c",
    "&#128512;",
    "#include <x>",
    "#123456 is a ticket",
    "this.#abc = 1",
  ])
    assert.deepEqual(found(line), [], line);
});

test("a color function gives the color a browser would", () => {
  close("rgb(255, 128, 0)", "#ff8000ff");
  close("rgb(100% 50% 0 / 50%)", "#ff800080");
  close("rgba(0,0,0,.25)", "#00000040");
  close("hsl(210 100% 50%)", "#0080ffff");
  close("hsl(-150deg, 100%, 50%)", "#0080ffff");
  close("hwb(210 0% 0%)", "#0080ffff");
  close("oklch(63.7% 0.237 25.331)", "#fb2c36ff");
  close("oklch(1 0 none)", "#ffffffff");
  close("oklab(0.627955 0.224863 0.125846)", "#ff0000ff");
  close("lab(54.29% 80.8 69.89)", "#ff0000ff");
  close("lch(54.29 106.84 40.86)", "#ff0000ff");
  for (const line of ["rgb(r, g, b)", "rgb(var(--x) / 1)", "rgb()", "hsl(1, 2)", "toRgb(1, 2, 3)"])
    assert.deepEqual(found(line), [], line);
});

test("Tailwind's own classes and Flutter's colors are found", () => {
  assert.deepEqual(found('"bg-red-500 hover:text-white/50 border-x-zinc-950"'), [
    "1 #fb2c36ff",
    "18 #ffffff80",
    "32 #09090bff",
  ]);
  assert.deepEqual(found("const Color(0x80FF0000)"), ["6 #ff000080"]);
  for (const line of ["bg-primary", "text-red-550", "my-bg-red-500", "bg-red-500-soft", "bg-red-50000"])
    assert.deepEqual(found(line), [], line);
});

test("only a stylesheet's path is one", () => {
  assert.ok(isCss("a/globals.css") && isCss("b.SCSS"));
  assert.ok(!isCss("css.ts"));
});
