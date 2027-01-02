// A panel is packed in one file before it's installed (bundle-mods.mjs), where two functions can't have one name. So `agents` of Home became `agents2`
// there, and all that looked for "agents" by `agents.name` found nothing in the real window, while every test and every private window had it.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const here = import.meta.dirname;
const files = [...readdirSync(join(here, "mods")), ""].flatMap((mod) => {
  const dir = mod ? join(here, "mods", mod) : join(here, "shared");
  return readdirSync(dir)
    .filter((name) => name.endsWith(".js"))
    .map((name) => ({ path: join(dir, name), code: readFileSync(join(dir, name), "utf8").replace(/\/\/.*$/gm, "") }));
});
const FUNCTION = /^export (?:async )?function\*? (\w+)|^export const (\w+) = (?:async )?(?:\([^;]*?\)|\w+) =>/gm;

test("nothing in a panel goes by the name of a function, since packing it renames some", () => {
  const made = new Set(files.flatMap(({ code }) => [...code.matchAll(FUNCTION)].map(([, one, two]) => one ?? two)));
  assert.ok(made.has("needs") && made.size > 500, "it still finds the functions");
  const wrong = files.flatMap(({ path, code }) => {
    const own = [...code.matchAll(/^import \{([^}]*)\}/gm)]
      .flatMap(([, list]) => list.split(",").map((name) => name.trim().split(" as ")))
      .filter(([name]) => made.has(name))
      .map((names) => names.at(-1))
      .filter((name) => !new RegExp(`(?:const|let|\\() ?${name}\\b`).test(code)); // Where it's also something else there.
    return own
      .filter((name) => new RegExp(`(?<![.\\w$])${name}\\.name\\b`).test(code))
      .map((name) => `${path}: ${name}.name`);
  });
  assert.deepEqual(wrong, [], "give each its name in a list, as PARTS in home-page.js does");
});
