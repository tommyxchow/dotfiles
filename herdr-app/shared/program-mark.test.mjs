// Tests for program-mark.js. Run: node --test herdr-app/shared/program-mark.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { findAll, loadMod, style } from "../test/fake-host.mjs";
import { HQ_WEARS, THINGS } from "./worn.js";

const { hasMark, programMark } = await loadMod("../shared/program-mark.js"),
  { ANIMALS, RESTS } = await loadMod("../shared/animals.js"),
  { TRICKS } = await loadMod("tc-side/town-tricks.js");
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

const THEMES = ["tidy-dark", "tidy-light"].map((name) => {
  const { background, colors } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"));
  return { background, ...colors };
});
const boxes = (name) => {
  const source = readFileSync(new URL(name, drawings), "utf8");
  return [...source.matchAll(/<path fill="(#\w{6})" d="([^"]+)"/g)].flatMap(([, fill, d]) =>
    [...d.matchAll(/M(\d+) (\d+)H(\d+)V(\d+)H\1z/g)].map(([, ...at]) => [fill, ...at.map(Number)]),
  );
};
// The color at each of its cells of `px`, by "x y".
const cellsOf = (name, px) => {
  const cells = new Map();
  for (const [fill, x, y, right, foot] of boxes(name))
    for (let at = x; at < right; at += px)
      for (let down = y; down < foot; down += px) cells.set(`${at / px} ${down / px}`, fill);
  return cells;
};
const far = (a, b) =>
  Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)));

test("every animal has each of its drawings, all of whole boxes on its grid", () => {
  const poses = ["14", "calls", "ghost", "naps", "peeks", "stands", "stands-left", "steps", "steps-left"],
    of = (thing) => [
      ...poses,
      ...(RESTS.has(thing) ? ["rests"] : []),
      ...new Set((TRICKS[thing]?.goes ?? []).map((one) => [one].flat()[0])),
    ];
  assert.deepEqual(Object.keys(ANIMALS).sort(), THINGS.toSorted());
  assert.deepEqual(
    readdirSync(drawings)
      .filter((name) => /^animal-/.test(name))
      .sort(),
    THINGS.flatMap((thing) => [...new Set(of(thing))].map((pose) => `animal-${thing}-${pose}.svg`)).sort(),
  );
  for (const thing of THINGS)
    for (const pose of of(thing)) {
      const name = `animal-${thing}-${pose}.svg`,
        source = readFileSync(new URL(name, drawings), "utf8"),
        // The big ones have a thin edge around them, in a color of its own.
        edge = pose === "14" ? 0 : 1,
        [px, wide, tall] = edge ? [2, 36, 34] : [1, 14, 14],
        own = source.replace(/<path opacity="\.45" fill="#1d211c" d="[^"]+"\/>/, ""),
        all = boxes(name);
      assert.match(source, edge ? /viewBox="-1 -1 38 35"/ : /viewBox="0 0 14 14"/, name);
      assert.equal(own.length < source.length, Boolean(edge), name);
      assert.equal(all.length, own.match(/M/g).length, `${name}: nothing but boxes`);
      for (const [, x, y, right, foot] of all)
        assert.ok(
          x < right && right <= wide && y < foot && foot <= tall && [x, y, right, foot].every((n) => n % px === 0),
        );
      assert.ok(
        Math.max(...all.map(([, , , , foot]) => foot)) >= tall - (pose === "leaps" ? px : 0),
        `${name} stands on the ground`,
      );
      if (pose === "stands")
        assert.equal((tall - Math.min(...all.map(([, , y]) => y))) / px, ANIMALS[thing].tall, `${name}: its height`);
      if (pose.endsWith("-left")) {
        const other = cellsOf(name.replace("-left", ""), px),
          mirrored = [...cellsOf(name, px)].map(([at, fill]) => [
            at.replace(/^\d+/, (x) => String(17 - Number(x))),
            fill,
          ]);
        assert.deepEqual(new Map(mirrored.sort()), new Map([...other].sort()), `${name} is the other one, mirrored`);
      }
    }
});

