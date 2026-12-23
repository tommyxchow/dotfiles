// Tests for setup.mjs, against a stand-in `hex`, never the real one. Run: node --test hex/setup.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { nodeAs } from "../herdr-app/test/node-as.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const SCRIPT = fileURLToPath(new URL("setup.mjs", import.meta.url));
const { settings: ours, words } = JSON.parse(readFileSync(new URL("setup.json", import.meta.url), "utf8"));
const windows = process.platform === "win32";

// Hex as its docs/cli.md describes it: it keeps its settings in state.json and answers in JSON.
function fakeHex(file) {
  const { basename } = require("node:path"), fs = require("node:fs");
  if (!/^hex(\.com)?$/i.test(basename(process.argv0))) return;
  // Node reads the first word as a script to run, so it comes back as a full path.
  const [first, ...rest] = process.argv.slice(1).filter((arg) => arg !== "--json");
  const args = [basename(first), ...rest], state = JSON.parse(fs.readFileSync(file, "utf8"));
  const answer = (reply, code = 0) => {
    fs.writeFileSync(file, JSON.stringify(state));
    process.stdout.write(JSON.stringify(reply));
    process.exit(code);
  };
  const done = (changed) => answer({ status: "done", changed });
  if (!state.running) answer({ status: "error", code: "not-running", message: "Hex isn't running" }, 3);
  if (args[0] === "settings" && args[1] === "list") {
    answer({ status: "settings", settings: Object.entries(state.settings).map(([key, value]) => ({ key, value, writable: !state.missing.includes(key) })) });
  }
  if (args[0] === "settings" && args[1] === "set") {
    if (state.quitsAt === args[2]) { state.running = false; answer({ status: "error", message: "Hex isn't running" }, 3); }
    if (state.refuses === args[2]) answer({ status: "error", code: "shortcut-in-use", message: "another shortcut uses that" }, 1);
    const value = args[3] === "true" ? true : args[3], changed = state.settings[args[2]] !== value;
    state.settings[args[2]] = value;
    done(changed);
  }
  if (args[0] === "launch-at-login") {
    const changed = !state.login;
    state.login = true;
    answer({ status: "done", changed, message: state.approval ?? "Launch at login is on" });
  }
  if (args[0] === "vocabulary" && args[1] === "add") {
    const had = state.words[args[2]] ?? [], heard = args[3] === "--sounds-like" ? args[4].split(",") : [];
    const added = heard.filter((spelling) => !had.includes(spelling)), changed = !state.words[args[2]] || added.length > 0;
    state.words[args[2]] = [...had, ...added];
    done(changed);
  }
  answer({ status: "error", message: `unexpected: ${args.join(" ")}` }, 2);
}

// A computer with Hex freshly installed, apart from what `state` says is different.
function computer(state = {}, { installed = true } = {}) {
  const root = tempFolder("hex-setup-"), file = join(root, "state.json"), fake = join(root, "fake.cjs");
  const program = join(root, windows ? "hex/bin/hex" : "hex");
  if (installed) {
    mkdirSync(dirname(program), { recursive: true });
    nodeAs(program);
    if (windows) renameSync(`${program}.exe`, `${program}.com`);
  }
  const { settings, ...others } = state;
  const fresh = Object.fromEntries(Object.entries(ours).map(([key, { default: fresh }]) => [key, fresh[process.platform] ?? fresh]));
  writeFileSync(file, JSON.stringify({ running: true, missing: [], words: {}, login: false, ...others, settings: { ...fresh, ...settings } }));
  writeFileSync(fake, `(${fakeHex})(${JSON.stringify(file)});`);
  const env = { ...process.env, APPDATA: root, PATH: root, NODE_OPTIONS: `--require=${JSON.stringify(fake.replaceAll("\\", "/"))}` };
  delete env.Path;
  const now = () => JSON.parse(readFileSync(file, "utf8"));
  const run = () => spawnSync(process.execPath, [SCRIPT], { encoding: "utf8", env });
  return { run, now };
}
const wanted = Object.fromEntries(Object.entries(ours).map(([key, { value }]) => [key, value]));

