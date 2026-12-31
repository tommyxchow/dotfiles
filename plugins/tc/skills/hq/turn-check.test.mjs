import assert from "node:assert/strict";
import test from "node:test";
import { questions, claims, brokenLinks, assess, waitsForUser } from "./turn-check.mjs";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";

test("HQ gets one reminder for a human turn, unless the save succeeded", (t) => {
  const home = tempFolder("turn-");
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, ".local/state/hq");
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "session-id"), "hq-test");
  const event = {
    session_id: "hq-test",
    transcript_path: join(home, "turn.jsonl"),
    last_assistant_message: "I forgot to set up the menu.",
  };
  assert.deepEqual(assess(event, home), []);
  const turn = [
    { type: "user", origin: { kind: "human" }, message: { content: "Why did it stop after the first page?" } },
    { type: "user", origin: { kind: "peer" }, message: { content: "How can I fix it?" } },
    {
      type: "assistant",
      message: {
        content: [
          {
            type: "tool_use",
            id: "a",
            name: "Bash",
            input: { command: 'activity ask "Why the stop?" answered "Busy"' },
          },
        ],
      },
    },
  ];
  const save = (is_error) =>
    writeFileSync(
      event.transcript_path,
      [...turn, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "a", is_error }] } }]
        .map((row) => JSON.stringify(row))
        .join("\n"),
    );
  save(true);
  const invoke = (input) =>
    spawnSync(process.execPath, [join(import.meta.dirname, "turn-check.mjs")], {
      input: JSON.stringify(input),
      encoding: "utf8",
      env: { ...process.env, HOME: home, USERPROFILE: home },
    });
  const first = invoke(event);
  assert.equal(first.status, 0);
  assert.match(first.stdout, /"decision":"block"/);
  assert.doesNotMatch(first.stdout, /Why did it stop/);
  assert.equal(invoke({ ...event, last_assistant_message: "Done." }).stdout, "");
  assert.match(assess(event, home, true).join("\n"), /Why did it stop/);
  assert.equal(invoke({ ...event, stop_hook_active: true }).stdout, "");
  assert.equal(assess(event, home, true).length, 1);
  assert.equal(invoke({ ...event, last_assistant_message: "Done." }).stdout, "");
  assert.deepEqual(assess({ ...event, stop_hook_active: true }, home), []);
  assert.deepEqual(assess({ ...event, session_id: "worker" }, home), []);
  save(false);
  assert.equal(assess(event, home).length, 1);
  const board = join(root, "board.md");
  const link = "## Needs you\n- **7.** menu: Keep it? a keep / b drop. See ~/docs/test/plan.md\n";
  writeFileSync(board, link);
  const quiet = { ...event, last_assistant_message: "Done." };
  assert.match(invoke(quiet).stdout, /Needs you 7/);
  assert.equal(invoke(quiet).stdout, "");
  writeFileSync(board, link.replace("**7.", "**8."));
  assert.match(invoke(quiet).stdout, /Needs you 8/);
});

test("a negative in a different clause does not cancel a wait", () => {
  for (const text of [
    "It's built but not pushed, and waits for your yes.",
    "Nothing is running, and the menu fix waits for your yes.",
    "It isn't merged yet and is waiting for your yes.",
    "The merge guard fix, without the Mac check, waits for your OK.",
  ])
    assert.equal(waitsForUser(text), true, text);
});

test("a rule describing future waits is not itself a wait", () => {
  for (const text of [
    "Anything that waits for your yes now shows in the Inbox.",
    "Once a worker waits for your answer, it goes in the Inbox.",
    "Any patch waiting for your approval gets a number.",
    "When a worker waits for your OK, I’ll tell you.",
    "Whatever waits for your yes goes on the board.",
  ])
    assert.equal(waitsForUser(text), false, text);
});

