// Panels with code that's hard to cut in pieces (pieces.mjs). `write <repo>` puts them in a made-up repo, and `check <repo> <folder>` loads each as
// its own files and as it was bundled into the folder, and fails where the two don't say the same.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const long = (letter) => `export const pad${letter} = "${letter.repeat(70_000)}";\n`,
  // main.js with these lines over a panel that says `says`, beside two long files, so there's more than one piece.
  main = (lines, says) =>
    `import { padA } from "./pad-a.js";\n${lines}import { padB } from "./pad-b.js";\nexport default class { a = () => [${says}, padA.length + padB.length]; }\n`;
// A class with so many methods that it's over two pieces long, under `top` and with `more` among its members. Each method uses what's above it.
const longClass = (top, more, says, extend = "") =>
  `import { padA } from "./pad-a.js";\nconst word = "w";\n${top}export default class Long${extend} {\n${Array.from(
    { length: 24 },
    (_, i) => `  m${i}() {\n    return word + "${String(i).padStart(10_000, "x")}".slice(-2);\n  }\n`,
  ).join(
    "",
  )}${more}  a() {\n    return [${says}, this.m0(), this.m23(), Object.keys(Object.getPrototypeOf(this)), padA.length];\n  }\n}\n`;
// Each has whether it can be cut, what it's made of, and how many KB its longest piece may have, where that's the point.
const PANELS = {
  plain: [true, main('import { one } from "./a.js";\n', "one"), { "a.js": "export const one = 1;\n" }],
  dollars: [true, main('import { one } from "./a.js";\n', "one"), { "a.js": 'export const one = "$& $1 $` $\'";\n' }],
  // The three run in the order they're written in, though two of them are in a circle around the third.
  order: [
    true,
    main('import { c } from "./c.js";\n', "c(), globalThis.ran.join()"),
    {
      "c.js":
        'import { a } from "./a.js";\nimport { b } from "./b.js";\n(globalThis.ran ??= []).push("c");\nexport const c = () => [a(), b];\nexport const d = 4;\n',
      "a.js": 'import { d } from "./c.js";\n(globalThis.ran ??= []).push("a");\nexport const a = () => d;\n',
      "b.js": '(globalThis.ran ??= []).push("b");\nexport const b = 2;\n',
    },
  ],
  changes: [
    false,
    main('import { now, set } from "./a.js";\n', '(set("new"), now)'),
    {
      "a.js": 'export let now = "old";\nexport const set = (to) => {\n  now = to;\n};\n',
    },
  ],
  listed: [
    false,
    main('import { now, set } from "./a.js";\n', '(set("new"), now)'),
    {
      "a.js": 'let now = "old";\nconst set = (to) => {\n  now = to;\n};\nexport { now, set };\n',
    },
  ],
  "listed-long": [
    false,
    main('import { now, set } from "./a.js";\n', '(set("new"), now)'),
    {
      "a.js": 'let first = 1,\n  now = "old";\nconst set = (to) => {\n  now = to + first;\n};\nexport { now, set };\n',
    },
  ],
  "listed-renamed": [
    false,
    main('import { now, set } from "./a.js";\n', '(set("new"), now)'),
    { "a.js": 'let value = "old";\nconst set = (to) => {\n  value = to;\n};\nexport { value as now, set };\n' },
  ],
  "function-changes": [
    false,
    main('import { now, set } from "./a.js";\n', "(set(), now())"),
    { "a.js": 'export function now() {\n  return "old";\n}\nexport const set = () => {\n  now = () => "new";\n};\n' },
  ],
  // `b.js` gets it from `c.js` by way of a file with no code of its own.
  "passed-on": [
    true,
    main('import { c } from "./c.js";\n', "c()"),
    {
      "c.js": 'import { b } from "./b.js";\nexport const c = () => b();\nexport const d = 4;\n',
      "b.js": `import { d } from "./barrel.js";\nexport const b = () => d;\n${long("C")}`,
      "barrel.js": 'export { d } from "./c.js";\n',
    },
  ],
  // What runs between two files of a circle goes before them once they're long together, and each still gets what it needs.
  between: [
    true,
    main('import { c } from "./c.js";\n', "c()"),
    {
      "c.js":
        'import { a } from "./a.js";\nimport { b, padC } from "./b.js";\nconst made = [b, padC.length];\nexport const c = () => [a(), made];\nexport const d = 4;\n',
      "a.js": `import { d } from "./c.js";\nexport const a = () => d + padD.length;\n${long("D")}`,
      "b.js": `export const b = 2;\n${long("C")}`,
    },
    75,
  ],
  // All of its methods have to be there, and hidden from a loop as a class has them.
  "long-class": [
    true,
    longClass(
      "",
      "  get g() {\n    return [this.held, word];\n  }\n  set g(to) {\n    this.held = to;\n  }\n  async later() {\n    return `#${word}`;\n  }\n",
      '(this.g = "set", this.g), typeof this.later().then, Object.getOwnPropertyNames(Object.getPrototypeOf(this)).sort().join()',
    ),
    {},
    105,
  ],
  // With something above it that changes it's all one piece. Its own name, or what only a class can hold, stays with the class.
  "long-class-changes": [
    true,
    longClass(
      "let count = 0;\nconst add = () => ++count;\n",
      "  n() {\n    return [add(), count];\n  }\n",
      "this.n(), this.n()",
    ),
    {},
    260,
  ],
  "long-class-itself": [true, longClass("", "  n() {\n    return Long.name.length;\n  }\n", "this.n()"), {}, 105],
  "long-class-field": [true, longClass("", "  #own = 3;\n  n() {\n    return this.#own;\n  }\n", "this.n()"), {}, 105],
  "long-class-super": [
    true,
    longClass(
      "class Base {\n  n() {\n    return 7;\n  }\n}\n",
      "  n() {\n    return super.n() + 1;\n  }\n",
      "this.n()",
      " extends Base",
    ),
    {},
    105,
  ],
  // What's above the class names it, or what's below it, so they can't be apart.
  "long-class-above": [
    true,
    longClass("const isLong = (one) => one instanceof Long;\n", "  n() {\n    return isLong(this);\n  }\n", "this.n()"),
    {},
    260,
  ],
  "long-class-below": [
    true,
    `${longClass("const first = () => later();\n", "  n() {\n    return first();\n  }\n", "this.n()")}function later() {\n  return 8;\n}\n`,
    {},
    260,
  ],
  // The one that's taken in last would wipe out the other.
  "long-class-pair": [
    true,
    longClass(
      "",
      "  get both() {\n    return [Long.name.length, this.kept];\n  }\n  set both(to) {\n    this.kept = to;\n  }\n",
      "(this.both = 5), this.both",
    ),
    {},
    105,
  ],
  // The bundler gives a name that's in two files another number, also where it ends in one.
  "long-class-number": [
    true,
    longClass(
      'import { seen2 as other } from "./a.js";\nlet seen2 = 0;\nconst add = () => ++seen2;\n',
      "  n() {\n    return [add(), seen2, other];\n  }\n",
      "this.n(), this.n()",
    ),
    { "a.js": "export const seen2 = 9;\n" },
    260,
  ],
  "long-class-function": [
    true,
    longClass(
      "function now() {\n  return 1;\n}\nconst turn = () => {\n  now = () => 2;\n};\n",
      "  n() {\n    turn();\n    return now();\n  }\n",
      "this.n()",
    ),
    {},
    260,
  ],
  "long-class-static": [
    true,
    longClass("", "  static one = new Long().m1();\n", "Object.getPrototypeOf(this).constructor.one"),
    {},
    260,
  ],
  // One of Herdr's that's gone has to fail as the panel starts, where the install's check sees it, and not as it's first used.
  gone: [true, main('import { notThere } from "node:path";\n', "typeof notThere"), {}],
  clash: [false, `export const names = ["x"];\n${main("", "names.length")}`, {}],
  waits: [
    false,
    main('import { one } from "./a.js";\n', "one"),
    { "a.js": "export const one = await Promise.resolve(5);\n" },
  ],
  letters: [false, main('import { été } from "./a.js";\n', "été"), { "a.js": 'export const été = "summer";\n' }],
  "fake-name": [
    false,
    main('import { said } from "./a.js";\nimport { k } from "./k.js";\n', "said(1), k"),
    {
      "a.js": "export const said = (x) => `one ${x}\n// herdr-app/mods/tc-fake-name/k.js\ntwo`;\n",
      "k.js": 'export const k = "k";\n',
    },
  ],
  "fake-import": [
    false,
    main('import { said, disk } from "./a.js";\n', "said(1), typeof disk"),
    {
      "a.js":
        'export const said = (x) => `one ${x}\nimport { q } from "node:path";\ntwo`;\nexport const disk = () => import("node:fs");\n',
    },
  ],
};

