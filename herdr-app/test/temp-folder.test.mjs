// Runs real test processes that end badly, in a Temp of their own, and looks at what they leave.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { tempFolder } from "./temp-folder.mjs";

const helper = JSON.stringify(new URL("temp-folder.mjs", import.meta.url).href);
const run = (temp, body) => [
  ["--input-type=module", "-e", `import { tempFolder } from ${helper};\n${body}`],
  { encoding: "utf8", env: { ...process.env, TMPDIR: temp, TEMP: temp, TMP: temp } },
];

test("what a killed run left goes with the next one, and nothing else does", async (t) => {
  const temp = tempFolder("temp-folder-");
  const hang = `const dir = tempFolder("probe-"); (await import("node:fs")).writeFileSync(dir + "/kept.txt", "x"); console.log(dir); setInterval(() => {}, 1000);`;
  const start = async () => {
    const child = spawn(process.execPath, ...run(temp, hang));
    t.after(() => child.kill("SIGKILL"));
    return { child, dir: String((await once(child.stdout, "data"))[0]).trim() };
  };
  const killed = await start(),
    justKilled = await start(),
    running = await start();
  for (const { child } of [killed, justKilled]) {
    child.kill("SIGKILL");
    await once(child, "exit");
  }
  assert.ok(existsSync(killed.dir), "a killed run can't clean up after itself");
  // Names no run of ours gives, so they could be anyone's.
  const others = ["docs-test-abc123", `tc-tests-${killed.child.pid}`, `my-tc-tests-${killed.child.pid}-abc123`];
  for (const name of others) {
    mkdirSync(join(temp, name));
    writeFileSync(join(temp, name, "theirs.txt"), "x");
  }

  const longAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  for (const name of readdirSync(temp))
    if (join(temp, name) !== dirname(justKilled.dir)) utimesSync(join(temp, name), longAgo, longAgo);

  const failed = spawnSync(process.execPath, ...run(temp, `tempFolder("probe-"); throw new Error("a failing test");`));
  assert.equal(failed.status, 1);
  assert.ok(existsSync(join(running.dir, "kept.txt")), "one that still runs keeps its folder");
  assert.ok(
    existsSync(join(justKilled.dir, "kept.txt")),
    "one killed just now may have left a program running in there",
  );
  for (const name of others) assert.ok(existsSync(join(temp, name, "theirs.txt")), name);
  assert.equal(readdirSync(temp).length, others.length + 2, "the old killed one and the failed one are gone");
});
