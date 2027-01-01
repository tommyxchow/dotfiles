import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadMod } from "./test/fake-host.mjs";
import { ICONS, INLINE, SCRIPTS, drawn, files, inside, isListed, inkTable } from "./icons.mjs";

const cwd = fileURLToPath(new URL(".", import.meta.url));
const read = (file) => readFileSync(path.join(cwd, file), "utf8");
const nameOf = (file) => path.basename(file, ".svg");
// What isn't an icon: the logos and characters with what they wear, hold and work on, the lights, confetti, marks that turn or glow, and what
// turns behind the hills and who stands on them, and the agents' land on Home (draw-sky.mjs).
const OTHER =
  /^tc-docs\/(animal|claude|opencode|tool|bench|uses|light|steps)-|^tc-docs\/(beak|feathers|lantern|\w+-hat)\.svg|^tc-side\/(confetti-|bead|ember|ring|turns-|at-work-|hills-)/;
const HOW = "Give it a line in ICONS in icons.mjs, then run `node herdr-app/icons.mjs <mod>/<name>.svg`";

test("every icon file is in the list, and is the drawing the list has for its name", async () => {
  const seen = new Map();
  for (const file of files()) {
    const name = nameOf(file),
      svg = read(`mods/${file}`);
    if (OTHER.test(file)) continue;
    assert.ok(isListed(name), `${file} isn't in the icon set's list. ${HOW}`);
    assert.match(
      svg,
      /^<svg [^>]*viewBox="[-\d]+ [-\d]+ \d+ \d+" fill="currentColor"><path /,
      `${file} isn't from the set. ${HOW}`,
    );
    assert.equal(svg, seen.get(name) ?? svg, `${file} is drawn another way than its namesake`);
    seen.set(name, svg);
    if (ICONS[name]?.draws) assert.equal(svg, await drawn(name), `${file} is older than icons.mjs. Run it`);
  }
});

// A path that names no file draws nothing and says nothing.
test("our panels draw icons from our own folders, and each one they name is there", () => {
  const there = new Set(files().map((file) => `mods/${file}`));
  for (const file of globSync(["mods/*/*.js", "shared/*.js", "parts/tc-parts/*.js"], { cwd })) {
    // A folder kept in a constant is written out, as in `${SIDE}globe.svg`.
    const text = read(file),
      folders = new Map(
        [...text.matchAll(/\b([A-Z_]+) = "(mods\/tc-[a-z]+)\/?"/g)].map(([, name, folder]) => [name, folder]),
      );
    const code = text.replace(/\$\{([A-Z_]+)\}\/?/g, (as, name) => (folders.has(name) ? `${folders.get(name)}/` : as));
    assert.doesNotMatch(
      code,
      /mods\/(workspace-chrome|pane|files|tabs|changes)\b/,
      `${file} draws one of Herdr's own icons, which are another set. Use the one in mods/tc-docs. ${HOW}`,
    );
    for (const [icon] of code.matchAll(/mods\/tc-[a-z]+\/[a-z0-9-]+\.svg/g))
      assert.ok(there.has(icon), `${file} draws ${icon}`);
  }
});

test("the icons in our own scripts are the set's too", () => {
  for (const file of SCRIPTS) {
    const all = [...readFileSync(file, "utf8").matchAll(INLINE)];
    assert.ok(all.length > 5, file);
    for (const [text, was, quoted, marked, after] of all) {
      const name = quoted ?? marked,
        [there] = files().filter((one) => nameOf(one) === name);
      assert.ok(isListed(name), `${file}: ${name}`);
      if (there)
        assert.equal(
          was ?? after,
          inside(read(`mods/${there}`)),
          `${file} has an older ${name}. Run icons.mjs: ${text.slice(0, 40)}`,
        );
    }
  }
});

test("where each drawing's ink is, which the lines go by, is worked out from the drawings as they are", async () => {
  const text = readFileSync(new URL("shared/ink.js", import.meta.url), "utf8"),
    rows = [.../DRAWN = \{\n([\s\S]*?)\};/.exec(text)[1].matchAll(/^ {2}"?([\w-]+)"?: \[([^\]]+)\],$/gm)],
    has = Object.fromEntries(rows.map(([, name, sides]) => [name, sides.split(", ").map(Number)]));
  assert.deepEqual(has, inkTable(), "run node icons.mjs ink");
});
