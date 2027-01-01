// That one line of the board changes and no other, and that a doubt changes nothing.
// Run: node --test plugins/tc/skills/hq/board-line.test.mjs
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";
import { changed, Refused, timed, wanted } from "./board-line.mjs";

const BOARD = `# HQ board
## Needs you
- **7.** nav: keep it? a (pick) yes / b no
  a second line of it
- **70.** docs: which one?
## Workers
- nav: shop, the nav · worker
- nav-test: shop, its test · worker

## Later
- nothing
`;
const without = (...lines) => lines.reduce((text, line) => text.replace(line, () => ""), BOARD);

test("a line is written where it stands, and a new one at the end of its section", () => {
  assert.equal(
    changed(BOARD, "nav", { line: "shop, done · me" }).board,
    BOARD.replace("shop, the nav · worker", "shop, done · me"),
  );
  assert.equal(changed(BOARD, "nav", { line: "- nav: shop, done · me" }).now, "- nav: shop, done · me");
  assert.match(
    changed(BOARD, "search", { line: "shop · worker" }).board,
    /its test · worker\n- search: shop · worker\n\n## Later/,
  );
  assert.match(
    changed(BOARD, "71", { line: "a: b?", into: "Needs you" }).board,
    /which one\?\n- \*\*71\.\*\* a: b\?\n## Workers/,
  );
  assert.match(changed(BOARD.replaceAll("\n", "\r\n"), "nav", { line: "x" }).board, /- nav: x\r\n- nav-test/);
});

test("words change only where they stand once, and as they're typed", () => {
  assert.match(
    changed(BOARD, "nav", { swaps: [["worker", "$& me"]] }).board,
    /- nav: shop, the nav · \$& me\n- nav-test/,
  );
  for (const swap of [
    ["n", "m"],
    ["gone", "m"],
    ["", "m"],
    ["nav: shop", "shop"],
    ["worker", "a\nb"],
  ])
    assert.throws(() => changed(BOARD, "nav", { swaps: [swap] }), Refused);
});

test("one line goes, with what's set in under it, and its words are given back", () => {
  const gone = changed(BOARD, "7", { gone: true });
  assert.equal(gone.board, without("- **7.** nav: keep it? a (pick) yes / b no\n  a second line of it\n"));
  assert.match(gone.was, /keep it\?[^]*a second line/);
  assert.equal(changed(BOARD, "nav", { gone: true }).board, without("- nav: shop, the nav · worker\n"));
});

test("a name that fits none or two lines, a missing section and an empty line change nothing", () => {
  assert.throws(() => changed(BOARD, "test", { gone: true }), /no line starts with "- test:"\. Near it:\n- nav-test/);
  assert.throws(() => changed(`${BOARD}- nav: again\n`, "nav", { line: "x" }), /2 lines start with/);
  assert.throws(() => changed(BOARD, "new", { line: "x", into: "Nowhere" }), /no section/);
  assert.throws(() => changed(BOARD, "nav", { line: " " }), /empty/);
  assert.throws(() => changed(BOARD, "nav", { line: "x", into: "Needs you" }), /on the board already/);
});

test("a name with something in brackets after it is the same line, and one written another way is a doubt", () => {
  const board = `## Workers\n- nav (MORNING, later (2)): the nav\r\n- docs, waits\n- x: y\n`;
  assert.equal(changed(board, "nav", { line: "done" }).board, board.replace("the nav", "done"));
  assert.equal(changed(board, "nav", { line: "- nav: done" }).now, "- nav: done");
  assert.equal(changed(board, "nav", { swaps: [["the nav", "it"]] }).was, "- nav (MORNING, later (2)): the nav");
  assert.match(changed(board, "new", { line: "z" }).board, /- x: y\n- new: z\n$/);
  assert.throws(() => changed(`${board}- docs more\n`, "docs", { line: "z" }), /written another way/);
});

test("a line with no name goes by how it starts, and one with several words and brackets by its name", () => {
  const board = `## Still happening\n- Main is red: 3 today\n- MAIN'S ORDER (3:57am 1/1): nav next\n- "Cut off" banner (twice, 1/1): 579\n`;
  assert.match(
    changed(board, "- Main is red", { line: "- Main was red: fixed" }).board,
    /happening\n- Main was red: fixed\n- MAIN'S/,
  );
  assert.throws(() => changed(board, "- Main is red", { line: "fixed" }), /whole/);
  assert.throws(() => changed(board, "- Nothing", { line: "- Nothing: new" }), /no line starts/);
  assert.throws(() => changed(board, "- M", { gone: true }), /2 lines start with/);
  const swaps = [
    ["nav next", "tabs next"],
    ["3:57am 1/1", "{now}"],
  ];
  assert.equal(changed(board, "MAIN'S ORDER", { swaps }, NOON).now, "- MAIN'S ORDER (12:00pm 1/5): tabs next");
  assert.equal(
    changed(board, '"Cut off" banner', { swaps: [["579", "580"]] }).now,
    '- "Cut off" banner (twice, 1/1): 580',
  );
});

