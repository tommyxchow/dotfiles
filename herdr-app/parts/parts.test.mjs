// The page of parts names real things: every shared part that draws is on it, and the finder reads a marked photo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { focus_handle, host, loadMod, text, theme } from "../test/fake-host.mjs";
import { SAME, SCENES, boxesIn, colorOf } from "./same.mjs";

const at = (path) => new URL(path, import.meta.url);

test("what the page takes from a shared part is still there, since it opens blank without it", () => {
  const page = readFileSync(at("./tc-parts/main.js"), "utf8");
  const gone = [...page.matchAll(/^import \{([^}]+)\} from "\.\/shared\/(.+)";$/gm)].flatMap(([, names, file]) => {
    const part = readFileSync(at(`../shared/${file}`), "utf8");
    return names
      .split(",")
      .map((name) => name.trim().split(" as ")[0])
      .filter(Boolean)
      .filter(
        (name) =>
          !new RegExp(
            `^export (const ([^;]*[\\s,])?|class |(async )?function )${name}\\b|^export \\{[^}]*\\b${name}\\b`,
            "m",
          ).test(part),
      )
      .map((name) => `${name} in ${file}`);
  });
  assert.deepEqual(gone, []);
});

// All but "reading", which measures letters as only Herdr can.
test("the pages of parts draw", async () => {
  const { default: Parts } = await loadMod("../parts/tc-parts/main.js"),
    cx = { theme, notify() {}, spawn() {}, timer: { after() {} }, focus_handle },
    page = new Parts();
  page.init({}, cx);
  for (const [name, says] of [
    ["controls", /Icon button/],
    ["rows", /Check, and arrows/],
    ["boxes", /Its story/],
    ["tips", /A line and why/],
  ]) {
    page.page = name;
    assert.match(text(page.render(cx)), says);
  }
});

test("each thing to line up is in a scene there is", () => {
  for (const [what, places] of SAME)
    for (const [where, scene] of places) assert.ok(SCENES[scene], `${what}, ${where}: no scene ${scene}`);
});

test("a marked photo says where each thing is, also with one inside another", () => {
  const width = 8,
    height = 6,
    data = Buffer.alloc(width * height * 4, 20);
  const fill = (color, x, y, w, h) => {
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++)
        data.writeUInt32BE(parseInt(`${color.slice(1)}ff`, 16), ((y + dy) * width + x + dx) * 4);
  };
  fill(colorOf(0), 1, 1, 6, 4);
  fill(colorOf(1), 3, 2, 2, 2);
  assert.deepEqual(boxesIn({ width, height, data }, [colorOf(0), colorOf(1), colorOf(2)]), [
    [1, 1, 6, 4],
    [3, 2, 2, 2],
    null,
  ]);
});
