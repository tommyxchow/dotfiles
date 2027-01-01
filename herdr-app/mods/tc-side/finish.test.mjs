import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  arrived,
  asks,
  boxesAt,
  boxOf,
  goesToo,
  io,
  judge,
  lastTurn,
  placesOf,
  quit,
  scheduled,
  timersIn,
  typedIn,
  workIn,
} from "./finish.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const line = (type, content, more = {}) => JSON.stringify({ type, message: { content }, ...more });
const said = (text, more) => line("assistant", [{ type: "text", text }], more);

const NOTICE = line("user", "<task-notification>done</task-notification>", { origin: { kind: "task-notification" } });

test("a session's last turn is all it said since you last wrote, or nothing when it never finished one", () => {
  const ended = (...lines) => {
    const { said, ...rest } = lastTurn(lines);
    return said ?? rest;
  };
  assert.deepEqual(
    ended(
      said("Before."),
      line("user", "go"),
      said("Looking."),
      line("user", [{ type: "tool_result" }]),
      said("All done."),
    ),
    ["Looking.", "All done."],
  );
  assert.deepEqual(ended(), { fresh: true });
  assert.deepEqual(ended(said("Done."), line("user", "one more thing")), { cut: true }, "an ask with no answer");
  assert.deepEqual(ended(said("Done."), NOTICE), { cut: true }, "a notice it hasn't got to yet");
  assert.deepEqual(ended(said("API Error", { isApiErrorMessage: true })), { cut: true });
  assert.deepEqual(ended(said("Done."), said("A helper's words?", { isSidechain: true })), ["Done."]);
  assert.deepEqual(ended('ssistant","message":{"content":"cut in half"}}', said("Done.")), ["Done."]);
});

test("a command with no answer of its own, like /model, is no turn, and one that was answered is", () => {
  const model = [
      line("user", "<command-name>/model</command-name>"),
      line("user", "<local-command-stdout>Set model</local-command-stdout>"),
    ],
    skill = line("user", "<command-message>pass</command-message>\n<command-name>/pass</command-name>");
  assert.equal(asks(lastTurn([said("Want me to push?"), ...model]).said), true);
  assert.equal(asks(lastTurn([said("Want me to push?"), ...model, NOTICE, said("The tests passed.")]).said), true);
  assert.equal(
    asks(lastTurn([said("Want me to push?"), skill, said("Committed and pushed.")]).said),
    false,
    "the skill was the answer",
  );
});

test("a turn asks when a message in it ends on a question or leaves a choice, whatever came after", () => {
  for (const text of [
    "Pushed.\n\nWant me to open the PR?",
    "**Next**\n\n1. Push\n\nThat's all.",
    "- **a.** Keep it (recommended)\n- **b.** Drop it\n\nChecks: ran.",
    "Done.\n\nLet me know which one.",
  ]) {
    assert.equal(asks([text]), true, text);
    assert.equal(
      asks(lastTurn([line("user", "go"), said(text), NOTICE, said("The tests passed.")]).said),
      true,
      "a background command finished since",
    );
    assert.equal(
      asks(
        lastTurn([
          line("user", "go"),
          said(text),
          line("assistant", [{ type: "tool_use" }]),
          line("user", [{ type: "tool_result" }]),
          said("Saved a note."),
        ]).said,
      ),
      true,
      "a note after it",
    );
    assert.equal(asks(lastTurn([said(text), line("user", "yes"), said("Done.")]).said), false, "answered since");
  }
  for (const text of [
    "All pushed.\n\nChecks: local check ran.",
    "Why did it fail? The cache was stale.\n\nFixed and pushed.",
  ])
    assert.equal(asks([text]), false, text);
});

const uses = (name, input = {}, id = name, more = {}) =>
    line("assistant", [{ type: "tool_use", name, input, id }], more),
  answers = (id, content) => line("user", [{ type: "tool_result", tool_use_id: id, content }]);

test("a summary written when the conversation was compacted isn't you answering", () => {
  const summary = line("user", "This session is being continued", { isCompactSummary: true });
  assert.equal(asks(lastTurn([said("Want me to push?"), NOTICE, summary, said("CI is green.")]).said), true);
  assert.deepEqual(lastTurn([said("Done."), summary]), { said: ["Done."] });
});

test("a session that set itself to go on later is told from one that took it back or already did", () => {
  const at = Date.parse("2026-12-21T12:00:00Z"),
    wake = (input, minute = 0) =>
      uses("ScheduleWakeup", input, "w", { timestamp: new Date(at + minute * 60_000).toISOString() });
  assert.equal(scheduled([wake({ delaySeconds: 3000 })], at + 60_000), true, "whatever you said to it since");
  assert.equal(scheduled([wake({ delaySeconds: 600 })], at + 3_600_000), false, "it went off");
  assert.equal(scheduled([wake({ delaySeconds: 3000 }), wake({ stop: true }, 1)], at + 120_000), false);
  const first = [uses("CronCreate", {}, "c1"), answers("c1", "Scheduled job ab12")],
    second = [uses("CronCreate", {}, "c2"), answers("c2", "Scheduled job cd34")];
  assert.equal(scheduled(first), true);
  assert.equal(scheduled([...first, uses("CronDelete", { id: "ab12" })]), false);
  assert.equal(scheduled([uses("CronDelete", { id: "ab12" }), ...second]), true, "one taken back that isn't in here");
  assert.equal(scheduled([...first, uses("CronDelete", { id: "ab12" }), ...second]), true, "replaced");
  const refused = line("user", [
    { type: "tool_result", tool_use_id: "d1", is_error: true, content: "Permission denied" },
  ]);
  assert.equal(
    scheduled([...first, uses("CronDelete", { id: "ab12" }, "d1"), refused]),
    true,
    "taking it back was refused",
  );
  const made = +new Date(2026, 11, 21, 12, 0),
    once = (cron, hours, recurring = false) =>
      scheduled(
        [uses("CronCreate", { cron, recurring }, "c", { timestamp: new Date(made).toISOString() })],
        made + hours * 3_600_000,
      );
  assert.deepEqual(
    [once("30 14 21 12 *", 2), once("30 14 21 12 *", 3)],
    [true, false],
    "one time, before and after it",
  );
  assert.deepEqual([once("0 9 * * *", 20), once("0 9 * * *", 22)], [true, false], "the next morning");
  assert.deepEqual([once("0 9 2 1 *", 24), once("0 9 2 1 *", 24 * 13)], [true, false], "into the next year");
  assert.equal(once("0 9 * * 5", 24 * 3), true, "a Friday, set on a Monday");
  assert.deepEqual([once("0 9 * * *", 24 * 29, true), once("0 9 * * *", 24 * 31, true)], [true, false], "every day");
});

test("its timers are found anywhere in a long transcript, across the pieces it's read in", () => {
  const { root } = repo(),
    file = join(root, "long.jsonl"),
    filler = Array.from({ length: 40 }, (_, i) => said(`Step ${i} ünï.`));
  writeFileSync(
    file,
    [
      uses("CronCreate", {}, "c1"),
      ...filler,
      answers("c1", "Scheduled job ab12"),
      ...filler,
      uses("CronDelete", { id: "ab12" }, "d1"),
      answers("d1", "No"),
      ...filler,
      uses("ScheduleWakeup", { stop: true }),
    ].join("\n"),
  );
  assert.equal(timersIn(file).length, 5);
  assert.equal(timersIn(file, 300).length, 5);
});