// What tells one from another beside a name is its outline, so that may not get lost in the window.
test("beside a name an animal's outline shows on a dark and a light window, and no two animals look alike", () => {
  const all = THINGS.map((thing) => [thing, cellsOf(`animal-${thing}-14.svg`, 1)]);
  for (const [thing, cells] of all) {
    const edge = [...cells].filter(([at]) => {
      const [x, y] = at.split(" ").map(Number);
      return [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ].some((beside) => !cells.has(beside.join(" ")));
    });
    for (const { background } of THEMES) {
      const shows = edge.filter(([, fill]) => far(fill, background) > 60).length / edge.length;
      assert.ok(shows > 0.7, `${thing} on ${background}: ${shows}`);
    }
    for (const [other, its] of all) {
      if (other === thing) continue;
      const both = new Set([...cells.keys(), ...its.keys()]),
        same = [...both].filter((at) => cells.has(at) && its.has(at) && far(cells.get(at), its.get(at)) < 60);
      assert.ok(same.length / both.size < 0.55, `${thing} and ${other}: ${same.length / both.size}`);
    }
  }
});

test("so does every edge of HQ's cap", () => {
  const files = readdirSync(drawings).filter((name) => /-wears-/.test(name));
  assert.deepEqual(files, ["claude-wears-cap-14.svg", "claude-wears-cap.svg", "opencode-wears-cap-14.svg"]);
  for (const name of files) {
    const source = readFileSync(new URL(name, drawings), "utf8"),
      size = name.endsWith("-14.svg") ? 14 : 36; // HQ is only ever drawn that big.
    assert.match(source, new RegExp(`viewBox="0 0 ${size} ${size}"`), name);
    for (const [, d] of source.matchAll(/ d="([^"]+)"/g))
      assert.match(d, /^[MHVhvz\d -]+$/, `${name}: whole numbers and straight lines only`);
    assert.doesNotMatch(source, /transform|stroke/, name);
  }
});

test("beside words a session is its animal whatever it runs, HQ has its cap on, and one that's neither has its program's icon", () => {
  const art = (program, size) =>
    findAll(programMark(program, size, "#123456"), (n) => n.kind === "image" || n.kind === "svg").map((n) => n.arg);
  for (const icon of ["icons/claude.svg", "icons/opencode.svg", "icons/codex.svg", "icons/agent.svg", undefined]) {
    assert.deepEqual(art({ icon, wears: "wolf" }, 14), ["mods/tc-docs/animal-wolf-14.svg"], icon);
    assert.deepEqual(art({ icon, wears: "wolf" }, 28), ["mods/tc-docs/animal-wolf-14.svg"], icon);
    assert.ok(hasMark({ icon, wears: "wolf" }));
    assert.equal(hasMark({ icon, wears: null }), Boolean(icon));
  }
  for (const who of ["claude", "opencode"]) {
    const program = { icon: `icons/${who}.svg`, wears: HQ_WEARS };
    assert.deepEqual(art(program, 14), [`mods/tc-docs/${who}-14.svg`, `mods/tc-docs/${who}-wears-cap-14.svg`]);
    assert.deepEqual(art(program, 30), [`mods/tc-docs/${who}-30.svg`]);
    assert.deepEqual(art({ ...program, wears: null }, 14), [`mods/tc-docs/${who}-14.svg`]);
  }
});

test("no animal is in a status's color, or it would say one, and neither is HQ's cap", () => {
  const files = readdirSync(drawings).filter((name) => /-wears-|^animal-/.test(name));
  for (const { needs, wrong, finished, working } of THEMES)
    for (const name of files)
      for (const [fill, x, y, right, foot] of boxes(name))
        if ((right - x) * (foot - y) > 4)
          for (const [state, color] of Object.entries({ needs, wrong, finished, working }))
            assert.ok(far(fill, color) > 40, `${name}: ${fill} is ${far(fill, color).toFixed()} from ${state}`);
});
