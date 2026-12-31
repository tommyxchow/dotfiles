// Tests for what Codex runs as a turn ends, each in a throwaway home folder. Run: node --test codex/hooks.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { answerTo } from "../bin/codex-docs.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const script = new URL("../bin/docs-history.mjs", import.meta.url),
  handlers = JSON.parse(fs.readFileSync(new URL("./hooks.json", import.meta.url), "utf8")).hooks.Stop.flatMap(
    ({ hooks }) => hooks,
  );
process.env.GIT_TEMPLATE_DIR = "";

const TURN = "turn-2",
  LOG = ["**December 28.** The pool is new.", "**December 29.** The door is.", "**December 30.** The roof is."],
  doc = (...more) =>
    `# The house\n\n## Where it stands\n\nThe house is done.\n\n## The rooms\n\n${more.join("\n\n")}\n`,
  call = (input) => ({ type: "response_item", payload: { type: "custom_tool_call", name: "exec", input } }),
  opens = (turn_id, at) => ({
    timestamp: new Date(at).toISOString(),
    type: "event_msg",
    payload: { type: "task_started", turn_id },
  });

function home(t) {
  const dir = tempFolder("codex-hooks-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, XDG_STATE_HOME: path.join(dir, ".local", "state") },
    bin = path.join(dir, ".local", "bin");
  const h = {
    dir,
    history: path.join(dir, ".local", "state", "docs-history"),
    failures: () => fs.readFileSync(path.join(h.history, "docs-history.failures"), "utf8").trim().split("\n"),
    write(file, text, at) {
      const full = path.join(dir, "docs", file);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, text);
      if (at) fs.utimesSync(full, new Date(at), new Date(at));
    },
    subject: () =>
      execFileSync("git", ["-C", path.join(dir, "docs"), "log", "-1", "--format=%s%n%b"], { encoding: "utf8", env }),
    // Both commands as Codex starts them: through cmd or sh, in the session's folder, with the turn as JSON.
    stop(lines, input = {}) {
      const transcript = path.join(dir, "rollout.jsonl");
      fs.writeFileSync(transcript, lines.map((line) => JSON.stringify(line)).join("\n"));
      const turn = JSON.stringify({
        session_id: "thr_1",
        turn_id: TURN,
        cwd: dir,
        transcript_path: transcript,
        hook_event_name: "Stop",
        stop_hook_active: false,
        last_assistant_message: "Done.",
        ...input,
      });
      return handlers.map(({ command }) => {
        const [shell, args] =
          process.platform === "win32" ? ["cmd.exe", ["/C", `"${command}"`]] : ["/bin/sh", ["-c", command]];
        const { status, stdout, stderr } = spawnSync(shell, args, {
          input: turn,
          cwd: dir,
          env,
          encoding: "utf8",
          windowsVerbatimArguments: true,
        });
        assert.deepEqual([status, stderr], [0, ""]);
        return stdout;
      });
    },
  };
  h.write("nav/plan.md", doc());
  execFileSync(process.execPath, [fileURLToPath(script), "init"], { env });
  // The installer links this name to the script; an import stands in where links need a privilege.
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "docs-history"), `import(${JSON.stringify(script.href)});`);
  return h;
}

test("a turn that piles up a doc saves it, and Codex is told once what to fix", (t) => {
  const h = home(t),
    began = Date.now() - 60_000,
    lines = [opens(TURN, began), call("Add-Content ~\\docs\\house\\plan.md $note")];
  h.write("house/plan.md", doc(...LOG));
  const [saved, checked] = h.stop(lines);
  assert.equal(saved, "");
  assert.match(h.subject(), /^house\/plan\.md added, saved when a Codex session in .+ finished a turn/);
  const { decision, reason } = JSON.parse(checked);
  assert.equal(decision, "block");
  assert.match(reason, /house\/plan\.md/);
  assert.match(reason, /^9: 3 notes open with a day, like a log\./m);
  // Codex goes on from that, and its next stop is let go whatever the doc is like.
  assert.deepEqual(h.stop(lines, { stop_hook_active: true }), ["", ""]);
  h.write("house/plan.md", doc("The pool, the door and the roof are new."));
  assert.deepEqual(h.stop(lines), ["", ""]);
});

