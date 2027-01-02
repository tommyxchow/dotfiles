import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";
import { lastChat } from "./last-chat.mjs";

const NOON = Date.parse("2027-01-02T12:00:00Z"),
  at = (minutes) => new Date(NOON + minutes * 60_000).toISOString(),
  typed = (minutes, content, more = {}) => ({
    type: "user",
    origin: { kind: "human" },
    timestamp: at(minutes),
    message: { content },
    ...more,
  }),
  says = (minutes, text) => ({
    type: "assistant",
    timestamp: at(minutes),
    message: { content: [{ type: "text", text }] },
  });

// A home where the board was last saved at noon, with each chat as [account, id, rows, when it was last written].
function home(chats, ids) {
  const at = tempFolder("last-chat"),
    state = join(at, ".local/state/hq");
  mkdirSync(state, { recursive: true });
  writeFileSync(join(state, "board.md"), "# Board\n");
  utimesSync(join(state, "board.md"), NOON / 1000, NOON / 1000);
  if (ids) writeFileSync(join(state, "session-ids"), `${ids.join("\n")}\n`);
  writeFileSync(join(state, "session-id"), "new\n");
  for (const [account, id, rows, minutes = 60] of chats) {
    const folder = join(at, account, "projects/C--home");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, `${id}.jsonl`), rows.map((row) => JSON.stringify(row)).join("\n"));
    utimesSync(join(folder, `${id}.jsonl`), NOON / 1000 + minutes * 60, NOON / 1000 + minutes * 60);
  }
  return at;
}

test("a new HQ hears what was typed after the board's last change, and whether it was answered", () => {
  const said = lastChat({
    home: home(
      [
        [
          ".claude",
          "old",
          [
            typed(-50, "way before"),
            typed(-40, "one"),
            typed(-30, "two"),
            typed(-20, "make the cards closer"),
            says(-19, "Started cards."),
            typed(5, "and stop the deploy"),
            says(6, "Stopping it."),
            says(7, "It's stopped, and the board isn't saved yet."),
            // Not from a person.
            { ...typed(8, "<task-notification> done"), origin: { kind: "task-notification" } },
            { ...typed(9, "a worker's words"), origin: { kind: "peer" } },
            typed(9, "<command-name>/usage</command-name>"),
            typed(9, '<hc from="t7 nav">nav: a worker\'s words</hc>'),
            typed(9, "82a\n\nAnswered in Docs."),
            // Typed while a turn ran, which is there twice.
            {
              type: "attachment",
              timestamp: at(10),
              attachment: { type: "queued_command", prompt: "never merge 41", origin: { kind: "human" } },
            },
            typed(11, "never merge 41"),
          ],
        ],
        [".claude", "new", [typed(61, "/hq and hello")]],
      ],
      ["old", "new"],
    ),
    me: "new",
  });
  const [since, before] = said.split("Just before it");
  assert.match(since, /"and stop the deploy"\n {2}HQ: It's stopped/);
  assert.match(since, /"never merge 41"\n {2}HQ never answered/);
  assert.equal(since.split("never merge 41").length, 2);
  assert.doesNotMatch(said, /worker's words|82a|task-notification|usage|hello|way before/);
  assert.match(before, /"one"[\s\S]*"two"[\s\S]*"make the cards closer"\n {2}HQ: Started cards/);
});

test("it reads through an HQ that lasted a moment, and the other account's", () => {
  const said = lastChat({
    home: home(
      [
        [".claude", "first", [typed(5, "said to the first")], 6],
        [".claude2", "brief", [typed(8, "said to the second")], 9],
        [".claude", "ended", [typed(-90, "long done")], -80],
      ],
      ["ended", "first", "brief", "new"],
    ),
    me: "new",
  });
  assert.match(said, /said to the first[\s\S]*said to the second/);
  assert.doesNotMatch(said, /long done/);
});

test("with nothing said since, no chat or no board, it says so and never fails", () => {
  assert.match(
    lastChat({ home: home([[".claude", "old", [typed(-5, "saved")], -4]], ["old"]), me: "new" }),
    /^Nothing typed after/,
  );
  assert.equal(lastChat({ home: home([], ["gone"]), me: "new" }), "no chat of an earlier HQ here");
  assert.equal(lastChat({ home: tempFolder("last-chat"), me: "new" }), "no board yet");
});

test("a long chat of which only the end was read says so when it may miss something", () => {
  const filler = { type: "system", timestamp: at(1), text: "x".repeat(1 << 20) },
    said = lastChat({
      home: home(
        [[".claude", "old", [typed(1, "too far back"), ...Array(17).fill(filler), typed(30, "near")]]],
        ["old"],
      ),
      me: "new",
    });
  assert.match(said, /"near"[\s\S]*Only the end of/);
});

test("one folder that both accounts share by a link is read once", () => {
  const at = home([[".claude", "old", [typed(5, "once")]]], ["old"]);
  mkdirSync(join(at, ".claude2"));
  symlinkSync(join(at, ".claude/projects"), join(at, ".claude2/projects"), "junction");
  assert.equal(lastChat({ home: at, me: "new" }).split('"once"').length, 2);
});
