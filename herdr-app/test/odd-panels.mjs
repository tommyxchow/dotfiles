// Panels with code that's hard to cut in pieces (pieces.mjs). `write <repo>` puts them in a made-up repo, and `check <repo> <folder>` loads each as
// its own files and as it was bundled into the folder, and fails where the two don't say the same.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const long = (letter) => `export const pad${letter} = "${letter.repeat(70_000)}";\n`,
  // main.js with these lines over a panel that says `says`, beside two long files, so there's more than one piece.
  main = (lines, says) =>
    `import { padA } from "./pad-a.js";\n${lines}import { padB } from "./pad-b.js";\nexport default class { a = () => [${says}, padA.length + padB.length]; }\n`;
// Each has whether it can be cut.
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
  for (const [name, [isCut]] of Object.entries(PANELS)) {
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
  }
