// Herdr's guide names what's there: every file, page and heading that docs/herdr-ui.md, the list in docs/mods.md, a page of herdr-app/guide
// or a note in the code sends someone to.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, globSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const REPO = path.join(import.meta.dirname, "..");
const HERE = { cwd: REPO, exclude: (name) => /(^|[\\/])(node_modules|types)$/.test(name) };
const named = (found) => found.map((file) => file.replaceAll("\\", "/"));
const read = (file) => readFileSync(path.join(REPO, file), "utf8");
const headings = (file) => new Set([...read(file).matchAll(/^#{1,6} (.+)$/gm)].map(([, name]) => name.trim()));

const START = "docs/herdr-ui.md",
  LIST = "docs/mods.md",
  // Each pattern stands in its globSync, since that's where covering.mjs looks for what a test reads.
  parts = named(globSync(["herdr-app/guide/*.md"], HERE)),
  guide = [START, LIST, ...parts],
  // What the guide can name. A file that goes from any of these is noticed here.
  files = named(
    globSync(["herdr-app/**/*", "bin/*", "docs/*.md", ".claude/**/*.md", ".github/*", "plugins/**/*"], HERE),
  ),
  code = named(
    globSync(
      ["herdr-app/**/*.js", "herdr-app/**/*.mjs", "herdr-app/**/*.sh", "herdr-app/**/*.json", "herdr-app/**/*.ts"],
      HERE,
    ),
  ),
  docs = named(globSync(["*.md", "docs/*.md", ".claude/references/*.md", "plugins/**/*.md"], HERE));
// Files that are on a computer and not in this repo, or that somebody else makes.
const ELSEWHERE = new Set(
  (
    "./install.sh ./shared/frame.js herdr-app/custom.js frame/palette/main.js card.json keys.json week.json month.json week-things.json " +
    "month-things.json read-first.md docs-read.json gpui-kit.d.ts herdr.d.ts .mcp.json"
  ).split(" "),
);
const NAMED = /^((?:[\w.-]+\/)*[\w.-]+\.(?:m?js|sh|ts|json|ps1|jscript|md|svg|png|webp))$/;

// Each `file` in it by itself in backticks, so not one with a star, or in a command.
const namedIn = (text) => [...text.matchAll(/`([^`\n]+)`/g)].map(([, name]) => name).filter((name) => NAMED.test(name));
// And each file of this repo in a command there, like the test it says to run. `git log -- <file>` is for one that went.
const inCommands = (text) =>
  [...text.matchAll(/`(?!git log )([^`\n]+)`/g)]
    .flatMap(([, said]) => said.split(/[\s"'=]+/))
    .filter((name) => /^(?:\.github|\.claude|bin|docs|herdr-app|plugins)\//.test(name) && NAMED.test(name));
const isThere = (name) => ELSEWHERE.has(name) || files.some((file) => `/${file}`.endsWith(`/${name}`));
// `page.md`, "Heading", more than one after a page too.
const partsNamed = (text) =>
  [...text.matchAll(/`((?:[\w.-]+\/)*[\w-]+\.md)`((?:,(?: and)? "[^"\n]+")+)/g)].flatMap(([, page, names]) =>
    [...names.matchAll(/"([^"]+)"/g)].map(([, name]) => [page, name]),
  );
// A page named without its folder is a page of the guide when the guide names it, else the one beside whoever does.
const pageOf = (name, from) => {
  const beside = `${path.posix.dirname(from)}/${name}`;
  if (!guide.includes(from) && docs.includes(beside)) return beside;
  return [...parts, ...docs, START, LIST].find((file) => `/${file}`.endsWith(`/${name}`));
};

test("every file the guide names is there", () => {
  for (const page of guide)
    assert.deepEqual(
      namedIn(read(page)).filter((name) => !isThere(name)),
      [],
      `${page} names a file that's gone`,
    );
});

test("every file in a command the guide gives is there", () => {
  for (const page of guide)
    assert.deepEqual(
      inCommands(read(page)).filter((name) => !isThere(name)),
      [],
      `${page} has a command with a file that's gone`,
    );
});

// zsh stops at a star outside quotes before the command runs, which looks like nothing was found.
test("no command on the start page has a star outside quotes", () => {
  const commands = [...read(START).matchAll(/`([^`\n]+ [^`\n]+)`/g)].map(([, said]) => said);
  assert.ok(commands.length > 10);
  assert.deepEqual(
    commands.filter((said) => said.replace(/"[^"]*"|'[^']*'/g, "").includes("*")),
    [],
  );
});

test("a page named without its folder is the one beside whoever names it", () => {
  assert.equal(pageOf("docs.md", ".claude/references/plan.md"), ".claude/references/docs.md");
  assert.equal(pageOf("docs.md", START), "herdr-app/guide/docs.md");
  assert.equal(pageOf("docs.md", "herdr-app/guide/home.md"), "herdr-app/guide/docs.md");
});

// .github/covering.mjs picks the tests a change needs, by the patterns above as they're written.
test("a change to a page, or to a file or doc one names, runs these tests", () => {
  for (const changed of [
    START,
    LIST,
    parts[0],
    "herdr-app/mods/tc-side/top.js",
    "docs/design-picks.md",
    "bin/leak-check.mjs",
  ])
    assert.match(
      execFileSync(process.execPath, [".github/covering.mjs"], { cwd: REPO, input: changed, encoding: "utf8" }),
      /^herdr-app\/guide\.test\.mjs$/m,
      `${changed} doesn't run them`,
    );
});

test("every line of the map names what draws it and a part of the guide, and all of it is there", () => {
  const rows = [...read(START).matchAll(/^\| (?!---)(.+) \| (.+) \| (.+) \|$/gm)].slice(1);
  assert.ok(rows.length > 30);
  const quoted = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map(([, name]) => name);
  for (const [row, , draws, rules] of rows) {
    const drawn = quoted(draws).filter((name) => /[./]/.test(name)), // Not what's in one, like `SECTIONS`.
      named = quoted(rules);
    assert.ok(drawn.length && named.length, `a cell with nothing in it: ${row}`);
    for (const name of drawn)
      assert.ok(
        ["herdr-app/mods", "herdr-app", ""].some((from) => existsSync(path.join(REPO, from, name))),
        `the map names ${name}, which is gone`,
      );
    for (const name of named)
      assert.ok(parts.includes(`herdr-app/guide/${name}`), `the map names ${name}, which is gone`);
  }
});

test("every heading the guide, a doc or a skill sends someone to is on its page", () => {
  for (const from of new Set([...guide, ...docs]))
    for (const [page, name] of partsNamed(read(from))) {
      // Another repo's file, or one on a computer, has no page here.
      const file = pageOf(page, from);
      if (!file && !guide.includes(from)) continue;
      assert.ok(file, `${from} names ${page}, which is gone`);
      assert.ok(headings(file).has(name), `${from} names "${name}" in ${file}, which has no such heading`);
    }
});

test("every link in the guide goes somewhere", () => {
  for (const page of guide)
    for (const [, to] of read(page)
      .replace(/`[^`\n]*`/g, "") // An example of one.
      .matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^https?:/.test(to)) continue;
      assert.ok(
        existsSync(path.join(REPO, path.dirname(page), to.split("#")[0])),
        `${page} links to ${to}, which is gone`,
      );
    }
});

test("every page of the guide is in the list and on the start page", () => {
  assert.ok(parts.length > 15);
  for (const page of parts) {
    assert.ok(read(LIST).includes(`(../${page})`), `${LIST} has no line for ${page}`);
    assert.ok(read(START).includes(`\`${path.basename(page)}\``), `${START} never names ${page}`);
  }
});

// A branch from before the guide was cut brings its old paragraphs back in a merge.
test("the list has nothing but its pages", () => {
  const lines = read(LIST).split("\n").filter(Boolean),
    pages = lines.filter((line) => /^- \*\*\[[^\]]+\]\(\.\.\/herdr-app\/guide\/[\w-]+\.md\)\.\*\* /.test(line));
  assert.equal(pages.length, parts.length);
  assert.equal(lines.length, pages.length + 3, `a rule in ${LIST} goes in a page of herdr-app/guide`);
});

// Notes in the code still name docs/mods.md with the part they mean, and its list says which page has it now.
test("the list has every part an older note names", () => {
  const list = read(LIST).replaceAll('"', "");
  let some = 0;
  for (const from of [...code, ...docs])
    for (const [, name] of read(from).matchAll(/docs\/mods\.md`?(?:,| says(?: under)?|\s\/\/)*\s"([^"\n]+)"/g)) {
      some++;
      assert.ok(list.includes(name.replace(/[.,]$/, "")), `${from} names "${name}", which ${LIST} doesn't have`);
    }
  assert.ok(some > 15);
});
