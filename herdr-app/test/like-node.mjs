// What `bun test` does otherwise than Node, put right before each test file. bunfig.toml names it, for a run from the repo's own folder, and
// temp-folder.mjs takes it along for one from anywhere else.
import { ChildProcess } from "node:child_process";
import { Server as WebServer } from "node:http";
import { syncBuiltinESMExports } from "node:module";
import { Server } from "node:net";
import os from "node:os";

if (globalThis.Bun && /\.test\.mjs$/.test(Bun.main)) {
  // The home folder is the environment's of now. `bun test` goes on with the first one it was asked for, so what a test did in a made-up home
  // went into the person's own.
  const first = os.homedir;
  os.homedir = () => process.env[process.platform === "win32" ? "USERPROFILE" : "HOME"] || first();
  syncBuiltinESMExports();

  // The time zone is the computer's own. `bun test` is always on UTC, so a day here could be another one than in a program that a test starts.
  // Not by TZ, which those would get too, and Git on Windows can't read a zone's name.
  if (!process.env.TZ) {
    const { stdout } = Bun.spawnSync([process.execPath, "-p", "Intl.DateTimeFormat().resolvedOptions().timeZone"]);
    (await import("bun:jsc")).setTimeZone(String(stdout).trim());
  }

  const { afterAll, setDefaultTimeout } = await import("bun:test");
  // A test has as long as it needs, and one that hangs is still named. Bun's own five seconds are too few on a busy PC.
  setDefaultTimeout(120_000);

  // A program, a server or a timer that a file leaves running keeps Node from ending, and what goes wrong in it then fails the file.
  // `bun test` ends over it without a word, and leaves the program.
  const running = new Map(), // What each is, but for one that was let go (`unref`), as in Node.
    note = (Kind, starts, what, ended) => {
      const { [starts]: start, unref } = Kind.prototype;
      Kind.prototype[starts] = function (...given) {
        running.set(this, { says: what(given), ended: () => ended(this) });
        return start.apply(this, given);
      };
      Kind.prototype.unref = function () {
        running.delete(this);
        return unref.call(this);
      };
    };
  note(
    ChildProcess,
    "spawn",
    ([its]) => `the program ${(its.args ?? [its.file]).join(" ").slice(0, 200)}`,
    (child) => !child.pid || child.exitCode !== null || child.signalCode !== null,
  );
  for (const Kind of [Server, WebServer])
    note(
      Kind,
      "listen",
      () => "a server",
      (server) => !server.listening,
    );
  const every = globalThis.setInterval;
  globalThis.setInterval = (...given) => {
    const it = every(...given),
      by = new Error().stack
        .split("\n")
        .find((line) => line.includes("file:") || /\.m?js[:?]/.test(line.replace(/like-node\.mjs/g, "")));
    running.set(it, { says: `a setInterval${by ? ` ${by.trim()}` : ""}`, ended: () => !it.hasRef() || it._destroyed });
    return it;
  };
  const once = globalThis.setTimeout;
  const noted = (does, ms, ...given) => {
    const it = once(
      (...with_) => {
        running.delete(it);
        return does(...with_);
      },
      ms,
      ...given,
    );
    running.set(it, { says: `a setTimeout of ${ms} ms`, ended: () => !it.hasRef() || it._destroyed });
    return it;
  };
  // With what promisify looks for on it.
  globalThis.setTimeout = Object.defineProperties(noted, Object.getOwnPropertyDescriptors(once));
  afterAll(async () => {
    const left = () => [...running.values()].filter((one) => !one.ended()).map((one) => one.says);
    for (const until = performance.now() + 10_000; left().length && performance.now() < until;)
      await new Promise((done) => once(done, 20));
    if (left().length) throw new Error(`the file is over and still running: ${left().join(", ")}`);
  }, 20_000);
}
