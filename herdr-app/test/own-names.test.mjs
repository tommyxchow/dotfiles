// A value a panel keeps under the name of one of its own functions takes that function's place, and the next draw that calls it
// fails for good: "This view could not be re-rendered; not a function". Docs did that once a doc was pressed while its list loaded.
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The code is formatted, so a class's own functions are what's two spaces in and opens a brace or a list of arguments.
// A `static` one is the class's own, and what's set through a `set` is meant to be.
const FUNCTION = /^ {2}(?:async |\*)*([\w$]+)\((?:.*\{\}?)?$/gm,
  KEPT = /\bthis\.([\w$]+)\s*(?:=(?![=>])|\?\?=|\|\|=|&&=|[-+]=|\+\+|--)|^ {2}([\w$]+)(?: =(?: .*)?|;)$/gm,
  GIVEN = /\bObject\.assign\(this, \{([^}]*)\}/g;
const clashes = (code) =>
  [...code.matchAll(/^(?:export (?:default )?)?class .*\{$/gm)].flatMap(({ index }) => {
    const own = code.slice(index, code.indexOf("\n}\n", index)),
      functions = new Set([...own.matchAll(FUNCTION)].map(([, name]) => name));
    return [
      ...[...own.matchAll(KEPT)].map(([, set, field]) => set ?? field),
      ...[...own.matchAll(GIVEN)].flatMap(([, given]) =>
        [...given.matchAll(/(?:^|,)\s*([\w$]+)\s*(?=[:,]|$)/g)].map(([, name]) => name),
      ),
    ].filter((name) => functions.has(name));
  });

test("no panel keeps a value under the name of one of its own functions", () => {
  const has = (line, method = "waited() {}") => clashes(`class A {\n  ${method}\n  ${line}\n}\n`);
  for (const line of [
    "  this.waited = 1;",
    "  this.waited ??= 1;",
    "waited = null;",
    "waited =",
    "  Object.assign(this, { at, waited: 1 });",
  ])
    assert.deepEqual(has(line), ["waited"], line);
  assert.deepEqual(has("  this.waited = 1;", "async waited(was) {"), ["waited"]);
  for (const line of [
    "  this.waits = was === this.waited;",
    "  Object.assign(this, { at: this.waited });",
    "  other.waited = 1;",
  ])
    assert.deepEqual(has(line), [], line);
  for (const method of ["set waited(to) {", "static waited() {"])
    assert.deepEqual(has("  this.waited = 1;", method), [], method);
  const here = fileURLToPath(new URL("..", import.meta.url)),
    files = globSync("{mods,shared}/**/*.js", { cwd: here });
  assert.ok(files.length > 100);
  assert.deepEqual(
    files.flatMap((file) =>
      clashes(readFileSync(`${here}/${file}`, "utf8").replaceAll("\r\n", "\n")).map((name) => `${file}: ${name}`),
    ),
    [],
  );
});
