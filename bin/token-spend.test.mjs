// Tests for token-spend.mjs. Run: node --test bin/token-spend.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { UNITS_PER_DOLLAR, render, report, workerPauses } from "./token-spend.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
// 3pm local on 2026-12-06, so day boundaries fall at local midnight.
const NOW = new Date(2026, 11, 6, 15, 0).getTime();
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();

function assistant({ id, ts, model = "claude-opus-5-5", usage, cwd = "C:\\work\\repo" }) {
  return JSON.stringify({
    parentUuid: null,
    isSidechain: false,
    message: { model, id, type: "message", role: "assistant", content: [{ type: "text", text: "ok" }], usage },
    type: "assistant",
    timestamp: ts,
    cwd,
  });
}

// One response written as two content-block entries, as Claude Code does.
function response(options) {
  const line = assistant(options);
  return `${line}\n${line}\n`;
}

function projects() {
  const dir = tempFolder("token-spend-");
  const project = join(dir, "C--work-repo");
  mkdirSync(project, { recursive: true });
  const write = (relative, text, mtime) => {
    const file = join(project, relative);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, text);
    utimesSync(file, new Date(mtime), new Date(mtime));
  };
  return { dir, write };
}

const dollars = (units) => units / UNITS_PER_DOLLAR;
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected $${expected}, got $${actual}`);

function runsHome() {
  const home = tempFolder("tool-runs-");
  return {
    write(name, rows, mtime = NOW) {
      const file = join(home, ".claude", "projects", "private-project", name);
      mkdirSync(join(file, ".."), { recursive: true });
      writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n"));
      utimesSync(file, new Date(mtime), new Date(mtime));
    },
    run(...args) {
      return spawnSync(process.execPath, [join(here, "token-spend.mjs"), "runs", ...args], {
        encoding: "utf8",
        env: { ...process.env, HOME: home, USERPROFILE: home },
      });
    },
  };
}

const tool = (id, name, input, timestamp, message = id) => ({
  type: "assistant",
  timestamp,
  message: {
    id: message,
    usage: { input_tokens: 80, cache_read_input_tokens: 10, output_tokens: 10 },
    content: [{ type: "tool_use", id, name, input }],
  },
});

test("runs ranks repeated steps without printing paths, commands, prompts or custom tool names", () => {
  const { write, run } = runsHome();
  const trio = (hour, day = 6) => {
    const key = `private-${day}-${hour}`;
    return [
      tool(key + "a", "Bash", { command: `git diff -- ${key}` }, at(day, hour), key),
      // A duplicated block within one response must not get a second share.
      tool(key + "a", "Bash", { command: `git diff -- ${key}` }, at(day, hour), key),
      tool(key + "b", "Read", { file_path: `C:\\private\\${key}.mjs` }, at(day, hour), key),
      tool(key + "c", key, { prompt: key }, at(day, hour, 1)),
      {
        type: "user",
        timestamp: at(day, hour, 2),
        message: { content: ["a", "b", "c"].map((id) => ({ type: "tool_result", tool_use_id: key + id })) },
      },
    ];
  };
  const first = [...trio(23, -1), ...trio(0, 0), ...trio(10), ...trio(11)];
  // A later rename or touch of the original must not credit the replay.
  // The original ends before the parallel calls finish. Only the replay
  // has their result, which still belongs to the original.
  write("private-a.jsonl", first.slice(0, -1), NOW + 1000);
  write("private-b.jsonl", [...first, ...trio(12), ...trio(13), ...trio(0, 7)]);
  const result = run("7", "2026-12-06");
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout + result.stderr, /private/);
  // Two responses per trio, two minutes despite simultaneous tools, no replay.
  assert.match(result.stdout, /git diff > read code > other\s+5\s+2\s+1000\s+10\.0\b/);
  assert.equal(run("7", "2026-02-31").status, 2);
});

// Each row gets its own thread, with hour-long gaps between trios so only
// the expected three-step sequence can reach the five-run threshold.
function checkShellRows(rows) {
  const { write, run } = runsHome();
  rows.forEach(([, ...commands], row) => {
    write(
      `private-${row}.jsonl`,
      Array.from({ length: 5 }, (_, hour) =>
        commands.map((command, i) => tool(`${row}-${hour}-${i}`, "Bash", { command }, at(6, hour))),
      ).flat(),
    );
  });
  const { status, stdout, stderr } = run("1", "2026-12-06");
  assert.equal(status, 0);
  assert.equal(stderr, "");
  assert.equal(stdout.includes("private"), false);
  const [dates, top, , ...lines] = stdout.split(/\r?\n/);
  assert.equal(dates, `Claude Code, 2026-12-06 through 2026-12-06: ${rows.length * 15} tool calls.`);
  assert.ok(top.startsWith(`Top ${rows.length} of ${rows.length} sequences `));
  assert.deepEqual(
    lines
      .slice(0, rows.length)
      .map((line) => line.replace(/\s+/g, " "))
      .sort(),
    rows.map(([steps]) => `${steps} 5 1 1500 0.0 15`).sort(),
  );
}

test("runs distinguishes picture preparation, capture and performance checks", () => {
  checkShellRows([
    [
      "picture > picture check > screenshots",
      'node "C:\\private folder\\uat\\picture.mjs" private.mjs private.png',
      "node ~/.claude/skills/uat/picture.mjs --check private.md",
      "bash 'private folder/herdr-app/photos.sh' before private",
    ],
    [
      "test window > motion check > speed check",
      "node ./herdr-app/win.mjs --demo 'shot private.png'",
      "cd 'private folder' && node herdr-app/film.mjs clip private private.mp4",
      "CODE=private node\therdr-app/stress.mjs --only private",
    ],
    [
      "screenshots > image edit > video",
      "herdr-app shot private.png",
      "magick private.png -crop private private.png",
      "ffmpeg -i private.mp4 private.webm",
    ],
    [
      "picture > image edit > phone-doc",
      "node picture.mjs private.mjs private.png",
      "sips -Z 320 private.png",
      "phone-doc private.md",
    ],
    [
      "node > script > shell",
      "node private/herdr-app/win.mjs.private",
      "private/herdr-app/photos.sh-private.sh",
      "private;node private/uat/picture.mjs --check",
    ],
  ]);
});

test("runs separates Git worktree operations and landing checks without naming a branch or option", () => {
  checkShellRows([
    [
      "worktree list > worktree add > worktree remove",
      'git -C "private repo" worktree list --porcelain',
      "git\tworktree  add --no-track private -b private",
      "git -c core.longpaths=true worktree remove 'private repo'",
    ],
    [
      "git fetch > git merge-base > git rev-parse",
      "git -C private fetch private",
      "git merge-base --is-ancestor private private",
      "git rev-parse --verify private",
    ],
    [
      "git branch > git merge > git push",
      "git branch -d private",
      "git merge --ff-only private",
      "git push private private",
    ],
    [
      "git pull > git rebase > git cherry-pick",
      "git pull --ff-only private",
      "git -C 'private folder' rebase private",
      "git cherry-pick private",
    ],
    [
      "git worktree > git > git",
      "git worktree remove-private",
      "git --private worktree add private",
      "git private 'git push private'",
    ],
  ]);
});

test("runs groups report tools and HQ handoffs across installed and checkout paths", () => {
  checkShellRows([
    [
      "token-spend > slow-steps > activity times",
      "token-spend runs 7",
      "slow-steps week private",
      "activity times private",
    ],
    [
      "retro > token-spend > slow-steps",
      "node plugins/tc/skills/retro/day.mjs private",
      "node ./bin/token-spend.mjs private",
      "node 'private folder/bin/slow-steps.mjs' private",
    ],
    [
      "PR report > gh api > PR report",
      "node ~/.claude/skills/tldr/report.mjs start private",
      "gh api private --jq private",
      "node plugins/tc/skills/tldr/report.mjs save private",
    ],
    [
      "worker setup > HQ wait > finish workers",
      "bash ~/.claude/skills/hq/start-worker.sh --repo private",
      "./plugins/tc/skills/hq/hq-wait.sh",
      'bash "$HOME/.claude/skills/hq/finished-workers.sh" --apply',
    ],
    ["hc run > hc wait > hc read", "hc run --bg --name private", "hc wait --children any", "hc read private"],
    [
      "file close > activity ask > activity add",
      "mv ~/.local/state/hq/closes/private.md ~/.local/state/hq/closes/seen/ && sed -n private",
      "activity ask 123 live 'private' --link private",
      "activity add decided 'private'",
    ],
    [
      "node > script > shell",
      "node private/report.mjs start private",
      "private/hq-wait.sh",
      "mv private.md ~/.local/state/hq/closes/seen/",
    ],
  ]);
});

test("runs keeps ambiguous command text generic, including options, lookalikes and malformed wrappers", () => {
  checkShellRows([
    [
      "node > node > node",
      "node --eval=private/herdr-app/stress.mjs",
      "node #private/herdr-app/film.mjs",
      'node "$(private)/uat/picture.mjs" private',
    ],
    [
      "bash > node > shell",
      "bash -c 'private/hq/finished-workers.sh --apply'",
      "node 'private/uat/picture.mjs'private",
      "private -- 'git worktree add private'\nmagick private",
    ],
    [
      "shell > git > assignment",
      "cd 'private && git worktree remove private",
      "git -C private;private worktree list",
      "DIR=private|private node herdr-app/stress.mjs",
    ],
    ["shell > shell > shell", { toString: "private" }, "constructor private", "__proto__ private"],
    [
      "script > node > git worktree",
      "private/hq/finished-workers.sh.private.sh",
      "node private/not-herdr-app/win.mjs private",
      "git worktree private\nadd private",
    ],
    [
      "node > bash > shell",
      "node -private/herdr-app/film.mjs",
      "bash --private/hq/hq-wait.sh",
      "private/herdr-app/photos.sh.txt;git worktree add private",
    ],
    [
      "git > assignment > shell",
      "git -C my\\ worktree add private",
      "DIR=private\\ git worktree list",
      "cd private\\; node herdr-app/stress.mjs",
    ],
    [
      "git > node > bash",
      'git -C "private\\" worktree remove private',
      "node private\\herdr-app\\win.mjs",
      "bash private\\hq\\hq-wait.sh",
    ],
    ["node > git > shell", "node $private/uat/picture.mjs", "git -C $private worktree list", "$private/hq/hq-wait.sh"],
  ]);
});

test("runs counts a picture between image reads once and ignores commands inside arguments", () => {
  const { write, run } = runsHome();
  write(
    "private.jsonl",
    Array.from({ length: 5 }, (_, hour) => [
      tool(`before-${hour}`, "Read", { file_path: `private-${hour}.png` }, at(6, hour)),
      tool(
        `draw-${hour}`,
        "Bash",
        { command: `node ./picture.mjs private-${hour}.mjs private.png '--check git push'` },
        at(6, hour, 1),
      ),
      tool(`after-${hour}`, "Read", { file_path: "private.png" }, at(6, hour, 2)),
    ]).flat(),
  );
  const result = run("1", "2026-12-06");
  assert.equal(result.status, 0);
  assert.doesNotMatch(result.stdout + result.stderr, /private|git push|--check/);
  assert.match(result.stdout, /read image > picture > read image\s+5\s+1\s+1500\s+0\.0\s+15\b/);
});

test("runs separates session repeats, resumed reviewers and later checks of a fixed revision", () => {
  const { write, run } = runsHome();
  const review = (session, name, ...looks) => {
    write(`${session}.jsonl`, []);
    const file = `${session}/subagents/agent-${name}`;
    write(`${file}.meta.json`, [{ agentType: name === "later" ? "reviewer-deep" : "reviewer-quick" }]);
    write(
      `${file}.jsonl`,
      looks.flatMap(([start, end, command, result]) => {
        const key = name + start;
        return [
          tool(key, "Bash", { command }, at(6, 9, start)),
          {
            type: "user",
            timestamp: at(6, 9, start),
            message: { content: [{ type: "tool_result", tool_use_id: key }] },
          },
          tool(key + "report", "SubagentHandback", { result }, at(6, 9, end)),
        ];
      }),
    );
  };
  const show = "git show abcdef123",
    diff = "git diff abcdef123",
    issue = "❌ 1 issue, worst first.\nprivate";
  review("s", "first", [0, 4, show, issue], [20, 23, diff, "private"]);
  review("s", "parallel", [1, 5, show, "✅ No blockers."]);
  // This wrapper is outside the simple path rules for labels. It must
  // still match the earlier review of the same fixed Git target.
  review("s", "later", [6, 7, "git -C private@repo show abcdef123", issue]);
  review("s", "different", [8, 9, "git show 123456789", issue]);
  review("s", "working", [10, 11, diff, issue]);
  review("other", "independent", [12, 13, show, issue]);
  const result = run("3", "2026-12-06");
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout + result.stderr, /private|abcdef123|123456789/);
  assert.match(result.stdout, /6 reviewer helpers in 2 sessions; 4 after the first, 3 after the first two/);
  assert.match(result.stdout, /First reports from helpers after the first two: 3 \(3 flagged, 0 clear, 0 unknown\)/);
  assert.match(result.stdout, /Reports: 7\. Same-helper follow-ups: 1 \(0 flagged, 0 clear, 1 unknown\)/);
  assert.match(result.stdout, /Later reports on a matching fixed Git target: 1 \(1 flagged, 0 clear, 0 unknown\)/);
});

test("runs uses review brief times and counts parallel follow-ups only after a finished match", () => {
  const { write, run } = runsHome();
  write("s.jsonl", []);
  const review = (id, asked, start, end, is_error = false) => {
    const file = `s/subagents/agent-${id}`;
    write(`${file}.meta.json`, [{ agentType: "reviewer" }]);
    write(`${file}.jsonl`, [
      { type: "user", timestamp: at(6, 9, asked), message: { content: "private" } },
      tool(id, "Bash", { command: "git show abcdef123" }, at(6, 9, start)),
      {
        type: "user",
        timestamp: at(6, 9, start),
        message: { content: [{ type: "tool_result", tool_use_id: id, is_error }] },
      },
      tool(
        id + "report",
        "SubagentHandback",
        { result: "Quick review.\n❌ 2 small issues, worst first." },
        at(6, 9, end),
      ),
    ]);
  };
  review("first", 0, 1, 2);
  review("parallel", 0, 3, 4);
  review("next", 5, 6, 10);
  review("also", 5, 7, 9);
  review("failed", 12, 13, 14, true);
  const result = run("7", "2026-12-06");
  assert.match(
    result.stdout,
    /Reports with one fixed Git target: 4\. Later reports on a matching fixed Git target: 2 \(2 flagged, 0 clear, 0 unknown\)/,
  );
});

test("runs remembers a prior handback across midnight and filters helpers by their own activity", () => {
  const { write, run } = runsHome();
  write("s.jsonl", [], at(5, 23));
  write("s/subagents/agent-a.meta.json", [{ agentType: "reviewer" }]);
  write("s/subagents/agent-a.jsonl", [
    { type: "user", timestamp: { toString: null }, message: { content: "private" } },
    tool("before", "SubagentHandback", { result: "private" }, at(5, 23)),
    tool("after", "SubagentHandback", { result: "Deep review.\n✅ No blockers." }, at(6, 0)),
  ]);
  write("new.jsonl", []);
  write("new/subagents/agent-b.jsonl", [tool("future", "Read", {}, at(7, 0))]);
  const result = run("1", "2026-12-06");
  assert.match(result.stdout, /Reports: 1\. Same-helper follow-ups: 1 \(0 flagged, 1 clear, 0 unknown\)/);
  assert.match(result.stdout, /Missing helper metadata: 0/);
});

test("runs matches observed Git file versions, including revised work, without linking unrelated additions", () => {
  const { write, run } = runsHome();
  write("s.jsonl", []);
  const diff = (index, minute) => {
    const id = `d${minute}`;
    return [
      tool(id, "Bash", { command: "git diff" }, at(6, 9, minute)),
      {
        type: "user",
        timestamp: at(6, 9, minute),
        message: {
          content: [
            {
              type: "tool_result",
              tool_use_id: id,
              content: `diff --git a/private b/private\nindex ${index} 100644\n`,
            },
          ],
        },
      },
      tool(id + "report", "SubagentHandback", { result: "✅ No blockers." }, at(6, 9, minute + 1)),
    ];
  };
  write("s/subagents/agent-a.meta.json", [{ agentType: "reviewer" }]);
  write("s/subagents/agent-a.jsonl", [
    ...diff("abcdef123..987654321", 0),
    ...diff("abcdef123..987654321", 2),
    ...diff("abcdef123..aaaaaaa", 4),
    ...diff("0000000..bbbbbbb", 6),
    ...diff("0000000..ccccccc", 8),
  ]);
  const result = run("7", "2026-12-06");
  assert.doesNotMatch(result.stdout + result.stderr, /private|abcdef123|987654321/);
  assert.match(
    result.stdout,
    /Reports with Git file versions: 5\. Later exact matches: 1 \(0 flagged, 1 clear, 0 unknown\)/,
  );
  assert.match(result.stdout, /Changed versions from matching originals: 1 \(0 flagged, 1 clear, 0 unknown\)/);
});

test("runs recognizes common wrappers and keeps long gaps and unfinished calls out of the minutes", () => {
  const { write, run } = runsHome();
  const commands = [
    "cd 'private folder' && git -C private status",
    "node ./herdr-app/win.mjs private",
    "DIR=private sed -n private",
  ];
  write(
    "s.jsonl",
    Array.from({ length: 6 }, (_, hour) =>
      commands.map((command, i) =>
        tool(`${hour}-${i}`, "Bash", { command }, at(6, hour, i === 2 ? (hour === 5 ? 16 : 15) : 0)),
      ),
    ).flat(),
  );
  const result = run("7", "2026-12-06");
  assert.doesNotMatch(result.stdout + result.stderr, /private/);
  assert.match(result.stdout, /git status > test window > sed\s+5\s+1\s+1500\s+0\.0\s+15\b/);
});

test("a response a resumed transcript repeats counts once, for the session that made it", () => {
  const { dir, write } = projects();
  const usage = {
    input_tokens: 10,
    cache_creation_input_tokens: 1000,
    cache_read_input_tokens: 100000,
    output_tokens: 500,
    cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 1000 },
  };
  const first = response({ id: "msg_A", ts: at(6, 9), usage });
  write(
    "aaaaaaaa-0000-0000-0000-000000000001.jsonl",
    '{"type":"agent-name","agentName":"original"}\n' + first,
    NOW - 3600_000,
  );
  // The resumed session's file starts with the earlier history, then its own call.
  const resumed = first + response({ id: "msg_B", ts: at(6, 11), usage });
  write("bbbbbbbb-0000-0000-0000-000000000002.jsonl", '{"type":"agent-name","agentName":"resumed"}\n' + resumed, NOW);

  const data = report({ projectsDir: dir, days: 1, now: NOW });

  // 10 x $4 + 1,000 x $8 + 100,000 x $0.20 + 500 x $20, per million: $0.03804 a call.
  assert.equal(data.total.calls, 2);
  close(dollars(data.total.units), 2 * 0.03804);
  assert.deepEqual(
    data.bySession.map((s) => [s.label, s.calls]),
    [
      ["original", 1],
      ["resumed", 1],
    ],
  );
});

test("a subagent's calls roll up under its session, with their share", () => {
  const { dir, write } = projects();
  const id = "cccccccc-0000-0000-0000-000000000003";
  write(
    `${id}.jsonl`,
    response({ id: "msg_main", ts: at(6, 9, 5), usage: { input_tokens: 0, output_tokens: 3000 } }),
    NOW,
  );
  write(
    `${id}/subagents/agent-1.jsonl`,
    response({ id: "msg_sub", ts: at(6, 9, 10), usage: { input_tokens: 0, output_tokens: 1000 } }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 1, now: NOW });

  assert.equal(data.bySession.length, 1);
  const [session] = data.bySession;
  // An unnamed session goes by its folder and start time.
  assert.equal(session.label, "repo 12-06 9:05am");
  close(dollars(session.units), 0.08);
  close(dollars(session.sub.units), 0.02);
  assert.match(render(data), /repo 12-06 9:05am .* 25%$/m);
});

test("each kind of helper shows how many ran and what they cost", () => {
  const { dir, write } = projects();
  const usage = { input_tokens: 1000, output_tokens: 100 };
  const helper = (name, agentType, model) => {
    write(
      `s1/subagents/agent-${name}.jsonl`,
      response({ id: name, ts: new Date(NOW).toISOString(), model, usage }),
      NOW,
    );
    if (agentType) write(`s1/subagents/agent-${name}.meta.json`, JSON.stringify({ agentType }), NOW);
  };
  write("s1.jsonl", response({ id: "main", ts: new Date(NOW).toISOString(), usage }), NOW);
  helper("a", "reviewer-quick", "claude-sonnet-5-6");
  helper("b", "reviewer-quick", "claude-sonnet-5-6");
  helper("c", "reviewer-deep", "claude-opus-5-6");
  helper("d", null, "claude-opus-5-6");
  const data = report({ projectsDir: dir, days: 1, now: NOW });
  const kinds = Object.fromEntries(data.byHelper.map((kind) => [kind.label, kind]));
  assert.deepEqual(Object.keys(kinds).sort(), ["reviewer-deep", "reviewer-quick", "unknown"]);
  assert.equal(kinds["reviewer-quick"].runs, 2);
  close(dollars(kinds["reviewer-quick"].units), 0.006);
  close(dollars(kinds["reviewer-deep"].units), 0.006);
  assert.match(render(data), /By helper\n.*reviewer-quick .* 2 runs/s);
});

test("the by-day, by-model, and by-session totals each add up to the total", () => {
  const { dir, write } = projects();
  const big = { input_tokens: 7, cache_creation_input_tokens: 333, cache_read_input_tokens: 4321, output_tokens: 99 };
  write(
    "dddddddd-0000-0000-0000-000000000004.jsonl",
    response({ id: "m1", ts: at(5, 23, 50), usage: big }) +
      response({ id: "m2", ts: at(6, 0, 10), model: "claude-haiku-5-5", usage: big }) +
      response({ id: "m3", ts: at(6, 10), model: "claude-fable-5-2", usage: big }),
    NOW,
  );
  write(
    "eeeeeeee-0000-0000-0000-000000000005.jsonl",
    response({ id: "m4", ts: at(4, 12), model: "claude-sonnet-5-5", usage: big }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 3, now: NOW });
  const sum = (rows) => rows.reduce((total, row) => total + row.units, 0);

  assert.equal(data.total.calls, 4);
  assert.deepEqual(
    data.byDay.map((d) => [d.label, d.calls]),
    [
      ["2026-12-04", 1],
      ["2026-12-05", 1],
      ["2026-12-06", 2],
    ],
  );
  assert.equal(sum(data.byDay), data.total.units);
  assert.equal(sum(data.byModel), data.total.units);
  assert.equal(sum(data.bySession), data.total.units);
});

test("a model with no list price shows its tokens and stays out of the dollars", () => {
  const { dir, write } = projects();
  write(
    "11111111-0000-0000-0000-000000000007.jsonl",
    response({ id: "x", ts: at(6, 9), model: "claude-zephyr-9", usage: { input_tokens: 1200, output_tokens: 300 } }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 1, now: NOW });
  const text = render(data);

  assert.equal(data.total.units, 0);
  assert.equal(data.total.unpricedTokens, 1500);
  assert.match(text, /claude-zephyr-9 +unpriced/);
  assert.match(text, /plus 1\.5K tokens on models with no list price/);
});

test("Haiku 5.5 bills a prompt over 100,000 tokens at its higher prices", () => {
  const { dir, write } = projects();
  write(
    "22222222-0000-0000-0000-000000000008.jsonl",
    response({
      id: "short",
      ts: at(6, 9),
      model: "claude-haiku-5-5",
      usage: { input_tokens: 0, cache_read_input_tokens: 100_000, output_tokens: 0 },
    }) +
      response({
        id: "long",
        ts: at(6, 9, 1),
        model: "claude-haiku-5-5",
        usage: { input_tokens: 1, cache_read_input_tokens: 100_000, output_tokens: 0 },
      }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 1, now: NOW });

  // 100,000 at $0.01, then 1 at $0.50 plus 100,000 at $0.05.
  close(dollars(data.total.units), 0.001 + 0.0000005 + 0.005);
});

test("--json prints only the days and the week's dollars, for Home to read", () => {
  const { dir } = projects(),
    home = join(dir, "home"),
    folder = join(home, ".claude", "projects", "p");
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "a.jsonl"),
    response({ id: "msg_now", ts: new Date().toISOString(), usage: { input_tokens: 0, output_tokens: 1_000_000 } }),
  );
  const run = (...args) =>
    spawnSync(process.execPath, [join(here, "token-spend.mjs"), ...args], {
      encoding: "utf8",
      env: { ...process.env, HOME: home, USERPROFILE: home },
    });

  const found = JSON.parse(run("7", "--json").stdout);

  assert.equal(found.days, 7);
  assert.ok(found.dollars > 1, String(found.dollars));
  assert.deepEqual(Object.keys(found), ["days", "dollars"]);
  assert.equal(run("--json", "7").status, 2);
});

test("fast mode and US-only inference raise the price on the models they apply to", () => {
  const { dir, write } = projects();
  const million = { input_tokens: 1_000_000, output_tokens: 0 };
  write(
    "55555555-0000-0000-0000-000000000011.jsonl",
    response({ id: "fast-us", ts: at(6, 9), usage: { ...million, speed: "fast", inference_geo: "us" } }) +
      response({
        id: "us-new",
        ts: at(6, 9, 1),
        model: "claude-sonnet-4-6",
        usage: { ...million, inference_geo: "us" },
      }) +
      response({
        id: "us-old",
        ts: at(6, 9, 2),
        model: "claude-sonnet-4-5-20250929",
        usage: { ...million, inference_geo: "us" },
      }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 1, now: NOW });
  const cost = (model) => dollars(data.byModel.find((m) => m.label === model).units);

  // Opus 5.5 at $4, doubled for fast and 1.1x for the US; Sonnet 4.6 at $3 x 1.1;
  // Sonnet 4.5 predates the US multiplier.
  close(cost("claude-opus-5-5"), 8.8);
  close(cost("claude-sonnet-4-6"), 3.3);
  close(cost("claude-sonnet-4-5-20250929"), 3);
});

test("Opus 5.6, Sonnet 5.6 and Haiku 4.5 count toward the dollars", () => {
  const { dir, write } = projects();
  const usage = {
    input_tokens: 1_000_000,
    cache_creation_input_tokens: 2_000_000,
    cache_read_input_tokens: 1_000_000,
    output_tokens: 1_000_000,
    cache_creation: { ephemeral_5m_input_tokens: 1_000_000, ephemeral_1h_input_tokens: 1_000_000 },
  };
  const us = { input_tokens: 1_000_000, output_tokens: 0, inference_geo: "us" };
  write(
    "77777777-0000-0000-0000-000000000013.jsonl",
    response({ id: "opus", ts: at(6, 9), model: "claude-opus-5-6", usage }) +
      response({ id: "sonnet", ts: at(6, 9, 1), model: "claude-sonnet-5-6", usage }) +
      response({ id: "haiku", ts: at(6, 9, 2), model: "claude-haiku-4-5-20251001", usage }) +
      response({
        id: "opus-fast",
        ts: at(6, 9, 3),
        model: "us.anthropic.claude-opus-5-6",
        usage: { ...us, speed: "fast" },
      }) +
      response({ id: "haiku-us", ts: at(6, 9, 4), model: "claude-haiku-4-5", usage: us }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 1, now: NOW });
  const cost = (model) => dollars(data.byModel.find((m) => m.label === model).units);

  assert.equal(data.total.unpricedTokens, 0);
  close(cost("claude-opus-5-6"), 4 + 5 + 8 + 0.2 + 20);
  close(cost("claude-sonnet-5-6"), 2 + 2.5 + 4 + 0.1 + 10);
  close(cost("claude-haiku-4-5-20251001"), 1 + 1.25 + 2 + 0.1 + 5);
  // Fast doubles Opus 5.6 and US-only adds a tenth; Haiku 4.5 predates the US price.
  close(cost("us.anthropic.claude-opus-5-6"), 8.8);
  close(cost("claude-haiku-4-5"), 1);
});

test("pauses counts what HQ's workers read again after a pause, and what their check-ins cost", () => {
  const home = tempFolder("worker-pauses-");
  const chat = (name, rows) => {
    const file = join(home, ".claude", "projects", "shop", name);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, rows.join("\n"));
    utimesSync(file, new Date(NOW), new Date(NOW));
  };
  const brief = (text) =>
    JSON.stringify({ type: "user", timestamp: at(6, 9), message: { role: "user", content: text } });
  const step = (id, ts, { read = 0, wrote = 0, command } = {}) =>
    JSON.stringify({
      type: "assistant",
      timestamp: ts,
      message: {
        id,
        model: "claude-opus-5-5",
        usage: {
          cache_read_input_tokens: read,
          cache_creation_input_tokens: wrote,
          cache_creation: { ephemeral_5m_input_tokens: wrote },
        },
        content: command ? [{ type: "tool_use", id: `${id}-tool`, name: "Bash", input: { command } }] : [],
      },
    });
  chat("worker.jsonl", [
    brief("The cart opens at once.\n\nAsk HQ any questions in your closing message."),
    step("a", at(6, 9, 1), { wrote: 100_000 }),
    // Seven minutes on, the whole chat is written again: $0.50 at the five-minute price.
    step("b", at(6, 9, 8), { wrote: 100_000 }),
    // A check-in, written as two lines that carry the same usage: $0.02 of reading.
    step("c", at(6, 9, 9), { read: 100_000 }),
    step("c", at(6, 9, 9), { read: 100_000, command: "wait-for --job" }),
    // A pause that found the chat still cached, and one of two hours, which is no pause.
    step("d", at(6, 9, 20), { read: 100_000, command: "grep -rn 'wait-for --job' bin" }),
    step("e", at(6, 11, 20), { wrote: 100_000 }),
  ]);
  chat("mine.jsonl", [brief("A chat of my own."), step("m", at(6, 9, 1), { wrote: 100_000 })]);

  const data = workerPauses({ projectsDir: join(home, ".claude", "projects"), days: 1, now: NOW });

  assert.deepEqual([data.chats, data.steps, data.pauses, data.rereads, data.checkIns], [1, 5, 2, 1, 1]);
  close(dollars(data.rereadUnits), 0.5);
  close(dollars(data.checkInUnits), 0.02);
  close(dollars(data.units), 3 * 0.5 + 2 * 0.02);

  const said = spawnSync(process.execPath, [join(here, "token-spend.mjs"), "pauses", "soon"], { encoding: "utf8" });
  assert.equal(said.status, 2);
});