test("a name given in front without its dash isn't written twice", () => {
  assert.equal(changed(BOARD, "nav", { line: "nav: done" }).now, "- nav: done");
  assert.equal(changed(BOARD, "search", { line: "search: new" }).now, "- search: new");
});

test("a new question goes above the last number used, which goes up with it", () => {
  const board = BOARD.replace("## Workers", "Last question this session: 70\n## Workers");
  assert.match(
    changed(board, "71", { line: "nav: which?", into: "Needs you" }).board,
    /which one\?\n- \*\*71\.\*\* nav: which\?\nLast question this session: 71\n## Workers/,
  );
  assert.match(
    changed(board, "5", { line: "a", into: "Needs you" }).board,
    /5\.\*\* a\nLast question this session: 70\n/,
  );
});

const NOON = new Date(2027, 0, 5, 12, 0, 30).getTime();
test("the time is the clock's, and a guess ahead of it is refused", () => {
  assert.equal(timed("live {now}, CI runs", "", NOON), "live 12:00pm 1/5, CI runs");
  // HQ dated a line 1:50am at 1:43am on January 1.
  const late = new Date(2027, 0, 1, 1, 43).getTime();
  assert.throws(
    () => timed("main and INSTALLED 4a10800ce (1:50am)", "", late),
    /1:50am hasn't come yet, since it's 1:43am/,
  );
  assert.throws(() => changed(BOARD, "nav", { swaps: [["worker", "done 12:02pm"]] }, NOON), Refused);
  for (const fine of [
    "at 12:05pm",
    "until 12:05pm",
    "held for 12:05pm",
    "resets 12:05pm",
    "12:05pm 1/6",
    "12:00pm",
    "11:58am",
    "4:30pm",
  ])
    assert.equal(timed(fine, "", NOON), fine);
  const at = changed("## Workers\n- nav: deploy at 2:00pm\n", "nav", { swaps: [["2:00pm", "12:05pm"]] }, NOON);
  assert.equal(at.now, "- nav: deploy at 12:05pm", "the words before it count");
  assert.equal(
    timed("waits for 12:05pm", "- nav: waits for 12:05pm", NOON),
    "waits for 12:05pm",
    "one that stood there stays",
  );
});

test("only the ways it has are taken", () => {
  assert.deepEqual(wanted(["nav", "--swap", "a", "b", "--swap", "c", "d"]).change.swaps, [
    ["a", "b"],
    ["c", "d"],
  ]);
  for (const wrong of [["nav", "--swap", "a"], ["nav", "--swap", "a", "b", "c"], ["--gone"], ["nav", "x", "--to", "y"]])
    assert.equal(wanted(wrong), null);
});

test("words arrive as typed, and a mistyped option writes nothing", () => {
  const home = tempFolder("board-"),
    file = path.join(home, ".local/state/hq/board.md"),
    script = fileURLToPath(new URL("board-line.sh", import.meta.url)).replaceAll("\\", "/"),
    env = { ...process.env, HOME: home },
    run = (...args) => spawnSync("bash", [script, ...args], { encoding: "utf8", env });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, BOARD);
  for (const option of ["--help", "--gnoe"]) assert.equal(run("nav", option).status, 64);
  assert.equal(fs.readFileSync(file, "utf8"), BOARD);
  const { stdout } = run("nav", "/review");
  assert.equal(stdout, "- nav: /review\nIt was: - nav: shop, the nav · worker\n");
  const typed = `it's "done" in \`main\`, $5`;
  const { stdout: read } = spawnSync("bash", [script, "nav", "-"], { encoding: "utf8", env, input: `${typed}\n` });
  assert.equal(read, `- nav: ${typed}\nIt was: - nav: /review\n`);
});

test("commands at the same moment each keep their line", async () => {
  const home = tempFolder("board-"),
    file = path.join(home, ".local/state/hq/board.md");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, BOARD);
  const script = fileURLToPath(new URL("board-line.mjs", import.meta.url)),
    names = ["one", "two", "three", "four", "five"];
  await Promise.all(
    names.map((name) =>
      promisify(execFile)(process.execPath, [script, name, "shop · worker"], {
        env: { ...process.env, HOME: home, USERPROFILE: home },
      }),
    ),
  );
  const board = fs.readFileSync(file, "utf8");
  for (const name of names) assert.ok(board.includes(`\n- ${name}: shop · worker\n`), name);
});
