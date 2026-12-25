import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { host } from "../../test/fake-host.mjs";
import { startOf } from "./on-pc.mjs";

const file = (path) => fileURLToPath(new URL(path, import.meta.url)),
  isWindows = process.platform === "win32";
// What a panel hands Herdr to start in Windows, for `command` with `args`.
async function handed(t, command, args) {
  const appHome = mkdtempSync(join(tmpdir(), "tc-on-pc-")).replaceAll("\\", "/"),
    got = {};
  t.after(() => rmSync(appHome, { recursive: true, force: true }));
  host.reset({
    appHome,
    settings: { wsl: "Tux" },
    run: async (program, all) => {
      const its = all.at(-1).replaceAll("\\", "/"); // This runs on Linux too.
      Object.assign(got, { program, all, request: readFileSync(its, "utf8") });
      writeFileSync(`${its}.out`, '{ "code": 0, "stdout": "", "stderr": "" }');
    },
  });
  const { onPc } = await import(`../../shared/where.js?${Math.random()}`);
  await onPc(command, args);
  const request = join(appHome, "request");
  writeFileSync(request, got.request);
  return { program: got.program, args: [...got.all.slice(0, -2), file("./on-pc.jscript"), request], request };
}
// Every window that shows while it runs (../../test/new-windows.ps1).
const shows = (program, args) => {
  const said = spawnSync("pwsh", ["-NoProfile", "-File", file("../../test/new-windows.ps1"), program, ...args], {
      encoding: "utf8",
      windowsHide: true,
    }),
    lines = said.stdout.trim().split(/\r?\n/);
  return { code: lines.at(-1), windows: lines.slice(0, -1), stderr: said.stderr };
};

test("what a panel starts in Windows has no console, which Herdr would show as a window", async (t) => {
  const { program } = await handed(t, "reg", ["query", "HKCU\\Console"]);
  assert.equal(program, "C:\\Windows\\System32\\wscript.exe");
  if (!isWindows) return;
  const kind = (path) => {
    const bytes = readFileSync(path);
    return bytes.readUInt16LE(bytes.readUInt32LE(0x3c) + 0x5c); // 2 has windows of its own, and 3 gets a console.
  };
  assert.deepEqual([kind(program), kind("C:\\Windows\\System32\\reg.exe")], [2, 3]);
});

test("no window shows while it asks Windows, not for a moment, and the answer is there", async (t) => {
  const { program, args, request } = await handed(t, "reg", [
    "query",
    "HKCU\\Control Panel\\Desktop",
    "/v",
    "UserPreferencesMask",
  ]);
  if (!isWindows) return;
  const { code, windows, stderr } = shows(program, args);
  assert.deepEqual([windows, code], [[], "code 0"], stderr);
  assert.match(JSON.parse(readFileSync(`${request}.out`, "utf8")).stdout, /REG_BINARY/);
  // The same question asked straight does show one, so this check would see it. Only where nobody sits at the screen.
  if (process.env.CI)
    assert.notDeepEqual(shows("C:\\Windows\\System32\\reg.exe", ["query", "HKCU\\Console"]).windows, []);
});

test("a name with a comma reaches Explorer whole, which takes one for the end of a name", () => {
  const [program, args, { windowsVerbatimArguments }] = startOf("explorer.exe", ["C:\\a b,c.pdf"]);
  assert.deepEqual([program, args, windowsVerbatimArguments], ["explorer.exe", ['"C:\\a b,c.pdf"'], true]);
  assert.throws(() => startOf("explorer.exe", ['a" /select,b']), /quote/);
  assert.deepEqual(startOf("reg", ['a "b"']), ["reg", ['a "b"'], { windowsVerbatimArguments: false }]);
});
