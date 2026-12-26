// Tests for like-node.mjs, with small test files of its own. Run: bun test ./herdr-app/test/like-node.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { tempFolder } from "./temp-folder.mjs";

const dir = tempFolder("like-node-");
writeFileSync(
  join(dir, "bunfig.toml"),
  `[test]\npreload = [${JSON.stringify(fileURLToPath(new URL("like-node.mjs", import.meta.url)))}]\n`,
);
// What Bun says of a file with this in a test, and whether it passed.
function run(body, first = "", env = {}) {
  writeFileSync(
    join(dir, "it.test.mjs"),
    `import { test } from "node:test";\n${first}\ntest("it", async () => {\n${body}\n});\n`,
  );
  const { status, stdout, stderr } = spawnSync(process.execPath, ["test", "./it.test.mjs"], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  return { passes: status === 0, says: `${stdout}\n${stderr}` };
}

const only = { skip: !process.versions.bun && "it changes nothing for Node" };
test("a file that leaves something running fails, and says what", only, () => {
  const { passes, says } = run(
    `spawn(process.execPath, ["-e", "setTimeout(() => {}, 15_000)", "left behind"]);
     createServer().listen(0, "127.0.0.1");
     setInterval(() => {}, 1000);`,
    `import { spawn } from "node:child_process"; import { createServer } from "node:http";`,
  );
  assert.ok(!passes);
  const left = /^error: the file is over and still running: (.*)/m.exec(says)?.[1] ?? says;
  assert.match(left, /the program .*left behind, a server, a setInterval .*it\.test\.mjs/);
});

test("what ended, or was let go, is nothing left running", only, () => {
  const { passes, says } = run(
    `spawnSync(process.execPath, ["-e", "0"]);
     spawn(process.execPath, ["-e", "0"]);
     spawn(process.execPath, ["-e", "setTimeout(() => {}, 2000)"], { stdio: "ignore" }).unref();
     const server = createServer().listen(0, "127.0.0.1", () => server.close());
     clearInterval(setInterval(() => {}, 1000));
     setInterval(() => {}, 1000).unref();`,
    `import { spawn, spawnSync } from "node:child_process"; import { createServer } from "node:net";`,
  );
  assert.ok(passes, says);
});

// GitHub's computers are on UTC, so this says something only on one that isn't.
test("a test is in the same time zone as the programs it starts", only, () => {
  const { passes, says } = run(
    `const zone = "[Intl.DateTimeFormat().resolvedOptions().timeZone, new Date(0).getHours()].join()";
     const theirs = execFileSync(process.execPath, ["-p", zone], { encoding: "utf8" }).trim();
     if (eval(zone) !== theirs) throw new Error(eval(zone) + " here and there " + theirs);
     if (process.env.TZ) throw new Error("they're told of it: " + process.env.TZ);`,
    `import { execFileSync } from "node:child_process";`,
    { TZ: undefined },
  );
  assert.ok(passes, says);
});

test("what goes wrong after the last test still fails the file", only, () => {
  const { passes, says } = run(`setTimeout(() => { throw new Error("too late"); }, 300);`);
  assert.ok(!passes, says);
  assert.match(says, /too late/);
});

test("the home folder is the one the environment names by then", only, () => {
  const [one, two] = ["one", "two"].map((name) => join(dir, name));
  mkdirSync(one);
  const { passes, says } = run(
    `for (const home of ${JSON.stringify([one, two])}) {
       process.env.HOME = process.env.USERPROFILE = home;
       if (homedir() !== home || os.homedir() !== home) throw new Error("still " + homedir());
     }`,
    `import os, { homedir } from "node:os"; homedir();`,
  );
  assert.ok(passes, says);
});
