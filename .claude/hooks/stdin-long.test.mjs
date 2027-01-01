// What stdin.test.mjs checks of long commands, ones Claude Code can't read, and what settings.json itself runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { tempFolder } from "../../herdr-app/test/temp-folder.mjs";
import { PATIENCE } from "../../herdr-app/test/patience.mjs";
import { bin, decision, feed, feedBeside, here, settings, told, up } from "./stdin.fixture.mjs";

const guards = fs.readdirSync(here).filter((name) => name.endsWith(".sh") && !name.endsWith(".test.sh"));
// A long heredoc with a few multibyte characters and the same fragments as
// two shell scripts around a delete used up the hook's whole 45 seconds.
for (const [kb, width] of [
  [25, 80],
  [33, 256],
]) {
  test(`settings: a ${kb} KB heredoc mentioning rm finishes in half the hook timeout`, () => {
    const line = "A sample line for the catalog.".padEnd(width - 1) + "\n";
    const chunk = line.repeat(Math.floor((kb * 1024) / (6 * width)));
    const start = `cat <<'NOTE'\n${chunk}brush colors\n${chunk}music room\n${chunk}café\n${chunk}form letter\n${chunk}fresh fruit\n`;
    const end = "\npublic library\nNOTE";
    const command = start + "x".repeat(kb * 1024 - Buffer.byteLength(start + end)) + end;
    const before = performance.now();
    const result = feed("settings", command, { SHELL: "/bin/bash" });
    const ms = performance.now() - before;
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], told(result));
    assert.ok(ms < settings.hooks.PreToolUse[0].hooks[0].timeout * 500, `${kb} KB took ${ms} ms`);
  });
}
test("settings: a 33 KB list of 40-character shell lines finishes before glob retries pile up", () => {
  const start = "cat <<'NOTE'\nalarm: ready\n";
  const line = "bash -c run".padEnd(39) + "\n";
  const end = "\nNOTE";
  const room = 33 * 1024 - start.length - end.length;
  const command = start + line.repeat(Math.floor(room / line.length)).padEnd(room) + end;
  const before = performance.now();
  const result = feed("settings", command, { SHELL: "/bin/bash" });
  const ms = performance.now() - before;
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], told(result));
  // The simulated Bash 3.2 matcher took 9.5 to 14.5 seconds on this shape.
  assert.ok(ms < 5000, `33 KB list took ${ms} ms`);
});
for (const remove of ["rm", "rmdir"]) {
  test(`settings: ${remove} between two shell scripts still stops after a long heredoc`, () => {
    const command = `cat <<'NOTE'\n${"page\n".repeat(6800)}NOTE\nbash -c "echo hi"; ${remove} /tmp/example; bash -c "\\$REPO/try.sh down"`;
    const result = feed("settings", command, { SHELL: "/bin/bash" });
    assert.equal(result.status, 2, told(result));
    assert.match(result.stderr, /command of its own/);
  });
}
test("settings: text Claude Code can't read is blocked with no delete in it", () => {
  for (const text of ["$${HOME}", "$$(printf 1)"]) {
    const result = feed("settings", `echo "a ${text}"`);
    assert.equal(result.status, 2, told(result));
    assert.match(result.stderr, /can't read/);
  }
});
test("settings: a long list after a literal dollar pair needs no shell parsing", () => {
  const command = "echo '$${n}' " + "x ".repeat(30 * 1024);
  const before = performance.now();
  const result = feed("settings", command, { SHELL: "/bin/bash" });
  const ms = performance.now() - before;
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], told(result));
  assert.ok(ms < 5000, `60 KB list took ${ms} ms`);
});
test("settings: a script argument can spell a delete only after unquoting", () => {
  const command = `echo '$\${n}' ${"x".repeat(11000)}; echo -c r""m\\ *`;
  const result = feed("settings", command, { SHELL: "/bin/bash" });
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /which folder `\*`/);
});
test("settings: a bad NODE_OPTIONS leaves both deletion decisions unchanged", () => {
  for (const [command, status] of [
    ["rm -f $D/a/b", 0],
    ["rm -f $D/*", 2],
  ]) {
    const expected = feed("settings", command, { SHELL: "/bin/bash" });
    assert.equal(expected.status, status, told(expected));
    for (const NODE_OPTIONS of ["--no-such", "--require=./missing-module.cjs"]) {
      const result = feed("settings", command, { SHELL: "/bin/bash", NODE_OPTIONS });
      assert.deepEqual(
        [result.status, result.stdout, result.stderr],
        [status, expected.stdout, expected.stderr],
        told(result),
      );
    }
  }
});
test("settings: a slow deletion check blocks even if it printed an answer", () => {
  const slow = path.join(bin, "slow-home");
  const hooks = path.join(slow, ".claude", "hooks");
  fs.cpSync(here, hooks, { recursive: true });
  // Outlive the assertion below: Git Bash's timeout used to report a timeout
  // only after the native jq had finished on its own.
  fs.writeFileSync(path.join(hooks, "rm-guard.jq"), '"end", (now as $start | until(now > $start + 300; .) | empty)\n');
  const before = performance.now();
  const result = feed("settings", "rm *", { SHELL: "/bin/bash", HOME: up(slow) });
  const ms = performance.now() - before;
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /deletion check took too long/);
  assert.match(result.stderr, /short.*busy.*run it again/);
  assert.ok(ms < 15000, `slow check took ${ms} ms`);
  if (process.platform === "win32") {
    // Only the jq reading the copy under this test's unique folder.
    const remaining = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Get-CimInstance Win32_Process -Filter "Name='jq.exe'" -ErrorAction Stop |
          Where-Object { $_.CommandLine -like "*$env:GUARD_TEST_FOLDER*" } | Select-Object -ExpandProperty ProcessId`,
      ],
      { encoding: "utf8", timeout: PATIENCE, env: { ...process.env, GUARD_TEST_FOLDER: path.basename(bin) } },
    );
    assert.equal(remaining.trim(), "", `jq still running: ${remaining}`);
  }
});
test("settings: a Bash command that doesn't parse is blocked", () => {
  const result = feed("settings", "echo BROKEN");
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /doesn't parse/);
});
test("settings: a piped check whose exit code is used is blocked", () => {
  const result = feed("settings", "node --test a.test.mjs | tail -5 && git commit -m x");
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /set -o pipefail/);
});
test("settings: a command past the first read is still checked", () => {
  const result = feed("settings", `echo "${"é ".repeat(6000)}"; npm install`, {}, ["pnpm-lock.yaml"]);
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /pnpm project/);
});
for (const tool of ["Bash", "PowerShell"]) {
  test(`settings: a worker's command for the real window is blocked through ${tool}`, () => {
    const env = { HC_TERMINAL_ID: "t-worker", HERDR_APP_HOME: "" };
    const result = feed("settings", "herdr-app do tab.close --id tb1", env, [], tool);
    assert.equal(result.status, 2, told(result));
    assert.match(result.stderr, /user's own window/);
  });
}
test("settings: every guard a command trips is heard", () => {
  const result = feed("settings", "npm install && git push origin main", { HC_TERMINAL_ID: "t-worker" }, [
    "pnpm-lock.yaml",
  ]);
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /pnpm project/);
  assert.match(result.stderr, /git push origin <sha>:main/);
});
// Claude Code drops all a hook said once its time is up, and gh waits on the network.
test("settings: a blocked push is said without asking GitHub", () => {
  const asked = path.join(bin, "asked").replaceAll("\\", "/");
  const result = feed("settings", "gh pr merge 7; git push origin main", {
    HC_TERMINAL_ID: "t-worker",
    GH_ASKED: asked,
  });
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /git push origin <sha>:main/);
  assert.ok(!fs.existsSync(asked), "it asked gh");
  // The same fake gh does leave its mark when it's asked.
  feed("settings", "gh pr merge 7", { GH_ASKED: asked });
  assert.ok(fs.existsSync(asked));
});
// A pull changes the settings, a link into the repo, at once, but only install.sh links a new hook.
test("settings: the repo's own guards stand in until the installer links guards.sh", () => {
  const fresh = path.join(bin, "fresh");
  fs.mkdirSync(path.join(fresh, ".claude"), { recursive: true });
  fs.symlinkSync(path.join(here, "..", "settings.json"), path.join(fresh, ".claude", "settings.json"), "file");
  const result = feed("settings", "npm install", { HOME: fresh.replaceAll("\\", "/") }, ["pnpm-lock.yaml"]);
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /pnpm project/);
});
test("settings: an ordinary command runs with nothing said", () => {
  const result = feed("settings", "git status --short && ls");
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
});
