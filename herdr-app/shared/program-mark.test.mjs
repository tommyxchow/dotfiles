// Tests for program-mark.js. Run: node --test herdr-app/shared/program-mark.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { findAll, loadMod, style } from "../test/fake-host.mjs";
import { cellsOf as cellsFrom } from "../animal-cells.mjs";
import { BITS, TURN, loopFiles, loopOf, picturesOf } from "../animal-loops.mjs";
import { rowFiles } from "../animal-rows.mjs";
import { stateFiles, statesOf } from "../animal-states.mjs";
import { HQ_ANIMAL, LOOKS } from "./agent-animals.js";

const { hasMark, programMark } = await loadMod("../shared/program-mark.js"),
  { ANIMALS, headAt } = await loadMod("../shared/animals.js"),
  { MOVES, drawingsOf, stillOf } = await loadMod("../shared/animal-moves.js");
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

const IN_THE_AIR = new Set(["busy", "glides", "soars", "dips"].map((pose) => `eagle-${pose}`));
test("every animal has each of its drawings, all of whole boxes on its grid", () => {
  const poses = ["14", "busy", "ghost", "naps", "peeks", "stands", ...STATES],
    of = (thing) => [...new Set([...poses, ...drawingsOf(MOVES[thing])])];
  assert.deepEqual(Object.keys(ANIMALS).sort(), LOOKS.toSorted());
  assert.deepEqual(Object.keys(MOVES).sort(), [...LOOKS, HQ_ANIMAL].sort());
  assert.deepEqual(
    readdirSync(drawings)
      .filter((name) => /^animal-(?!dragon)/.test(name))
      .sort(),
    LOOKS.flatMap((thing) => of(thing).map((pose) => `animal-${thing}-${pose}.svg`)).sort(),
  );
  for (const thing of LOOKS)
    for (const pose of of(thing)) {
      const name = `animal-${thing}-${pose}.svg`,
        source = readFileSync(new URL(name, drawings), "utf8"),
        [px, wide, tall] = pose === "14" ? [1, 14, 14] : [2, 36, 34],
        // Each has a thin edge around it, in a color of its own, or a pale one would be lost on a light window and on a button.
        own = source.replace(/<path opacity="\.45" fill="#1d211c" d="[^"]+"\/>/, ""),
        all = boxes(name);
      assert.match(source, px === 2 ? /viewBox="-2 -2 40 36"/ : /viewBox="-1 -1 16 16"/, name);
      assert.ok(own.length < source.length, name);
      assert.equal(all.length, own.match(/M/g).length, `${name}: nothing but boxes`);
      for (const [, x, y, right, foot] of all)
        assert.ok(
          x < right && right <= wide && y < foot && foot <= tall && [x, y, right, foot].every((n) => n % px === 0),
        );
      const low = Math.max(...all.map(([, , , , foot]) => foot));
      // One in the air has a gap under it, which is what says at 14 pixels that it flies.
      if (px === 2 && IN_THE_AIR.has(`${thing}-${pose}`)) assert.ok(tall - low >= 4, `${name} is off the ground`);
      else assert.ok(low >= tall, `${name} stands on the ground`);
      const high = (tall - Math.min(...all.map(([, , y]) => y))) / px,
        { tall: stands, works = stands } = ANIMALS[thing];
      if (pose === "stands") assert.equal(high, stands, `${name}: its height`);
      if (pose === stillOf(thing))
        assert.ok(works > stands ? high === works : high <= stands, `${name}: its height at work, ${high}`);
      if (["peeks", "naps"].includes(pose)) assert.ok(high <= 15, `${name} is no taller than one at work`);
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

const STATES = ["sits", "rests", "stuck", "faces", "waving"];
const PALE = new Set(["eskimo", "whitecat"]);
test("an animal's drawings are those its rows make, and its loop at work too", () => {
  for (const { name, its, mod = "tc-docs" } of [...rowFiles(), ...stateFiles(), ...loopFiles()])
    assert.equal(
      readFileSync(new URL(`../${mod}/${name}`, drawings), "utf8").replaceAll("\r\n", "\n"),
      its,
      `${name}: run node herdr-app/draw-sky.mjs`,
    );
});

test("a still picture tells how its agent is by the outline alone, and asleep or done it's lower than it waits", () => {
  const key = (cells) => JSON.stringify(cells.map((row) => row.map(Boolean))), // Its outline, which is all there is in the corner of an eye.
    topOf = (cells) => cells.findIndex((row) => row.some(Boolean));
  for (const thing of LOOKS) {
    const { sits, rests, stuck, faces } = statesOf(thing),
      naps = cellsFrom(thing, "naps"),
      works = picturesOf(thing)[0];
    assert.equal(new Set([sits, rests, stuck, faces, naps, works].map(key)).size, 6, thing);
    assert.ok(topOf(rests) > topOf(sits) && topOf(naps) > topOf(rests), `${thing} lies lower than it sits`);
  }
});

// Each bit is two boxes more for Herdr to lay out and one to turn, twelve times over on a full day.
test("what an animal goes on with at work is the same pictures again as a still drawing and a few bits over it", () => {
  for (const thing of LOOKS) {
    const pictures = picturesOf(thing),
      { still, bits } = loopOf(thing);
    assert.equal(pictures.length, TURN, `${thing}: a whole turn`);
    assert.ok(bits.length <= BITS, `${thing}: ${bits.length} bits`);
    for (const [step, picture] of pictures.entries()) {
      const shown = still.map((row) => [...row]);
      for (const [x, y, wide, tall, color, when, from] of bits)
        if (when[(step - from + TURN) % TURN] === "1")
          for (let j = y; j < y + tall; j++) for (let i = x; i < x + wide; i++) shown[j][i] = color;
      assert.deepEqual(shown, picture, `${thing} at step ${step}`);
    }
    for (const { needs, wrong, finished, working } of THEMES)
      for (const [, , wide, tall, color] of bits)
        if (wide * tall > 1)
          for (const state of [needs, wrong, finished, working])
            assert.ok(far(color, state) > 40, `${thing}: ${color}`);
  }
});

// What tells one from another beside a name is its outline, so that may not get lost in the window.
test("beside a name an animal's outline shows on a dark and a light window, and no two animals look alike", () => {
  const all = LOOKS.map((thing) => [thing, cellsOf(`animal-${thing}-14.svg`, 1)]);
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
      // A white coat is lost in a light window, so there it's the thin dark edge around it that shows.
      const isPale = PALE.has(thing) && far("#ffffff", background) < 60,
        rim = `#${[1, 3, 5]
          .map((i) =>
            Math.round(
              parseInt(background.slice(i, i + 2), 16) * 0.55 + parseInt("#1d211c".slice(i, i + 2), 16) * 0.45,
            ).toString(16),
          )
          .map((part) => part.padStart(2, "0"))
          .join("")}`,
        shows = isPale
          ? Number(far(rim, background) > 60)
          : edge.filter(([, fill]) => far(fill, background) > 60).length / edge.length;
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

test("HQ's dragon is all of whole boxes too, has a wave along its body, and shows beside a name on a dark and a light window", () => {
  const files = readdirSync(drawings).filter((name) => /^animal-dragon-/.test(name));
  assert.deepEqual(
    files.sort(),
    [...new Set(["14", "14-blinks", "ghost", ...drawingsOf(MOVES.dragon), "stands"])]
      .map((pose) => `animal-dragon-${pose}.svg`)
      .sort(),
  );
  for (const name of files) {
    const source = readFileSync(new URL(name, drawings), "utf8"),
      [box, px] = /-14[.-]/.test(name) ? ["-1 -1 16 16", 1] : ["-2 -2 52 40", 2];
    assert.ok(source.includes(`viewBox="${box}"`), name);
    assert.match(source, /<path opacity="\.45"/, name);
    for (const [, ...at] of boxes(name))
      assert.ok(
        at.every((n) => n % px === 0),
        name,
      );
  }
  const small = [...cellsOf("animal-dragon-14.svg", 1).values()];
  for (const { background } of THEMES)
    assert.ok(small.filter((fill) => far(fill, background) > 60).length / small.length > 0.7, background);
});

test("beside words a session is its animal whatever it runs, HQ its dragon, and one that's neither has its program's icon", () => {
  const art = (program, size) =>
    findAll(programMark(program, size, "#123456"), (n) => n.kind === "image" || n.kind === "svg").map((n) => n.arg);
  for (const icon of ["icons/claude.svg", "icons/opencode.svg", "icons/codex.svg", "icons/agent.svg", undefined]) {
    assert.deepEqual(art({ icon, animal: "wolf" }, 14), ["mods/tc-docs/animal-wolf-14.svg"], icon);
    assert.deepEqual(art({ icon, animal: "wolf" }, 28), ["mods/tc-docs/animal-wolf-14.svg"], icon);
    assert.ok(hasMark({ icon, animal: "wolf" }));
    assert.equal(hasMark({ icon, animal: null }), Boolean(icon));
  }
  for (const who of ["claude", "opencode"]) {
    const program = { icon: `icons/${who}.svg`, animal: HQ_ANIMAL };
    assert.deepEqual(art(program, 14), ["mods/tc-docs/animal-dragon-14.svg"]);
    assert.ok(hasMark({ animal: HQ_ANIMAL }));
    assert.deepEqual(art(program, 30), [`mods/tc-docs/${who}-30.svg`]);
    assert.deepEqual(art({ ...program, animal: null }, 14), [`mods/tc-docs/${who}-14.svg`]);
  }
});

test("where a day's hat sits is on its head in every drawing", () => {
  const off = [];
  for (const name of readdirSync(drawings)) {
    const [, thing, pose] = /^animal-([a-z]+)-([a-z-]+)\.svg$/.exec(name) ?? [];
    if (!LOOKS.includes(thing) || pose === "ghost") continue;
    const at = headAt(thing, pose),
      cells = cellsOf(name, 2);
    if (!at) continue;
    // From px of its square back to its cells.
    const [x, y] = [(at.x + 3) / 2, 17 - (25 - at.y) / 2],
      has = (down) => [Math.floor(x), Math.ceil(x) - 1].some((on) => cells.has(`${on} ${Math.floor(y) + down}`));
    if (!has(0) && !has(1)) off.push(`${thing}-${pose}`);
  }
  assert.deepEqual(off, []);
});

test("one asleep has its eyes shut and one that peeks has them open", () => {
  const eyes = (thing, pose) => [...cellsOf(`animal-${thing}-${pose}.svg`, 2)];
  for (const thing of LOOKS) {
    const naps = new Map(eyes(thing, "naps")),
      opened = eyes(thing, "peeks").filter(([at, fill]) => naps.get(at) !== fill);
    assert.ok(
      opened.some(([place]) => naps.has(place) && far(naps.get(place), "#2a2726") > 40),
      thing,
    );
  }
});

test("no animal is in a status's color, or it would say one, and neither is HQ", () => {
  const files = readdirSync(drawings).filter((name) => /^animal-/.test(name));
  for (const { needs, wrong, finished, working } of THEMES)
    for (const name of files)
      for (const [fill, x, y, right, foot] of boxes(name))
        if ((right - x) * (foot - y) > 4)
          for (const [state, color] of Object.entries({ needs, wrong, finished, working }))
            assert.ok(far(fill, color) > 40, `${name}: ${fill} is ${far(fill, color).toFixed()} from ${state}`);
});