test("typed words are told from the suggestion Claude Code draws in their place", () => {
  const box = (inside) =>
    `earlier words\n\x1b[38;5;8m${"─".repeat(40)}\x1b[0m\n${inside}\n${"─".repeat(40)}\n  Opus 5.6 | 12%`;
  assert.equal(typedIn(box("❯\xa0fix it")), "fix it");
  assert.equal(typedIn(box("❯\xa0first line\n  second line")), "first line\n  second line");
  assert.equal(
    typedIn(box("❯\xa0\x1b[7mr\x1b[0m\x1b[2mun the tests\x1b[0m".replace("\x1b[7mr\x1b[0m", "\x1b[2mr\x1b[0m"))),
    "",
  );
  assert.equal(typedIn(box("❯\xa0")), "");
  assert.equal(
    typedIn(box(`❯\xa0draft one\n  ${"─".repeat(25)}\n\n`)),
    `draft one\n  ${"─".repeat(25)}`,
    "a line drawn in the words is one of them",
  );
  assert.equal(typedIn("a menu with no box"), null, "what can't be read isn't taken for empty");
  assert.equal(typedIn(box("!\xa0pnpm build")), "! pnpm build", "an unsent shell command");
  assert.equal(typedIn(box("!\xa0")), "!", "nor is a box that would run /exit as a shell command");
  assert.equal(typedIn(box("!\xa0/exit")), "! /exit", "and one that's about to isn't our own /exit");
});

// Claude Code's /buddy pet stands right of the box, and above it on a narrow window. It leaves on January 3, and this can go then.
test("the pet beside the box isn't a draft, and words typed next to it are", () => {
  const line = (n) => "─".repeat(n),
    gap = (n) => " ".repeat(n);
  // As `hc attach --observe` painted them on 12/24.
  const screens = {
    empty: [
      `\x1b[0m\x1b[38;2;136;136;136m${line(186)}\x1b[0m    \x1b[0m\x1b[38;2;168;168;168m.---.\x1b[0m`,
      `❯\xa0\x1b[0m\x1b[2mTry "write a test for <filepath>"${gap(152)}\x1b[0m\x1b[38;2;168;168;168mY\xa0(\xa0°>°\xa0)\xa0Y\x1b[0m`,
      `\x1b[0m\x1b[38;2;136;136;136m${line(186)}\x1b[0m\x1b[38;2;168;168;168m  \\.\`---´./\x1b[0m`,
      `  \x1b[0m\x1b[38;2;168;168;168mHaiku 5.5 \x1b[0m\x1b[38;5;8mmedium | 7d \x1b[0m\x1b[38;2;168;168;168m15%${gap(158)}(___:___)\x1b[0m`,
    ],
    short: [
      `\x1b[0m\x1b[38;2;136;136;136m${line(186)}\x1b[0m    \x1b[0m\x1b[38;2;168;168;168m.---.\xa0\xa0Y\x1b[0m`,
      `❯\xa0fix it${gap(179)}\x1b[0m\x1b[38;2;168;168;168mY\xa0(\xa0°>°\xa0)\xa0|\x1b[0m`,
      `\x1b[0m\x1b[38;2;136;136;136m${line(186)}\x1b[0m\x1b[38;2;168;168;168m  \\.\`---´./\x1b[0m`,
      `  \x1b[0m\x1b[38;2;168;168;168mHaiku 5.5 \x1b[0m\x1b[38;5;8mmedium | 7d \x1b[0m\x1b[38;2;168;168;168m15%${gap(158)}(___:___)\x1b[0m`,
    ],
    long: [
      `\x1b[0m\x1b[38;2;136;136;136m${line(96)}\x1b[0m`,
      `❯\xa0please check the list on the settings page and then the one on the profile page too since         \x1b[0m\x1b[38;2;168;168;168m.---.\x1b[0m`,
      `  both of them load twice and nobody has said why that is so far or when it began${gap(16)}\x1b[0m\x1b[38;2;168;168;168mY\xa0(\xa0°>°\xa0)\xa0Y\x1b[0m`,
      `\x1b[0m\x1b[38;2;136;136;136m${line(96)}  \x1b[0m\x1b[38;2;168;168;168m\\.\`---´./\x1b[0m`,
      `  \x1b[0m\x1b[38;2;168;168;168mHaiku 5.5 \x1b[0m\x1b[38;5;8mmedium | 7d \x1b[0m\x1b[38;2;168;168;168m15%${gap(68)}(___:___)\x1b[0m`,
    ],
    speaking: [
      `${gap(73)}\x1b[0m\x1b[38;2;168;168;168m│ \x1b[0m\x1b[3mChewing cables, feeling          \x1b[0m\x1b[38;2;168;168;168m│\x1b[0m`,
      `${gap(73)}\x1b[0m\x1b[38;2;168;168;168m│ \x1b[0m\x1b[3mmischievous today.${gap(15)}\x1b[0m\x1b[38;2;168;168;168m│\x1b[0m`,
      `\x1b[0m\x1b[38;2;215;119;87m* Infusing… \x1b[0m\x1b[38;2;168;168;168m(1s · ↓ 38 tokens · \x1b[0m\x1b[38;2;193;193;193mthinking\x1b[0m\x1b[38;2;168;168;168m)${gap(32)}╰${line(34)}╯\x1b[0m`,
      `\x1b[0m\x1b[38;2;215;119;87m  \x1b[0m\x1b[38;2;168;168;168m⎿ \xa0Tip: /interfaces:explain-interface plus a URL shows how a site or effect was built.${gap(14)}\\\x1b[0m`,
      ``,
      `\x1b[0m\x1b[38;2;136;136;136m${line(96)} \x1b[0m   \x1b[0m\x1b[38;2;168;168;168m.---.\x1b[0m`,
      `\x1b[0m\x1b[38;2;168;168;168m❯\xa0   \x1b[0m \x1b[0m\x1b[38;2;168;168;168m${gap(91)}Y\xa0(\xa0°>°\xa0)\xa0Y\x1b[0m`,
      `\x1b[0m\x1b[38;2;136;136;136m${line(96)} \x1b[0m \x1b[0m\x1b[38;2;168;168;168m\\.\`---´./\x1b[0m`,
      `  \x1b[0m\x1b[38;2;168;168;168mHaiku 5.5 \x1b[0m\x1b[38;5;8mmedium | \x1b[0m\x1b[38;2;168;168;168m17% \x1b[0m\x1b[38;5;8m69K/400K | 7d \x1b[0m\x1b[38;2;168;168;168m16%${gap(53)}(___:___)\x1b[0m`,
    ],
    narrow: [
      `${gap(16)}\x1b[0m\x1b[38;2;168;168;168m(°>°) \x1b[0m\x1b[3m\x1b[38;2;168;168;168mHi, I'm munching on your cables.\x1b[0m\x1b[38;2;168;168;168m  [-]\x1b[0m`,
      ``,
      `\x1b[0m\x1b[38;2;136;136;136m${line(60)}\x1b[0m`,
      `\x1b[0m\x1b[38;2;168;168;168m❯\xa0\x1b[0m`,
      `\x1b[0m\x1b[38;2;136;136;136m${line(60)}\x1b[0m`,
      `  \x1b[0m\x1b[38;2;168;168;168mHaiku 5.5 \x1b[0m\x1b[38;5;8mmedium | 7d \x1b[0m\x1b[38;2;168;168;168m16%\x1b[0m`,
    ],
  };
  const words = Object.fromEntries(
    Object.entries(screens).map(([name, rows]) => [name, typedIn(rows.join("\n")).replace(/\s+/g, " ")]),
  );
  assert.deepEqual(words, {
    empty: "",
    short: "fix it",
    long: "please check the list on the settings page and then the one on the profile page too since both of them load twice and nobody has said why that is so far or when it began",
    speaking: "",
    narrow: "",
  });
  // Another account's pet, with a line in its own drawing, and rows whose wide characters fill two columns each.
  const beside = (inside, wide) =>
    `${line(40)}    ──^──\n${inside}${gap(40 - wide)} ( ─.─ )\n${line(40)}  ─────\n  Opus 5.6`;
  assert.equal(typedIn(beside("❯\xa0", 2)), "");
  assert.equal(typedIn(beside("❯\xa0\x1b[2mship it 🚀 日本\x1b[0m", 17)), "", "a suggestion");
  assert.equal(typedIn(beside("❯\xa0ship it 🚀 日本", 17)), "ship it 🚀 日本");
  assert.equal(typedIn(beside("❯\xa0/exit", 7)), "/exit", "our own, just typed");
  // A named session has its name in the top edge, so only the bottom one is whole.
  const named = (inside) => beside(inside, inside.length).replace(line(40), `${line(35)} hq ─`);
  assert.equal(typedIn(named("❯\xa0")), "");
  assert.equal(typedIn(named(`❯\xa0${gap(34)}ok`)), "ok", "words past where the name starts");
});

