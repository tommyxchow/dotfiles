import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { carry, helpers } from "./carry.mjs";

test("the helpers run where they were sent, a changed one beside the old, and a forgotten version goes", async (t) => {
  const at = mkdtempSync(join(tmpdir(), "tc-carry-"));
  t.after(() => rmSync(at, { recursive: true, force: true }));
  const put = (path, text) => {
    mkdirSync(join(at, path, ".."), { recursive: true });
    writeFileSync(join(at, path), text);
  };
  put(
    "mods/tc-one/say.mjs",
    'import { word } from "./shared/word.js";\nimport { more } from "../tc-two/more.mjs";\nconsole.log(word, more);',
  );
  put("mods/tc-one/shared/word.js", 'export const word = "héllo";');
  put("mods/tc-two/more.mjs", "export const more = 1;");
  put("mods/tc-two/main.js", "the panel itself");
  put("mods/someone-elses/say.mjs", "not ours");

  // The other side is this computer, with a home of its own.
  const env = { ...process.env, HOME: join(at, "home"), USERPROFILE: join(at, "home") };
  mkdirSync(env.HOME);
  const starter = join(at, "there.mjs");
  writeFileSync(
    starter,
    `import { spawnSync } from "node:child_process"; const [, , , ...args] = process.argv;
     process.exitCode = spawnSync(process.execPath, args, { stdio: "inherit", env: { ...process.env, HOME: ${JSON.stringify(env.HOME)}, USERPROFILE: ${JSON.stringify(env.HOME)} } }).status;`,
  );
  const send = () => carry(["box"], helpers(join(at, "mods")), [process.execPath, [starter]]);

  const first = await send();
  const said = spawnSync(process.execPath, [join(first, "tc-one/say.mjs")], { encoding: "utf8" });
  assert.equal(said.stdout, "héllo 1\n", said.stderr);
  assert.deepEqual(readdirSync(first).sort(), ["tc-one", "tc-two"]);
  assert.deepEqual(readdirSync(join(first, "tc-two")), ["more.mjs"]);
  assert.equal(await send(), first);

  put("mods/tc-two/more.mjs", "export const more = 2;");
  const second = await send();
  assert.notEqual(second, first);
  assert.ok(existsSync(first), "a panel that still runs the old version keeps it");

  utimesSync(first, new Date(0), new Date(0));
  await send();
  assert.deepEqual([existsSync(first), existsSync(second)], [false, true]);

  await assert.rejects(
    carry(["box"], {}, [process.execPath, ["-e", "console.error('no such machine'); process.exit(3)"]]),
    {
      message: "no such machine",
    },
  );
});
