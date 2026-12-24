import { test } from "node:test";
import assert from "node:assert/strict";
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
  await assert.rejects(letFinish("no-such-program", []), /ENOENT/);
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