test("an HQ wait needs a numbered question the Inbox can show", (t) => {
  const home = tempFolder("inbox-");
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, ".local/state/hq");
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "session-id"), "hq-test");
  const event = { session_id: "hq-test", transcript_path: join(home, "turn.jsonl") };
  const board = join(root, "board.md");
  const reply = "The menu still waits for your yes.";
  writeFileSync(event.transcript_path, JSON.stringify({ type: "assistant", message: { content: reply } }));
  const check = (last_assistant_message, extra) => assess({ ...event, last_assistant_message, ...extra }, home);
  const reminder = ["Number the question, put it under Needs you on the board and include its number in this reply."];
  assert.deepEqual(check(), reminder);
  writeFileSync(board, "## Needs you\n- Nothing yet\n## Parked\n- 7. menu: Keep the menu?\n");
  for (const text of [
    reply,
    "Waiting on **your OK**.",
    "The menu awaits your answer.",
    "It is waiting for your approval.",
    `${reply} ${reply}`,
    `You said “nothing waits”. ${reply}`,
    "No one else is blocked, but the patch waits for your yes.",
  ])
    assert.deepEqual(check(text), reminder, text);
  assert.deepEqual(check(reply, { stop_hook_active: true }), []);
  assert.deepEqual(check(reply, { agent_id: "worker" }), []);
  assert.deepEqual(check(reply, { session_id: "worker" }), []);
  for (const text of [
    "Nothing waits for you.",
    "Nothing waits for your yes.",
    "It isn't waiting for your approval.",
    "No change is waiting on your answer.",
    "The change no longer waits for your OK.",
    "The old patch was waiting for your answer. It’s live now.",
    "If a patch waits for your yes, I’ll number it.",
    "Any future change that needs your approval goes in the Inbox.",
    "I won’t wait for your approval.",
    "You wrote: 'It still waits for your yes.'",
    'You wrote: "It still waits for your yes."',
    "You said “waiting for your approval” yesterday.",
    "> The menu waits for your answer.\nThat was yesterday.",
    "`still waits for your yes`",
    "```\nThe menu waits for your OK.\n```",
    "It waits for the tests.",
    "It’s live.",
  ])
    assert.deepEqual(check(text), [], text);
  writeFileSync(board, "## Needs you\n- 3 pull requests wait\n- 7. nothing here\n");
  assert.deepEqual(check(reply), reminder);
  writeFileSync(board, "## Needs you\n- **7.** menu: Keep the menu? (a, pick: yes / b: no)\n");
  for (const text of [
    reply,
    `Question 8. ${reply}`,
    `Question 17. ${reply}`,
    `You wrote “question 7”. ${reply}`,
    `PR #7 is ready. ${reply}`,
    `See [the PR](https://git.example/menu/app/pull/7). ${reply}`,
    `7 checks passed. ${reply}`,
  ])
    assert.deepEqual(check(text), reminder, text);
  for (const text of [
    `Question 7. ${reply}`,
    `Question 7 is on the board. ${reply}`,
    `${reply} #7 is the decision.`,
    `#7 still waits for your yes.`,
    `7 waits for your yes.`,
    `${reply}\n\nNext\n- **7.** menu: Keep it?`,
    `${reply} See 7.`,
    `The menu waits for your yes on 7a.`,
  ])
    assert.deepEqual(check(text), [], text);
});

test("a new ask anywhere in the turn is enough, including inside a substitution", () => {
  const two = "Why does it stall after one page? Can I restart it from the top?";
  assert.deepEqual(questions([two], []), ["Why does it stall after one page?", "Can I restart it from the top?"]);
  assert.deepEqual(questions([two], ['activity ask "Why the stall?" answered "A slow disk"']), []);
  assert.deepEqual(questions([two], ['n=$(activity ask "Why the list jumped" answered "A slow disk" | tail -1)']), []);
  assert.equal(questions([two], ["activity ask list", "activity ask 7 live"]).length, 2);
  assert.deepEqual(
    questions(
      ["Can you make the menu wider?", "Is it done?", "What about this?", "Why did it stop after one page?"],
      ['printf %s "$words" | activity ask "Why did it stop?" answered "Busy" --said -'],
    ),
    [],
  );
  assert.deepEqual(
    questions(
      [
        "Are we good?",
        "7a 8b\nAnswered in Docs",
        "<task-notification>Who?",
        "```Why?```",
        "> Why now?",
        "Why? https://example.org?q=1",
      ],
      [],
    ),
    [],
  );
});