// A repo with an origin and its first commit on main, made once and copied for each test, since Git takes a second to make one.
const made = realpathSync.native(tempFolder("finish-made-"));
const gitIn =
  (dir) =>
  (...args) =>
    execFileSync(
      "git",
      [
        "-C",
        dir,
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
{
  const dir = join(made, "work"),
    git = gitIn(dir);
  mkdirSync(dir);
  git("init", "-q", "-b", "main");
  writeFileSync(join(dir, "first"), "first");
  git("add", "first");
  git("commit", "-qm", "first");
  git("init", "-q", "--bare", "-b", "main", join(made, "origin.git"));
  git("remote", "add", "origin", "../origin.git");
  git("push", "-q", "-u", "origin", "main");
  git("remote", "set-head", "origin", "main");
}
function repo({ remote = true } = {}) {
  const root = realpathSync.native(tempFolder("finish-")),
    dir = join(root, "work"),
    git = gitIn(dir);
  cpSync(made, root, { recursive: true });
  if (!remote) git("remote", "remove", "origin");
  return {
    root,
    dir,
    git,
    commit: (name) => {
      writeFileSync(join(dir, name), name);
      git("add", name);
      git("commit", "-qm", name);
      return git("rev-parse", "HEAD");
    },
  };
}
const github =
  (...found) =>
  async () =>
    found;
const none = async () => null;
// A screen as `hc attach --observe` paints it, all of it, with no editor in front.
// The cursor is in the row under the first rule, where a box's words start.
const whole = (rows) =>
  `\x1b[?2031h\x1b[H${rows}\x1b[${rows.split(/\r?\n/).findIndex((row) => row.startsWith("───")) + 2};3H\x1b]7501;state=idle\x1b\\`;

test("a session's box is empty, has a draft, or can't be read", () => {
  const claude = (words) => whole(["", "─".repeat(60), words, "─".repeat(60), "  Opus 5.6"].join("\r\n"));
  assert.deepEqual(
    [
      claude("❯\xa0"),
      claude('❯\xa0\x1b[2mTry "edit a file"\x1b[0m'),
      claude("❯\xa0half a tho"),
      claude("❯\xa0Save and close the editor to continue"),
      whole("Trust this folder?\r\n ❯ No, exit"),
      "",
    ].map((paint) => boxOf(paint, "claude-code")),
    ["empty", "empty", "draft", "draft", "covered", "unknown"],
  );
});

// What `hc attach --observe` painted of Claude Code 2.1.358 on Windows, with an editor from Ctrl+G and without.
const CLAUDE = JSON.parse(readFileSync(new URL("../../test/claude-screens.json", import.meta.url), "utf8"));
test("a draft in an editor, or a picture that isn't all there, never reads as Claude Code's box", () => {
  const boxes = Object.fromEntries(Object.entries(CLAUDE).map(([name, paint]) => [name, boxOf(paint, "claude-code")]));
  assert.deepEqual(boxes, {
    "at rest": "empty",
    draft: "draft",
    notepad: "editor",
    "notepad, small window": "editor",
    vim: "editor",
    "editor in its own window": "editor",
    prompt: "covered",
    menu: "covered",
    "asks before it quits": "covered",
    // Ctrl+S there puts a draft away, and its box is empty then.
    "put away": "stashed",
    "put away, narrow": "stashed",
    "put away, low window": "stashed",
    "/exit": "draft",
    "/exit after Esc": "draft",
    "put away, /exit": "draft",
    "put away, /exit, narrow": "draft",
    "put away, /exit after Esc": "draft",
  });
  for (const [name, paint] of Object.entries(CLAUDE)) {
    const end = paint.indexOf("\x1b]7501;");
    for (let cut = 0; cut <= end; cut++)
      assert.equal(boxOf(paint.slice(0, cut), "claude-code"), "unknown", `${name}, its first ${cut}`);
    if (name === "at rest") continue;
    // However low its window.
    const at = paint.lastIndexOf("\x1b[H") + 3,
      rows = paint.slice(at).split("\r\n");
    for (let first = 0; first < rows.length; first++)
      assert.notEqual(
        boxOf(paint.slice(0, at) + rows.slice(first).join("\r\n"), "claude-code"),
        "empty",
        `${name}, from row ${first}`,
      );
  }
  // An editor that left the box behind it, empty.
  assert.equal(boxOf(CLAUDE["at rest"].replaceAll("\x1b[?2031h", ""), "claude-code"), "editor");
});

// What `hc attach --observe` painted of OpenCode 2.7.0 on Windows, at 90 by 24. All but the fresh ones have a Claude Code box in
// the conversation, and a working one's spinner paints on after the picture.
const SCREENS = JSON.parse(readFileSync(new URL("../../test/opencode-screens.json", import.meta.url), "utf8"));

test("an OpenCode box is empty only when its own prompt shows with nothing in it", () => {
  const boxes = (screens) =>
    Object.fromEntries(Object.entries(screens).map(([name, paint]) => [name, boxOf(paint, "opencode")]));
  assert.deepEqual(boxes(SCREENS.mini), {
    fresh: "empty",
    "typed placeholder": "draft",
    idle: "empty",
    popup: "draft",
    "two lines": "draft",
    "blank lines": "covered", // Its text can be above them, scrolled out of the box.
    shell: "draft",
    "menu over a draft": "covered",
    working: "empty",
    "working draft": "draft",
    "question over a draft": "covered",
    "from a shell": "empty",
    "draft from a shell": "draft",
    // Herdr still says OpenCode is idle there, with an empty prompt left behind the editor. A message would go into vim.
    "vim in front": "editor",
    "editor in its own window": "editor",
    cleared: "empty",
    "cleared, draft": "draft",
    "longer draft, three rows high": "covered", // Only its last line shows, which is blank.
  });
  assert.deepEqual(boxes(SCREENS.full), {
    fresh: "empty",
    idle: "empty",
    "blank lines": "covered",
    "menu over a draft": "draft", // It still shows beside the menu.
    "working draft": "draft",
    "question over a draft": "covered",
    "from a shell": "empty",
    "draft from a shell": "draft",
    // Herdr still says OpenCode is idle there, with an empty prompt left behind the editor. A message would go into vim.
    "vim in front": "editor",
    "editor in its own window": "editor",
  });
});

// A picture's rows from `first` on, as so low a window has them.
const low = (paint, first, above) => {
  const [, opening, screen] = paint.match(/^([^]*\x1b\[H)([^]*)$/);
  return (
    opening +
    screen
      .split("\r\n")
      .slice(first)
      .map((row, i) => (i ? row : (above ?? row)))
      .join("\r\n")
      .replace(/\x1b\[(\d+);(\d+)H/, (_, row, column) => `\x1b[${row - first};${column}H`)
  );
};

test("no OpenCode screen with words on it ever reads as empty, however low the window", () => {
  const { "two lines": two, ...rest } = SCREENS.mini,
    // The second line is blank so far, with the cursor at its start.
    screens = {
      ...rest,
      "two lines": two,
      "a line and a blank one": two.replace(/two( *)/, "   $1").replace(/;6H/, ";3H"),
    };
  let looks = 0;
  for (const [kind, all] of Object.entries({ mini: screens, full: SCREENS.full }))
    for (const [name, whole] of Object.entries(all)) {
      if (!/draft|placeholder|popup|line|^shell$|front|own window/.test(name)) continue;
      const end = whole.indexOf("\x1b]7501;"),
        paint = whole.slice(0, end + 8),
        [, row] = [...paint.matchAll(/\x1b\[(\d+);\d+H/g)].at(-1);
      for (let first = 0; first < row; first++, looks++)
        assert.notEqual(boxOf(low(paint, first), "opencode"), "empty", `${kind}, ${name}, from row ${first}`);
    }
  assert.ok(looks > 150, `${looks} looks`);
});

test("an OpenCode screen that's cut off, or not as we know it, can't be told", () => {
  const { idle, fresh } = SCREENS.mini,
    is = (paint, box = "covered") => assert.equal(boxOf(paint, "opencode"), box);
  is(idle.replace(/\x1b\[\d+;\d+H[^]*$/, ""), "unknown"); // Before the cursor's place has come.
  is(idle.replace(/\x1b\[17;3H/, "\x1b[17;4H")); // A space was typed.
  is(idle.replaceAll("┃", "|"));
  is(SCREENS.full.idle.replace("╹", " "));
  is(idle.replace("\x1b]7501;", ""), "unknown"); // The picture isn't all there.
  is(idle.replace("\x1b]7501;", "\x1b[?25l$&")); // Halfway through a draw, with the cursor hidden.
  is(low(fresh, 3));
  is(low(fresh, 2, "said before"));
  assert.equal(boxOf(low(fresh, 2), "opencode"), "empty", "that's Mini at the top of its window");
  const { fresh: full, "menu over a draft": menu } = SCREENS.full;
  // A menu over an empty box, or over its lower rows.
  is(full.replace("\x1b[14;12H", "\x1b[3;12H"));
  is(menu.replace(/┃(?=[^┃]*╹)/, " "));
  // A program that turns 2031 on later says nothing of the first picture.
  assert.equal(boxOf(SCREENS.mini["editor in its own window"] + "\x1b[?2031h", "opencode"), "editor");
});

test("the panels read a box by the agent that's there, also with another program in front of it", async (t) => {
  const { run, paintOf } = io;
  t.after(() => Object.assign(io, { run, paintOf }));
  const box = (k, paint) => {
    io.run = async () => JSON.stringify(k);
    // As it comes, in two parts.
    io.paintOf = async (_, enough) => {
      await new Promise(setImmediate);
      const half = paint.slice(0, paint.indexOf("\x1b[?1049h") + 1 || paint.length / 2);
      return enough(half) ? half : paint;
    };
    return boxesAt(["t2"]).then(([box]) => box);
  };
  const claude = whole(["", "─".repeat(60), "❯\xa0", "─".repeat(60)].join("\r\n"));
  assert.equal(await box({ status: { app: "opencode" } }, SCREENS.mini["working draft"]), "draft");
  assert.equal(await box({ status: { app: "claude-code" } }, claude), "empty");
  assert.equal(await box({ status: { app: "claude-code", state: "idle" } }, CLAUDE.menu), "covered");
  assert.equal(await box({ status: { app: "claude-code", state: "blocked" } }, CLAUDE.prompt), "blocked");
  assert.equal(await box({ status: { app: "claude-code", state: "blocked" } }, CLAUDE.notepad), "editor");
  assert.equal(await box({ state: "finished", status: null }, claude), "gone");
  assert.equal(await box({ status: { app: "opencode" } }, SCREENS.full["draft from a shell"]), "draft");
  assert.equal(await box({ status: { app: "opencode" } }, SCREENS.full["from a shell"]), "empty");
  // Herdr can name no agent, and then no box is called empty.
  const { idle, "working draft": draft } = SCREENS.mini;
  for (const argv of [
    ["C:\\bin\\opencode.exe", "mini"],
    ["C:\\Git\\env.exe", "OPENCODE_CLI_CONFIG_CONTENT={}", "opencode", "mini"],
  ]) {
    assert.equal(await box({ status: null, argv }, idle), "none");
    assert.equal(await box({ status: null, argv }, draft), "draft");
  }
  assert.equal(await box({ status: null, argv: ["node", "serve.mjs", "C:/work/opencode"] }, claude), "empty");
  assert.equal(await box(undefined, claude), "unknown", "hc didn't say what runs there");
});

// A close and a send go by this look, and nothing sees what's typed after it. Herdr took 3 seconds once to say what runs there.
test("no box is looked at before Herdr has said which agent each one is", async (t) => {
  const { run, paintOf } = io;
  t.after(() => Object.assign(io, { run, paintOf }));
  const typed = { t2: "", t3: "" },
    says = [];
  io.run = (_, [, address]) =>
    new Promise((resolve) => says.push(() => resolve(JSON.stringify({ address, status: { app: "claude-code" } }))));
  io.paintOf = async (address) => whole(["", "─".repeat(60), `❯\xa0${typed[address]}`, "─".repeat(60)].join("\r\n"));
  const boxes = boxesAt(["t2", "t3"]);
  says[0]();
  await new Promise(setImmediate);
  typed.t2 = "one more thing";
  says[1]();
  assert.deepEqual(await boxes, ["draft", "empty"]);
});

// The shell's screen is painted before Claude Code's own, with what an earlier session left there.
const LEFT = [
  "C:\\shop>",
  "─".repeat(60),
  "❯ ",
  "─".repeat(60),
  "Resume this session with:",
  "claude --resume 1",
  "",
].join("\r\n");
test("what an earlier Claude Code left behind it never reads as this one's box", () => {
  for (const [name, paint] of Object.entries(CLAUDE)) {
    if (!paint.includes("\x1b[?1049h")) continue;
    const over = paint.replace("\x1b[?1049h", `${LEFT}\x1b[?1049h`);
    assert.equal(boxOf(over, "claude-code"), boxOf(paint, "claude-code"), name);
  }
  // An editor that has news of the theme turned on for itself.
  const vim = CLAUDE.vim.replace("\x1b[?1049h", `\x1b[?2031h${LEFT}\x1b[?1049h`);
  assert.equal(boxOf(vim, "claude-code"), "covered");
  // Without full screen all of it is on one, and the cursor is where Claude Code's own is.
  const menu = `\x1b[?2031h\x1b[?25l\x1b[H${LEFT}Select model\r\n❯ 1. Opus\x1b[9;1H\x1b]7501;state=idle\x1b\\`;
  assert.equal(boxOf(menu, "claude-code"), "covered");
});
test("an OpenCode that Herdr doesn't name is only taken for one with nothing in the way where its box shows that", () => {
  // The mark at a picture's end is what the program said of itself, and this one said nothing.
  const is = (name) => boxOf(SCREENS.mini[name].replace(/\x1b\]7501;[^\x07\x1b]*(\x07|\x1b\\)?/g, ""), "hidden");
  assert.deepEqual(
    ["idle", "two lines", "menu over a draft", "question over a draft", "blank lines", "vim in front"].map(is),
    ["none", "draft", "covered", "covered", "covered", "editor"],
  );
});
test("a session's name in the top edge of its box leaves it readable in a narrow window", () => {
  const box = (top, wide, words = "") =>
    boxOf(
      `\x1b[?2031h\x1b[H\r\n${top}\r\n❯ ${words}\r\n${"─".repeat(wide)}\r\n  Opus\x1b[3;3H\x1b]7501;state=idle\x1b\\`,
      "claude-code",
    );
  assert.equal(box(`${"─".repeat(18)} editor-draft ─`, 34), "empty");
  assert.equal(box("── a-rather-long-session-name-for-this ─", 40, "half a"), "draft");
});
test("quit.sh gets the words in a box, and a failure where they can't be told", () => {
  const typed = (name, app = "opencode", input = (app === "opencode" ? SCREENS.mini : CLAUDE)[name]) =>
    spawnSync(process.execPath, [join(import.meta.dirname, "finish.mjs"), "typed", app], { input, encoding: "utf8" });
  assert.equal(typed("two lines").stdout.trimEnd(), "one\ntwo");
  assert.deepEqual([typed("idle").status, typed("idle").stdout.trim()], [0, ""]);
  assert.equal(typed("menu over a draft").status, 1);
  assert.equal(typed("vim in front").status, 5);
  const claude = (...asked) => {
    const { status, stdout } = typed(asked[0], "claude-code", ...asked.slice(1));
    return [status, stdout.trim()];
  };
  assert.deepEqual(
    [claude("at rest"), claude("draft")],
    [
      [0, ""],
      [0, "keep this"],
    ],
  );
  assert.deepEqual(claude("menu"), [1, ""]);
  for (const name of ["notepad", "vim"]) assert.deepEqual(claude(name), [5, ""], name);
  // Not even with an earlier session's last words behind it.
  for (const name of ["notepad", "vim", "menu", "prompt"])
    assert.notEqual(claude(name, CLAUDE[name].replace("\x1b[?1049h", `${LEFT}\x1b[?1049h`))[0], 4, name);
  assert.deepEqual(claude("half of one", CLAUDE.notepad.slice(0, 900)), [3, ""], "so it looks again");
  // After /exit, with work that would stop with it.
  assert.deepEqual(claude("asks before it quits"), [4, ""]);
  // A draft that's put away goes with its session too, whatever the box has.
  const away = CLAUDE["put away"];
  for (const name of ["put away", "put away, narrow", "put away, low window"])
    assert.deepEqual(claude(name), [6, ""], name);
  assert.deepEqual(claude("put away, /exit after Esc"), [6, "/exit"]);
  assert.deepEqual(claude("/exit after Esc"), [0, "/exit"]);
  // The menu of commands covers what says so.
  for (const name of ["/exit", "put away, /exit", "put away, /exit, narrow"])
    assert.deepEqual(claude(name), [7, "/exit"], name);
  // Nor can a row that's cut off before it gets there.
  assert.deepEqual(claude("", away.replace("· draft stashed", "· dra…")), [7, ""]);
  // Of a window so low that the row which would say so isn't there, nobody can tell.
  const at = away.lastIndexOf("\x1b[H") + 3,
    rows = away.slice(at).split("\r\n"),
    top = rows.findIndex((row) => row.includes("test-stash ─"));
  assert.ok(top > 0);
  assert.deepEqual(
    claude(
      "",
      away.slice(0, at) +
        rows
          .slice(top)
          .join("\r\n")
          .replace(/\x1b\[\d+;3H/, "\x1b[2;3H"),
    ),
    [7, ""],
  );
});

test("work is finished once it's on the default branch, and not with a change or a commit left behind", async () => {
  const { dir, git, commit } = repo();
  assert.deepEqual(await workIn(dir, 0, none), { why: null, note: "On main" });
  writeFileSync(join(dir, "loose"), "");
  assert.deepEqual(await workIn(dir, 0, none), { why: "edits" }, "an empty new file is a change too");
  rmSync(join(dir, "loose"));
  commit("more");
  assert.deepEqual(await workIn(dir, 0, none), { why: "unpushed" });
  git("push", "-q");
  assert.deepEqual(await workIn(dir, 0, none), { why: null, note: "On main" });
});

test("a pull request finishes a branch only when it merged with everything on it", async () => {
  const { dir, git, commit } = repo();
  git("switch", "-qc", "search");
  const merged = commit("search");
  git("push", "-q", "-u", "origin", "search");
  assert.deepEqual(await workIn(dir, 0, github({ number: 7, state: "OPEN", headRefOid: merged })), {
    why: "open",
    note: "#7",
  });
  assert.deepEqual(await workIn(dir, 0, github({ number: 7, state: "MERGED", headRefOid: merged })), {
    why: null,
    note: "#7 merged",
  });
  assert.deepEqual(await workIn(dir, 0, github({ number: 7, state: "CLOSED", headRefOid: merged })), {
    why: "unmerged",
  });
  assert.deepEqual(await workIn(dir, 0, none), { why: "unsure" }, "GitHub couldn't be asked");
  commit("after the merge");
  assert.deepEqual(await workIn(dir, 0, github({ number: 7, state: "MERGED", headRefOid: merged })), {
    why: "unpushed",
  });
  git("push", "-q");
  assert.deepEqual(await workIn(dir, 0, github({ number: 7, state: "MERGED", headRefOid: merged })), {
    why: "unmerged",
  });
});

test("commits another session took to land are finished, as long as it's sure that it has them", async (t) => {
  const { dir, git, commit, look, hq } = desk(t),
    note = (...lines) => writeFileSync(join(hq, "joined"), lines.map((line) => `${line}\n`).join(""));
  git("switch", "-qc", "search");
  const first = commit("search");
  git("branch", "landing");
  assert.deepEqual(await workIn(dir, 0, github()), { why: "unpushed" }, "nothing noted yet");
  note(`${first} landing`);
  assert.deepEqual(await workIn(dir, 0, github()), { why: null, note: "In landing" });
  assert.deepEqual(
    [await workIn(dir, 0, none), await look()],
    [{ why: "unsure" }, { why: "unsure" }],
    "GitHub can't say whether one is open",
  );
  assert.deepEqual(await workIn(dir, 0, github({ number: 7, state: "OPEN", headRefOid: first })), {
    why: "open",
    note: "#7",
  });
  writeFileSync(join(dir, "loose"), "");
  assert.deepEqual(await workIn(dir, 0, github()), { why: "edits" }, "a file changed since");
  rmSync(join(dir, "loose"));
  for (const lines of [
    [`${first} gone`],
    [`${first} search`],
    [`${first} landing`, `${first} gone`],
    [first],
    [`${first.slice(0, 12)} landing`],
  ]) {
    note(...lines);
    assert.deepEqual(await workIn(dir, 0, github()), { why: "unpushed" }, lines.join());
  }
  note(`${first} landing`);
  commit("one more");
  assert.deepEqual(await workIn(dir, 0, github()), { why: "unpushed" }, "a commit made since");
});

test("a branch it committed to and left still counts, and one it only visited doesn't", async () => {
  const { dir, git, commit } = repo();
  git("switch", "-qc", "left");
  commit("left");
  git("switch", "-q", "main");
  assert.deepEqual(await workIn(dir, 0, none), { why: "unpushed" });
  assert.deepEqual(
    await workIn(dir, Date.now() + 60_000, none),
    { why: null, note: "On main" },
    "made before this session began",
  );
});

test("a repo with no remote goes by its own main branch", async () => {
  const { dir, git, commit } = repo({ remote: false });
  git("switch", "-qc", "idea");
  commit("idea");
  assert.deepEqual(await workIn(dir, 0, none), { why: "unmerged" });
  git("switch", "-q", "main");
  git("merge", "-q", "idea");
  assert.deepEqual(await workIn(dir, 0, none), { why: null, note: "On main" });
});

test("a folder that's gone or in no repo is never called finished", async () => {
  const { root } = repo();
  mkdirSync(join(root, "plain"));
  assert.deepEqual(await workIn(join(root, "nowhere"), 0, none), { why: "gone" });
  assert.deepEqual(await workIn(join(root, "plain"), 0, none), { why: "nogit" });
});

test("the checkouts it worked in are found, its own first, and one Claude Code would take along is told apart", async () => {
  const { root, dir, git } = repo(),
    side = join(root, "side"),
    own = join(dir, ".claude", "worktrees", "nav"),
    at = (cwd) => JSON.stringify({ type: "user", cwd });
  git("worktree", "add", "-q", "--detach", side);
  git("worktree", "add", "-q", "--detach", own);
  const places = (await placesOf([at(side), at(own), at(join(root, "gone"))], dir)).map((place) => [
    realpathSync.native(place.top),
    place.linked,
    goesToo(place),
  ]);
  assert.deepEqual(places, [
    [dir, false, false],
    [side, true, false],
    [own, true, true],
  ]);
});

// ---- judging and closing, with a stand-in for hc and for HQ's scripts, in a home of its own

// The menu of commands covers the row over the box, until Esc closes it.
const BOX = (words, said = "", isMenuShut = false) => {
  const over =
    !isMenuShut && /^\/\S*$/.test(words) ? "  ❯ /exit   Exit the CLI\n    /context   Show what fills it" : said;
  return whole(`${over}\n${"─".repeat(40)}\n❯\xa0${words}\n${"─".repeat(40)}`).replace(/;3H/, `;${3 + words.length}H`);
};
// One session at rest in a clean checkout, and what a test changes about it. `box` is what's in its input, and `left` what the look for leftovers prints, by folder.
function desk(t, { k = {}, transcript = [line("user", "go"), said("All pushed.")], session = {}, others = {} } = {}) {
  const { root, dir, git, commit } = repo(),
    had = { ...io },
    env = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE },
    home = join(root, "home");
  const at = {
    k: {
      address: "t2",
      name: "nav",
      state: "live",
      turn: 3,
      pid: 50,
      created_ms: 1000,
      cwd: dir,
      labels: {},
      foreground: { pid: 50 },
      status: { app: "claude-code", state: "idle" },
      ...k,
    },
    box: "",
    left: {},
    keys: [],
    shown: "t9",
  };
  for (const folder of [".claude/sessions", ".claude/projects/p", ".local/state/hq/closes/seen"])
    mkdirSync(join(home, folder), { recursive: true });
  writeFileSync(
    join(home, ".claude/sessions", `${at.k.foreground.pid}.json`),
    JSON.stringify({ sessionId: "s1", status: "idle", cwd: dir, ...session }),
  );
  writeFileSync(join(home, ".claude/projects/p/s1.jsonl"), transcript.join("\n"));
  Object.assign(process.env, { HOME: home, USERPROFILE: home });
  t.after(() => {
    Object.assign(io, had);
    for (const [name, value] of Object.entries(env))
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
  });
  io.quitMs = 200;
  io.paintOf = async () => {
    at.onPaint?.();
    return BOX(at.box, at.away && "         Not logged in · run /login · draft stashed", at.isMenuShut);
  };
  io.run = async (command, args, { env } = {}) => {
    if (command === "git")
      return !env?.ORPHANS_ANYWHERE
        ? ""
        : (at.left[
            Object.keys(at.left).find((folder) =>
              args.some((arg) => arg.replace(/\\/g, "/") === folder.replace(/\\/g, "/")),
            )
          ] ?? "");
    if (command === "herdr-app")
      return JSON.stringify({
        spaces: [
          {
            active: true,
            tabs: [
              { active: true, terminals: [{ terminal: at.shown }] },
              { active: false, terminals: [{ terminal: "t2" }] },
            ],
          },
        ],
      });
    const [what, address, ...keys] = args;
    if (what === "get") {
      const one = address === "t2" ? at.k : others[address];
      if (!one) throw new Error("no terminal");
      return JSON.stringify(one);
    }
    if (what === "kill") {
      throw new Error("never ends one by force");
    }
    at.keys.push(...keys);
    at.isMenuShut = keys.includes("escape");
    for (const key of keys) {
      if (key === "escape") continue;
      if (key === "enter") {
        at.sent = at.box;
        at.box = "";
        at.onEnter?.();
      } else if (key === "backspace") at.box = at.box.slice(0, -1);
      else at.box += key;
    }
    return "";
  };
  const look = (all = [at.k]) => judge({ address: "t2", turn: 3 }, all, async () => "table");
  return {
    root,
    dir,
    git,
    commit,
    at,
    look,
    end: () => quit({ address: "t2", turn: 3 }),
    hq: join(home, ".local/state/hq"),
  };
}
const leaves = (at) => () => {
  at.k.state = "finished";
};

test("a session at rest with its work on main is finished", async (t) => {
  assert.deepEqual(await desk(t).look(), { why: null, note: "On main" });
});

test("a finished session asks only for a plan verdict outside a draft", async (t) => {
  const { root, at, look } = desk(t);
  const file = join(root, "plan.md");
  at.k.labels["tc.plan"] = file;
  for (const mark of ["```", "~~~"]) {
    writeFileSync(file, `# Plan\n\n${mark}md\nVerdict: needs you: pick\n${mark}\n`);
    assert.equal((await look()).why, null);
    writeFileSync(file, `# Plan\n\n${mark}markdown\nVerdict: good\n${mark}\n\nVerdict: needs you: pick\n`);
    assert.equal((await look()).why, "asks");
  }
});

test("a lone session file older than the terminal cannot authorize a close or confirm delivery", async (t) => {
  const { look } = desk(t, { session: { startedAt: 999 } });
  await assert.rejects(look(), /stale session/);
  await assert.rejects(arrived("t2", 1000, "go"), /stale session/);
});

test("a finished session still counts while the terminal label lags behind its file", async (t) => {
  const { look } = desk(t, { session: { startedAt: 1100 }, k: { labels: { "tc.session": "before-clear" } } });
  assert.deepEqual(await look(), { why: null, note: "On main" });
});

test("a sent message can be confirmed while the terminal label lags behind its file", async (t) => {
  desk(t, {
    session: { startedAt: 1100 },
    k: { labels: { "tc.session": "before-clear" } },
    transcript: [line("user", "go", { timestamp: new Date(1300).toISOString() })],
  });
  assert.equal(await arrived("t2", 1200, "go"), "yes");
});

test("a stale session with a reused process number cannot block or authorize a close", async (t) => {
  const { root, look } = desk(t, { k: { created_ms: 200 }, session: { startedAt: 200 } }),
    second = join(root, "home/.claude2/sessions");
  mkdirSync(second, { recursive: true });
  const put = (startedAt) =>
    writeFileSync(join(second, "50.json"), JSON.stringify({ sessionId: "other", status: "working", startedAt }));
  put(100);
  assert.deepEqual(await look(), { why: null, note: "On main" });
  put(300);
  assert.deepEqual(await look(), { why: "working" });
  put(200);
  await assert.rejects(look());
});

test("linked accounts still identify one chat when checking a close", async (t) => {
  const { root, look } = desk(t),
    main = join(root, "home/.claude"),
    second = `${main}2`;
  mkdirSync(second);
  for (const folder of ["sessions", "projects"]) symlinkSync(join(main, folder), join(second, folder), "junction");
  writeFileSync(join(main, "projects/other.txt"), "");
  assert.deepEqual(await look(), { why: null, note: "On main" });
});

test("the second account's session and transcript can each be shared separately", async (t) => {
  const { root, look } = desk(t),
    main = join(root, "home/.claude"),
    second = `${main}2`;
  mkdirSync(second);
  for (const folder of ["sessions", "projects"]) {
    renameSync(join(main, folder), join(second, folder));
    mkdirSync(join(main, folder));
    assert.deepEqual(await look(), { why: null, note: "On main" });
  }
  writeFileSync(join(main, "sessions/50.json"), '{"sessionId":"different"}');
  await assert.rejects(look(), "two chats claim the same process");
});

test("anything that says it isn't done keeps it open, by its own reason", async (t) => {
  const why = async (set, change = () => {}) => {
    const one = desk(t, set);
    await change(one);
    return (await one.look()).why;
  };
  assert.equal(await why({ k: { turn: 4 } }), "working", "a turn since the sidebar looked");
  assert.equal(await why({ session: { status: "busy" } }), "working");
  assert.equal(await why({ session: { status: "shell" } }), "running");
  assert.equal(await why({ k: { status: { app: "opencode", state: "idle" } } }), "other");
  assert.equal(await why({ transcript: [said("Want me to push?")] }), "asks");
  assert.equal(
    await why({
      transcript: [
        uses("ScheduleWakeup", { delaySeconds: 3000 }),
        said("Later."),
        line("user", "what is this?"),
        said("A list."),
      ],
    }),
    "timer",
  );
  assert.equal(
    await why({}, ({ at }) => {
      at.box = "fix it";
    }),
    "typed",
  );
  assert.equal(
    await why({}, ({ at, dir }) => {
      at.left = { [dir]: "would stop node" };
    }),
    "running",
  );
  const one = desk(t);
  assert.deepEqual(
    await one.look([one.at.k, { address: "t9", parent: "t2" }]),
    { why: "running" },
    "a helper it started",
  );
});

test("a server it started in another worktree, or a worktree that would go with it, keeps it open", async (t) => {
  const one = desk(t),
    side = join(one.root, "side");
  one.git("worktree", "add", "-q", "--detach", side);
  writeFileSync(
    join(one.root, "home/.claude/projects/p/s1.jsonl"),
    [JSON.stringify({ type: "system", cwd: side }), said("All pushed.")].join("\n"),
  );
  assert.equal((await one.look()).why, null);
  one.at.left = { [side]: "would stop node vite.js" };
  assert.equal((await one.look()).why, "running");
  const made = join(one.dir, ".claude", "worktrees", "nav");
  one.at.left = {};
  one.git("worktree", "add", "-q", "--detach", made);
  one.git("config", "core.excludesFile", join(one.root, "ignore"));
  writeFileSync(join(one.root, "ignore"), ".claude\n");
  writeFileSync(
    join(one.root, "home/.claude/projects/p/s1.jsonl"),
    [JSON.stringify({ type: "system", cwd: made }), said("All pushed.")].join("\n"),
  );
  assert.equal((await one.look()).why, "itsown");
});

test("one HQ started waits until HQ has read its close and isn't keeping it", async (t) => {
  const hq = { t1: { address: "t1", labels: { "tc.agent": "hq" } } },
    one = desk(t, { k: { parent: "t1" }, others: hq }),
    why = async () => (await one.look()).why;
  assert.equal(await why(), "hq", "no close yet");
  writeFileSync(join(one.hq, "closes/nav.md"), "done");
  assert.equal(await why(), "hq", "unread");
  rmSync(join(one.hq, "closes/nav.md"));
  writeFileSync(join(one.hq, "closes/seen/nav.md"), "done");
  assert.equal(await why(), null, "read");
  writeFileSync(join(one.hq, "closes/nav-pending-look.md"), "another worker");
  writeFileSync(join(one.hq, "closes/nav-pending-1798761600000-short.md"), "another worker");
  assert.equal(await why(), null, "a longer worker name isn't a pending reply");
  const pending = join(one.hq, "closes/nav-pending-1798761600000-01234567-89ab-4cde-8123-456789abcdef.md");
  writeFileSync(pending, "one more thing");
  assert.equal((await one.look()).note, "unread", "the next reply is still waiting for HQ");
  utimesSync(pending, 0, 0);
  assert.equal(await why(), null, "a pending reply from before this worker started");
  writeFileSync(join(one.hq, "kept"), "t2\t3\t0\tuntil\twhy\n");
  assert.equal(await why(), "hq", "kept");
  rmSync(join(one.hq, "kept"));
  writeFileSync(join(one.hq, "kept.lock"), "another sweep");
  assert.equal(await why(), "hq", "the new list isn't ready yet");
  rmSync(join(one.hq, "kept.lock"));
  mkdirSync(join(one.hq, "kept.lock"));
  writeFileSync(join(one.hq, "kept.lock/2147483646-1-01234567-89ab-4cde-8123-456789abcdef"), "");
  assert.equal(await why(), null, "the sweep owner is gone");
  utimesSync(join(one.hq, "closes/seen/nav.md"), 0, 0);
  assert.equal(await why(), "hq", "an older worker's close, by the same name");
  one.at.k.parent = null;
  assert.equal(await why(), null, "one of your own");
  writeFileSync(join(one.hq, "closes/nav.md"), "done");
  assert.equal(await why(), "hq", "HQ is gone and left its close unread");
});

test("a pet beside the prompt leaves /exit inside the box", async (t) => {
  const { at, end } = desk(t);
  at.onEnter = leaves(at);
  const original = io.paintOf;
  io.paintOf = async (...args) =>
    (await original(...args)).replace(/❯\xa0([^\r\n]*)/, (row) => row.padEnd(43) + "(o.o)");
  assert.deepEqual([await end(), at.sent], [{ why: null }, "/exit"]);
});

test("closing types /exit, and one that stays anyway is left open, never ended by force", async (t) => {
  const { at, end } = desk(t);
  at.onEnter = leaves(at);
  assert.deepEqual([await end(), at.sent], [{ why: null }, "/exit"]);
  const asking = desk(t); // Claude Code's own warning that something would stop.
  asking.at.onEnter = () => {
    io.paintOf = async () => "The following will stop when you exit";
  };
  assert.deepEqual(await asking.end(), { why: "stuck" });
  const late = desk(t);
  late.at.onEnter = () => {
    late.at.box = "wait, one more thing";
  };
  assert.deepEqual([await late.end(), late.at.box], [{ why: "typed" }, "wait, one more thing"]);
});

test("a changed worker or a partial redraw gets neither Enter nor backspaces", async (t) => {
  for (const change of [{ created_ms: 2000 }, { turn: 4 }, { foreground: { pid: 99 } }, { created_ms: null }]) {
    const { at, end } = desk(t);
    at.onPaint = () => {
      if (at.box) Object.assign(at.k, change);
    };
    await end();
    assert.equal(at.sent, undefined);
    assert.ok(!at.keys.includes("backspace"));
  }
  const { at, end } = desk(t);
  at.onPaint = () => {
    if (at.box) at.box = "/ex";
  };
  await end();
  assert.deepEqual([at.sent, at.box], [undefined, "/ex"]);
});

test("words typed while it was being looked at are never sent, before /exit or in the middle of it", async (t) => {
  const before = desk(t);
  before.at.box = "also fix the nav";
  assert.deepEqual(await before.end(), { why: "typed" });
  assert.deepEqual([before.at.keys, before.at.box], [[], "also fix the nav"]);
  const during = desk(t);
  let looks = 0;
  during.at.onPaint = () => {
    if (++looks === 1)
      queueMicrotask(() => {
        during.at.box = "also fix";
      });
  };
  assert.deepEqual(await during.end(), { why: "typed" });
  assert.deepEqual([during.at.sent, during.at.box], [undefined, "also fix"], "and /exit is taken back out");
});

test("a draft that's put away keeps its session open, whenever it was put there", async (t) => {
  const { at, look, end } = desk(t);
  at.away = true;
  assert.deepEqual(await look(), { why: "typed" });
  assert.deepEqual([await end(), at.keys], [{ why: "typed" }, []]);
  const during = desk(t);
  let looks = 0;
  during.at.onPaint = () => {
    if (++looks === 1) queueMicrotask(() => (during.at.away = true));
  };
  assert.deepEqual([await during.end(), during.at.sent, during.at.box], [{ why: "typed" }, undefined, ""]);
  // As it's put away while the keys wait to go in, and they're drawn late.
  const late = desk(t);
  let seen = 0;
  late.at.onPaint = () => {
    const { box } = late.at;
    if (++seen === 1) queueMicrotask(() => (late.at.away = true));
    else if (seen === 2) {
      late.at.box = "";
      queueMicrotask(() => (late.at.box = box));
    }
  };
  assert.deepEqual([await late.end(), late.at.sent, late.at.box], [{ why: "typed" }, undefined, ""]);
});

test("the menu of commands is closed with Esc, which a turn that began meanwhile never gets", async (t) => {
  const { at, end } = desk(t);
  at.onEnter = leaves(at);
  assert.deepEqual([await end(), at.keys], [{ why: null }, [..."/exit", "escape", "enter"]]);
  const during = desk(t);
  let looks = 0;
  during.at.onPaint = () => {
    if (++looks === 3) queueMicrotask(() => Object.assign(during.at.k, { turn: 4, status: { state: "working" } }));
  };
  await during.end();
  assert.deepEqual([during.at.keys.includes("escape"), during.at.sent, during.at.box], [false, undefined, "/exit"]);
});

test("one you pinned, opened or gave a turn since isn't closed", async (t) => {
  assert.deepEqual(await desk(t, { k: { labels: { "herdr.pinned": "1" } } }).end(), { why: "pinned" });
  assert.deepEqual(await desk(t, { k: { turn: 4 } }).end(), { why: "working" });
  const open = desk(t);
  open.at.shown = "t2";
  assert.deepEqual([await open.end(), open.at.keys], [{ why: "front" }, []]);
  const { at, end } = desk(t);
  at.onEnter = () => {
    at.k.turn = 4;
  };
  assert.deepEqual(await end(), { why: "working" });
});

test("a session started from a shell is closed once the shell is back in front", async (t) => {
  const { at, end } = desk(t, { k: { foreground: { pid: 60 } } });
  at.onEnter = () => {
    at.k.foreground = { pid: 50 };
  };
  assert.deepEqual(await end(), { why: null });
});

test("whether a message arrived is read from what the session wrote down, and is unknown where that can't say", async (t) => {
  const at = (minutes) => ({ timestamp: new Date(Date.UTC(2026, 11, 24, 10, minutes)).toISOString() }),
    since = Date.parse(at(10).timestamp),
    words = '20b\n21: both, for now\n\nAnswered in Docs, on "Picks".',
    go = line("user", "go", at(1)),
    looks = async (transcript, text = words, more = {}) => {
      desk(t, { transcript, ...more });
      return arrived("t2", since, text);
    };
  assert.equal(await looks([go, line("user", words, at(11))]), "yes");
  assert.equal(
    await looks([go, line("user", [{ type: "text", text: words.replace(/\n/g, "\r\n  ") }], at(11))]),
    "yes",
  );
  const waits = JSON.stringify({ type: "queue-operation", operation: "enqueue", content: words, ...at(11) });
  assert.equal(await looks([go, waits]), "yes", "it waits behind the turn it's in");
  assert.equal(
    await looks([line("user", words, at(9)), said("On it.", at(11))]),
    "no",
    "the same from before is another",
  );
  assert.equal(await looks([go, said(words, at(11))]), "no", "the session saying it isn't getting it");
  assert.equal(await looks([line("user", "go", at(11))]), "unknown", "begun since, as /clear does");
  assert.equal(await looks([go, line("user", "20b\nand another note", at(11))]), "unknown", "one that begins the same");
  const nine = "9a\n\nAnswered in the sidebar.",
    gets = (text) => looks([go, line("user", text, at(11))], nine);
  assert.equal(
    await gets("19a\n\nAnswered in the sidebar."),
    "unknown",
    "19's answer, or 9's right behind a draft of 1",
  );
  assert.equal(await gets(`look at this first\n\n${nine}`), "yes", "Send both now put it under a draft");
  assert.equal(await gets(`look at this first${nine}`), "unknown", "it may have gone in right behind one");
  const log = Array.from({ length: 30_000 }, (_, i) => `line ${i} of a log`).join("\n"),
    began = process.cpuUsage(); // Its own work, since a busy computer takes longer over anything.
  assert.equal(await gets(log), "no");
  assert.equal(await gets(`${log}\n${nine}`), "yes");
  assert.ok(process.cpuUsage(began).user < 5_000_000, "a long paste is looked through in a moment");
  const note = "Too close";
  assert.equal(
    await looks([go, line("user", "Too close to the edge", at(11))], note),
    "unknown",
    "it's how another begins",
  );
  assert.equal(await looks([go, line("user", `${note}\n\nToo close to the edge`, at(11))], note), "yes");
  const pinned = "On the picture\nClose-up: C:\\shots\\one.png\n\nToo close.";
  assert.equal(
    await looks([go, line("user", "On the picture\nClose-up: [Image #1]\n\nToo close.", at(11))], pinned),
    "yes",
  );
  assert.equal(await looks([go], words, { k: { status: { app: "opencode", state: "idle" } } }), "unknown");
  assert.equal(await arrived("mini/t2", since, words), "unknown");
  await assert.rejects(arrived("t8", since, words), "a look that failed isn't an answer");
});
