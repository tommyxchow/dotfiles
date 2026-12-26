// Runs run-list.mjs, which runs the command of the board's second list, with programs of this computer's own Node.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tempFolder } from "../../test/temp-folder.mjs";

const LIST = fileURLToPath(new URL("run-list.mjs", import.meta.url)),
  run = (ms, ...command) =>
    new Promise((done) =>
      execFile(process.execPath, [LIST, String(ms), ...command], (err, stdout, stderr) =>
        done({ code: err?.code ?? 0, stdout, stderr }),
      ),
    ),
  node = (ms, code, ...args) => run(ms, process.execPath, "-e", code, ...args);

test("it says what the program said, and its arguments get there as they are", async () => {
  const args = ["two words", "$HOME; echo no", "a'b\"c"];
  assert.deepEqual(await node(20_000, "console.log(JSON.stringify(process.argv.slice(1)))", ...args), {
    code: 0,
    stdout: `${JSON.stringify(args)}\n`,
    stderr: "",
  });
  assert.deepEqual(await node(20_000, "console.error('no network'); process.exit(3)"), {
    code: 3,
    stdout: "",
    stderr: "no network\n",
  });
});

test("one that isn't there says so", async () => {
  const { code, stderr } = await run(20_000, "no-such-program-here");
  assert.equal(code, 1);
  assert.match(stderr, /no-such-program-here/);
});

test("at the limit it ends with what it started, and one that never stops printing ends sooner", async () => {
  const file = join(tempFolder("run-list-"), "beats");
  writeFileSync(file, "");
  // A program that hangs on one of its own, which writes for as long as it lives.
  const child = `setInterval(() => require("fs").appendFileSync(${JSON.stringify(file)}, "."), 20)`,
    { code, stderr } = await node(
      1500,
      `require("child_process").spawn(process.execPath, ["-e", ${JSON.stringify(child)}]); setInterval(() => {}, 1000)`,
    );
  assert.equal(code, 1);
  assert.match(stderr, /longer than 2 seconds/);
  await new Promise((done) => setTimeout(done, 200));
  assert.ok(existsSync(file));
  const beats = readFileSync(file, "utf8").length;
  assert.ok(beats > 0, "it had begun");
  await new Promise((done) => setTimeout(done, 300));
  assert.equal(readFileSync(file, "utf8").length, beats, "and nothing of it is left");
  const flood = await node(20_000, "const more = () => process.stdout.write('x'.repeat(1 << 20), more); more()");
  assert.deepEqual([flood.code, flood.stdout], [1, ""]);
  assert.match(flood.stderr, /far more than a board shows/);
});