test("passing questions stay quiet and seven words count", () => {
  assert.deepEqual(questions(["Why did the first page jump?"], []), []);
  const q = "Why did the first page jump again?";
  assert.deepEqual(questions([q], []), [q]);
  assert.deepEqual(questions([q], ['n=$(activity ask "Page jump" answered "Busy")']), []);
});

test("a promise about permission and a late update are not claims about a PR or missing work", () => {
  for (const reply of [
    "It won't merge anything without your yes.",
    "It will merge the two lists.",
    "I forgot to say: it's live",
    "We forgot to mention the new menu.",
    "I forgot where the file is.",
    "I forgot.",
  ])
    assert.deepEqual(claims(reply, []), [], reply);
});

test("a named PR, an explicit auto-merge or an omitted action still needs evidence", () => {
  for (const reply of [
    "PR #17 won't merge.",
    "The pull request will merge.",
    "It will auto-merge.",
    "I forgot to set it up.",
    "We forgot to run the checks.",
    "The migration was forgotten.",
    "It was never set up.",
  ])
    assert.equal(claims(reply, []).length, 1, reply);
});

test("claims need evidence for that kind of claim", () => {
  const reply = "PR #17 won't merge. I forgot to set it up. The doc is open.";
  assert.equal(claims(reply, ["gh pr view 17 --json title"]).length, 3);
  assert.equal(claims("PR #17 will merge.", ["gh pr view 20 --json autoMergeRequest"]).length, 1);
  assert.equal(claims("PR #17 will merge. PR #20 won't merge.", ["gh pr view 17 --json autoMergeRequest"]).length, 1);
  assert.equal(claims("[PR #17](https://example.org/pull/17) will merge.", []).length, 1);
  assert.equal(claims("The document is open.", ["echo tc-docs.here"]).length, 1);
  assert.equal(
    claims(reply, ["gh pr view 17 --json autoMergeRequest", "git log --grep=menu", "herdr-app do tc-docs.read=/menu"])
      .length,
    0,
  );
  assert.equal(claims("It was never set up.", ["gh pr list --state all"]).length, 0);
  assert.equal(claims("Can PR #17 merge? The menu is open.", []).length, 0);
  assert.equal(claims("It will auto-merge. I’ve opened the document.", ["gh pr view 17 --json title"]).length, 2);
});

test("a numbered board link needs its own question, choices and an open verdict", () => {
  const board = "## Needs you\n- **7.** menu: Keep it? a keep / b drop. See ~/docs/test/plan.md\n";
  const good = "# Menu\n\nVerdict: needs you: pick one\n\n## 7. Keep it?\n\n- **a. Keep.**\n- **b. Drop.**";
  for (const text of [null, good.replace("7.", "8."), good.split("- **")[0], good.replace("needs you", "done")])
    assert.deepEqual(
      brokenLinks(board, () => text),
      ["7"],
    );
  assert.deepEqual(
    brokenLinks(board, () => good),
    [],
  );
  assert.deepEqual(
    brokenLinks(board.replace("menu:", "menu (live now):"), () => null),
    [],
  );
  // Something to do has no choices to look for in the doc it names, and "(to do)" further on is only words.
  assert.deepEqual(
    brokenLinks(board.replace("menu:", "menu (to do):"), () => null),
    [],
  );
  assert.equal(brokenLinks(board.replace("menu:", "menu: (to do): "), () => null).length, 1);
});
