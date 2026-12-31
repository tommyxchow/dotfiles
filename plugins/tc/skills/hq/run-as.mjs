#!/usr/bin/env node
// For start-worker.sh and quit.sh: `hc run --bg`, on the Claude account CLAUDE_CONFIG_DIR names. `hc run` starts a program with the computer's
// own environment, so a worker of a session on the second account (CLAUDE_CONFIG_DIR, docs/accounts.md) would run on the main one.
// Only hc's API takes an environment, which a terminal also keeps when hc brings it back. This can go once `hc run` takes one.
//
//   run-as.mjs <the options of hc run that are below> <program> [arguments]
//
// A Claude Code started here stays off the claude.ai list, where a test chat that's killed stays for good, unless the caller's
// own settings say otherwise.
//
// Prints what `hc run --bg --json` does. Exit 1 means hc refused, with why, or didn't answer, which leaves open whether it started.
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const FLAGS = {
    "--bg": null,
    "--json": null,
    "--outlive-parent": "outlive_parent",
    "--no-notify": "no_notify",
    "--no-parent": "no_parent",
  },
  VALUES = { "--name": "name", "--cwd": "cwd" };
const ANSWER_MS = 60_000;

function offThePhone(argv) {
  if (!/(^|[\\/])claude2?(\.exe|\.cmd|\.ps1)?$/i.test(argv[0])) return argv;
  const at = argv.indexOf("--settings");
  if (at < 0) return [argv[0], "--settings", JSON.stringify({ remoteControlAtStartup: false }), ...argv.slice(1)];
  let own;
  try {
    own = JSON.parse(argv[at + 1]);
  } catch {
    return argv; // A file's path.
  }
  if ("remoteControlAtStartup" in own) return argv;
  return argv.with(at + 1, JSON.stringify({ ...own, remoteControlAtStartup: false }));
}

export function requestOf(words, env) {
  const params = { env: { CLAUDE_CONFIG_DIR: env.CLAUDE_CONFIG_DIR }, labels: {} };
  if (env.HC_TERMINAL_ID) params.caller = env.HC_TERMINAL_ID;
  let at = 0;
  for (; words[at]?.startsWith("--"); at++) {
    const word = words[at];
    if (word in FLAGS) {
      if (FLAGS[word]) params[FLAGS[word]] = true;
    } else if (word in VALUES) params[VALUES[word]] = words[++at];
    else if (word === "--label") {
      const [, key, value] = /^([^=]+)=([^]*)$/.exec(words[++at] ?? "") ?? [];
      if (!key) throw new Error("--label takes key=value");
      params.labels[key] = value;
    } else throw new Error(`it doesn't know ${word}`);
  }
  if (words.length === at) throw new Error("no program to start");
  params.argv = offThePhone(words.slice(at));
  return { jsonrpc: "2.0", id: 1, method: "terminal.run", params };
}

const ask = (request) =>
  new Promise((resolve, reject) => {
    const hc = spawn("hc", ["connect"], { stdio: ["pipe", "pipe", "inherit"], windowsHide: true }),
      late = setTimeout(() => end(reject, new Error("hc didn't answer")), ANSWER_MS);
    let said = "";
    const end = (settle, what) => {
      clearTimeout(late);
      hc.kill();
      settle(what);
    };
    hc.on("error", (error) => end(reject, error));
    hc.on("close", () => end(reject, new Error("hc closed without an answer")));
    hc.stdin.on("error", () => {}); // It says why it closed itself.
    hc.stdout.setEncoding("utf8").on("data", (text) => {
      const lines = (said += text).split("\n");
      said = lines.pop();
      for (const line of lines) {
        let one;
        try {
          one = JSON.parse(line);
        } catch {
          continue;
        }
        if (one.id !== request.id) continue;
        if (one.error) end(reject, new Error(one.error.message));
        else end(resolve, one.result);
      }
    });
    hc.stdin.write(`${JSON.stringify(request)}\n`);
  });

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  try {
    if (!process.env.CLAUDE_CONFIG_DIR) throw new Error("CLAUDE_CONFIG_DIR isn't set, so use hc run");
    console.log(JSON.stringify(await ask(requestOf(process.argv.slice(2), process.env))));
  } catch (error) {
    console.error(`run-as: ${error.message}`);
    process.exitCode = 1;
  }