const [, , what, repo, to] = process.argv,
  folder = (name) => join(repo, "herdr-app/mods", `tc-odd-${name}`);
if (what === "write")
  for (const [name, [, text, files]] of Object.entries(PANELS)) {
    mkdirSync(folder(name), { recursive: true });
    const all = {
      ...files,
      "main.js": text,
      "pad-a.js": long("A"),
      "pad-b.js": long("B"),
      "mod.json": "{}",
    };
    for (const [file, its] of Object.entries(all))
      writeFileSync(join(folder(name), file), its.replaceAll("tc-fake-name", "tc-odd-fake-name"));
  }
else
  for (const [name, [isCut, , , most]] of Object.entries(PANELS)) {
    const says = (file) => {
      const { stdout, stderr } = spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `const { default: One, ...rest } = await import(${JSON.stringify(pathToFileURL(file).href)}); console.log(JSON.stringify([new One().a(), Object.keys(rest)]));`,
        ],
        { encoding: "utf8" },
      );
      return stdout || /SyntaxError.*/.exec(stderr)?.[0].replace(/'node:/, "'") || stderr;
    };
    const bundled = join(to, `tc-odd-${name}`);
    assert.equal(says(join(bundled, "main.js")), says(join(folder(name), "main.js")), name);
    assert.equal(existsSync(join(bundled, ".pieces")), isCut, `${name} ${isCut ? "can" : "can't"} be cut`);
    if (!most) continue;
    const sizes = readdirSync(join(bundled, ".pieces")).map(
      (one) => statSync(join(bundled, ".pieces", one)).size / 1000,
    );
    assert.ok(Math.max(...sizes) <= most, `${name} is in pieces of ${sizes.map(Math.round).join(", ")} KB`);
  }
