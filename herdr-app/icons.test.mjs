import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadMod } from "./test/fake-host.mjs";
import { HERE, ICONS, INLINE, SCRIPTS, drawn, files, inside, isListed } from "./icons.mjs";

const cwd = fileURLToPath(new URL(".", import.meta.url));
const read = (file) => readFileSync(path.join(cwd, file), "utf8");
const nameOf = (file) => path.basename(file, ".svg");
// What isn't an icon: the logos and characters with what they wear, hold and work on, the lights, confetti, and marks that turn or glow.
const OTHER =
  /^tc-docs\/(claude|opencode|tool|bench|uses|light)-|^tc-docs\/(beak|feathers|lantern|\w+-hat)\.svg|^tc-side\/(confetti-|bead|ember|ring|step-light)/;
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

test("an icon with a second tone has the same lines at the same place, so nothing moves as it changes", async () => {
  const soft = /<path[^>]* opacity="0\.\d"\/>/;
  const { hereIcon } = await loadMod("../shared/look.js"),
    { PAGES } = await loadMod("../shared/pages.js"),
    { PANELS } = await loadMod("../shared/panel-tab.js");
  for (const { icon } of [...PAGES, ...PANELS])
    assert.ok(files().includes(hereIcon(icon).slice(5)), `no two-tone ${icon}: add it to HERE`);
  for (const name of Object.keys(HERE)) {
    const here = read(`mods/tc-docs/${name}-here.svg`);
    assert.match(here, soft, name);
    assert.equal(here.replace(soft, ""), read(`mods/tc-docs/${name}.svg`), name);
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
