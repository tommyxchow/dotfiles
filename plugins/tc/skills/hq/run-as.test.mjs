// Tests for run-as.mjs. Run: node --test plugins/tc/skills/hq/run-as.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { requestOf } from "./run-as.mjs";

const argv = (...words) => requestOf(["--bg", ...words], { CLAUDE_CONFIG_DIR: "/c2" }).params.argv;
const off = '{"remoteControlAtStartup":false}';

test("a Claude started this way stays off Tommy's phone unless its caller says otherwise", () => {
  assert.deepEqual(argv("claude", "--name", "test-k1"), ["claude", "--settings", off, "--name", "test-k1"]);
  assert.deepEqual(argv("/usr/bin/claude.exe"), ["/usr/bin/claude.exe", "--settings", off]);
  // Settings of its own keep what they hold.
  assert.deepEqual(argv("claude", "--settings", '{"model":"haiku"}', "hi"), [
    "claude",
    "--settings",
    '{"model":"haiku","remoteControlAtStartup":false}',
    "hi",
  ]);
  const on = '{"remoteControlAtStartup":true}';
  assert.deepEqual(argv("claude", "--settings", on), ["claude", "--settings", on]);
  // A settings file is the caller's to write, and another program takes none of it.
  assert.deepEqual(argv("claude", "--settings", "s.json"), ["claude", "--settings", "s.json"]);
  assert.deepEqual(argv("bash", "quit.sh"), ["bash", "quit.sh"]);
});