test("a doc is this turn's only when it changed since the turn began and one of its commands names it", (t) => {
  const h = home(t),
    began = Date.now() - 60_000,
    told = (lines) => h.stop(lines)[1];
  h.write("house/plan.md", doc(...LOG));
  h.write("old/plan.md", doc(...LOG), began - 60_000);
  assert.equal(told([opens(TURN, began), call("cat ~/docs/nav/plan.md ~/docs/old/plan.md")]), "");
  assert.equal(told([opens(TURN, began), call("cat ~/docs/house-two/plan.md")]), "");
  assert.equal(told([opens("turn-1", began), call("cat ~/docs/house/plan.md"), opens(TURN, began)]), "");
  for (const input of [
    "cd ~/docs/house && node pins.mjs plan.md",
    'fs.writeFileSync(path.join(home, "docs", "house", "plan.md"), text)',
    "*** Update File: C:\\\\Users\\\\me\\\\docs\\\\house\\\\plan.md",
  ])
    assert.match(told([opens(TURN, began), call(input)]), /house\/plan\.md/, input);
});

test("what goes wrong stays out of the turn and in a short log", (t) => {
  const h = home(t);
  assert.deepEqual(h.stop([], { transcript_path: null }), ["", ""]);
  h.write("house/plan.md", doc(...LOG));
  fs.writeFileSync(path.join(h.history, "index.lock"), "");
  fs.rmSync(path.join(h.history, "HEAD"));
  fs.mkdirSync(path.join(h.history, "HEAD"));
  assert.deepEqual(h.stop([opens(TURN, Date.now())]), ["", ""]);
  assert.match(h.failures().at(-1), /^\d{4}-\S+ hook: \S/);
  fs.writeFileSync(path.join(h.history, "docs-history.failures"), "an older one\n".repeat(500));
  h.stop([]);
  assert.ok(h.failures().length <= 200);
  // Even a script that can't load, as in the middle of an update.
  fs.writeFileSync(
    path.join(h.dir, ".local", "bin", "docs-history"),
    'import("./gone.mjs").catch(() => {});\nthrow new Error("half an update");',
  );
  assert.deepEqual(h.stop([]), ["", ""]);
  assert.match(h.failures().at(-1), /half an update/);
});

test("a check that runs out of time or breaks is noted, and what the others found is still told", (t) => {
  const h = home(t),
    transcript_path = path.join(h.dir, "rollout.jsonl"),
    names = ["a", "b", "c"].map((name) => `${name}/plan.md`),
    results = [
      { status: 1, stdout: "", stderr: "it broke" },
      { status: 1, stdout: "9: a log" },
      { error: new Error("ETIMEDOUT") },
    ],
    noted = [];
  for (const file of names) h.write(file, doc());
  const lines = [opens(TURN, Date.now() - 60_000), call(names.map((file) => `cat ~/docs/${file}`).join("; "))];
  fs.writeFileSync(transcript_path, lines.map((line) => JSON.stringify(line)).join("\n"));
  const answer = answerTo({ transcript_path, turn_id: TURN }, path.join(h.dir, "docs"), {
    note: (err) => noted.push(err.message),
    check: () => results.shift(),
  });
  assert.match(JSON.parse(answer).reason, /b\/plan\.md, by line:\n9: a log/);
  assert.deepEqual(noted, ["a/plan.md wasn't checked: it broke", "c/plan.md wasn't checked: ETIMEDOUT"]);
});

test("before the installer ran, both commands do nothing", (t) => {
  const h = home(t);
  fs.rmSync(path.join(h.dir, ".local", "bin"), { recursive: true });
  h.write("house/plan.md", doc(...LOG));
  assert.deepEqual(h.stop([opens(TURN, 0), call("cat ~/docs/house/plan.md")]), ["", ""]);
});
