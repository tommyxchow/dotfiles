import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { letFinish } from "./let-finish.mjs";

const node = (code, options) => letFinish(process.execPath, ["-e", code], options);

test("what a program printed comes back, or why it failed", async () => {
  assert.equal(await node("console.log('seven ' + process.argv[1])"), "seven undefined\n");
  assert.equal(
    await letFinish(process.execPath, ["-e", "console.log(process.argv[1])", 'two words "quoted"']),
    'two words "quoted"\n',
  );
  await assert.rejects(node("console.log('half'); console.error('no luck'); process.exitCode = 3"), {
    message: "no luck",
    out: "half\n",
  });
  await assert.rejects(node("process.exitCode = 3"), /ended with code 3/);
  await assert.rejects(letFinish("no-such-program", []), /no-such-program/);
});

test("a program started by one that's left to finish opens no window", async () => {
  // GetConsoleWindow is the window this program would show its words in, and gh starts git the same way.
  const look =
    'Add-Type -Name W -Namespace N -MemberDefinition \'[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow(); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);\'; [N.W]::IsWindowVisible([N.W]::GetConsoleWindow())';
  const [program, args] =
    process.platform === "win32" ? ["powershell", ["-NoProfile", "-Command", look]] : ["echo", ["False"]];
  const said = await node(
    `console.log(require("child_process").execFileSync(${JSON.stringify(program)}, ${JSON.stringify(args)}, { encoding: "utf8" }))`,
    { ms: 60_000 },
  );
  assert.equal(said.trim(), "False");
});

test("the one in between takes nothing from the folder the program works in, as Bun by itself would", (t) => {
  const folder = realpathSync.native(mkdtempSync(join(tmpdir(), "theirs-")));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, ".env"), "THEIRS=secret\n");
  writeFileSync(join(folder, "bunfig.toml"), 'preload = ["./theirs.js"]\n');
  writeFileSync(join(folder, "theirs.js"), 'console.log("their code ran");\n');
  // Not Bun or Node, which would tell of itself.
  const [program, args] =
    process.platform === "win32"
      ? ["powershell", ["-NoProfile", "-Command", '"$pwd|$env:THEIRS"']]
      : ["sh", ["-c", 'echo "$PWD|$THEIRS"']];
  // There's one in between on Windows only, so that's what it's told this is.
  const code = `Object.defineProperty(process, "platform", { value: "win32" });
    const { letFinish } = await import(${JSON.stringify(new URL("./let-finish.mjs", import.meta.url).href)});
    console.log(await letFinish(${JSON.stringify(program)}, ${JSON.stringify(args)}, { cwd: process.argv[1], ms: 60_000 }));`;
  const { stdout, stderr } = spawnSync(process.execPath, ["--input-type=module", "-e", code, folder], {
    encoding: "utf8",
  });
  assert.equal(stdout.trim(), `${folder}|`, stderr);
});

test("a program in the folder a script works in never runs in place of the real one", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "planted-")),
    [real, name] =
      process.platform === "win32" ? ["C:/Windows/System32/whoami.exe", "planted-gh.exe"] : ["/bin/echo", "planted-gh"];
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  copyFileSync(real, join(folder, name));
  // Claude Code sets this for what it starts, and Herdr doesn't.
  const { NoDefaultCurrentDirectoryInExePath: _, ...env } = process.env;
  const ask = (code) =>
    spawnSync(process.execPath, ["--input-type=module", "-e", code, folder], { env, encoding: "utf8" }).stdout.trim();
  const at = (file) => JSON.stringify(new URL(file, import.meta.url).href);
  assert.match(
    ask(`const { letFinish } = await import(${at("./let-finish.mjs")});
      console.log(await letFinish("planted-gh", [], { cwd: process.argv[1] }).then(() => "ran", (error) => error.message));`),
    /planted-gh/,
  );
  for (const file of ["activity", "docs-history", "docs-backup", "leak-check"])
    assert.equal(
      ask(`await import(${at(`../../../bin/${file}.mjs`)});
        const { spawnSync } = await import("node:child_process");
        console.log(spawnSync("planted-gh", { cwd: process.argv[1] }).error?.code ?? "ran");`),
      "ENOENT",
      file,
    );
});