test("a fresh Hex gets every setting and word, and a second run changes nothing", () => {
  const { run, now } = computer();
  const first = run();
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.match(first.stdout, /changed {2}dictation_hotkey: (left-)?option -> right-option/);
  assert.match(first.stdout, /Launch at login is on/);
  assert.deepEqual(now().settings, wanted);
  assert.deepEqual(now().words, words);
  assert.equal(now().login, true);

  const before = now(), second = run();
  assert.equal(second.stdout.trim(), "Hex: nothing to change");
  assert.deepEqual(now(), before);
});

test("what was picked on this computer stays: settings, extra words and extra spellings", () => {
  const { run, now } = computer({ settings: { dictation_hotkey: "f8", indicator_position: "hidden" }, words: { Mine: ["mein"], Herdr: ["hoarder"] } });
  const { status, stdout } = run();
  assert.equal(status, 0);
  assert.match(stdout, /kept {2}dictation_hotkey: f8/);
  assert.deepEqual(now().settings, { ...wanted, dictation_hotkey: "f8", indicator_position: "hidden" });
  assert.deepEqual(now().words.Mine, ["mein"]);
  assert.deepEqual(now().words.Herdr, ["hoarder", ...words.Herdr]);
});

test("a setting this system or version doesn't have is skipped, and the rest still applies", () => {
  const { run, now } = computer({ missing: ["labs.hold_through_keys"], settings: { "labs.tech_words": undefined } });
  const { status, stdout } = run();
  assert.equal(status, 0);
  assert.match(stdout, /skipped {2}labs\.hold_through_keys/);
  assert.match(stdout, /skipped {2}labs\.tech_words/);
  assert.equal(now().settings["labs.hold_through_keys"], false);
  assert.equal(now().settings["labs.filler_words"], true);
});

test("one setting Hex refuses is reported and fails the run, and the rest still applies", () => {
  const { run, now } = computer({ refuses: "dictation_hotkey" });
  const { status, stdout } = run();
  assert.equal(status, 1);
  assert.match(stdout, /FAILED {2}dictation_hotkey.*another shortcut uses that/);
  assert.doesNotMatch(stdout, /nothing to change/);
  assert.equal(now().settings.indicator_position, "bottom");
  assert.deepEqual(now().words, words);
});

test("another system's default key was picked by hand, so it stays", () => {
  const theirs = windows ? "option" : "left-option";
  const { run, now } = computer({ settings: { dictation_hotkey: theirs } });
  run();
  assert.equal(now().settings.dictation_hotkey, theirs);
});

test("a system that holds back opening at sign-in is reported on every run", () => {
  const { run } = computer({ approval: "Launch at login is waiting for approval" });
  assert.match(run().stdout, /waiting for approval/);
  assert.match(run().stdout, /waiting for approval/);
});

test("Hex quitting partway doesn't read as nothing changed", () => {
  const { run } = computer({ quitsAt: "indicator_position" }), { status, stdout } = run();
  assert.equal(status, 1);
  assert.match(stdout, /changed {2}dictation_hotkey/);
  assert.match(stdout, /the rest wasn't set up/);
});

test("with Hex closed it says so and changes nothing", () => {
  const { run, now } = computer({ running: false }), before = now();
  const { status, stdout } = run();
  assert.equal(status, 1);
  assert.match(stdout, /isn't running/);
  assert.deepEqual(now(), before);
});

test("with no Hex it says so", { skip: !windows && existsSync("/Applications/Hex.app") && "Hex itself is installed on this Mac" }, () => {
  const { status, stdout } = computer({}, { installed: false }).run();
  assert.equal(status, 0);
  assert.match(stdout, /isn't installed/);
});
