// Which harness a doc's session runs in, Claude Code or OpenCode, so its icon can sit beside the
// session's name. A running session says so itself. One that has closed can't, so there are two
// records of it, and with neither there's no icon, since a wrong one is worse than none:
// - what this page saw while the session ran, which needs nothing but Herdr;
// - the docs history (bin/docs-history.mjs), where it's set up, whose saves name the session and its harness.

import { exec, home } from "herdr";
import { terminals } from "./shared/one-read.js";
import { HARNESSES } from "./shared/harness.js";
import { folderThere } from "./store.js";
import { withAnimal, withPastAnimal } from "./shared/who.js";

const NAMED = Object.fromEntries(Object.values(HARNESSES).map((app) => [app.name, app]));
const SAVES = 1000; // The newest saves looked through: weeks of them, and git lists them in 50ms.
const SAVED = /(?:added|changed|deleted)(?: by |, saved when )(.+?)(?: finished a turn)?\t.*\((Claude Code|OpenCode)\b/;

// Each session's name in lowercase -> its harness, the newest first, so an old one of the same name loses.
export function harnessesIn(log) {
  const found = new Map();
  for (const line of log.split("\n")) {
    const [, name, harness] = SAVED.exec(line) ?? [];
    if (name && !found.has(name.toLowerCase())) found.set(name.toLowerCase(), NAMED[harness]);
  }
  return found;
}

export class Harnesses {
  constructor() {
    this.seen = JSON.parse(localStorage.getItem("harnesses") ?? "{}");
    this.saves = new Map();
    this.running = new Map();
  }

  // Once for a draw, since every row asks.
  look() {
    this.running = new Map(terminals().map((k) => [k.address, k.program]));
  }

  // `own` is the doc's session, from sessionFinder.
  of(doc, own) {
    const program = own?.address ? this.running.get(own.address) : null;
    if (program) return withAnimal(program, own.address);
    return (own && withPastAnimal(this.seen[doc.key] ?? this.saves.get(own.name.toLowerCase()), own.name)) || null;
  }

  // After the docs load: what the history says, and what runs now, kept for once it has closed.
  async learn(docs, sessionOf) {
    this.look();
    const was = JSON.stringify(this.seen),
      now = {};
    for (const doc of docs) {
      const program = this.running.get(sessionOf(doc)?.address),
        kept = program?.icon
          ? { name: program.name, icon: program.icon, tint: Boolean(program.tint) }
          : this.seen[doc.key];
      if (kept) now[doc.key] = kept;
    }
    this.seen = now;
    if (JSON.stringify(now) !== was) localStorage.setItem("harnesses", JSON.stringify(now));
    // With no history there is nothing to ask, and on a Mac without git the question opens an install window.
    const history = `${home()}/.local/state/docs-history`,
      log = !(await folderThere(history))
        ? null
        : await exec("git", [
            `--git-dir=${history}`,
            "log",
            "-n",
            String(SAVES),
            "--format=%s%x09%(trailers:key=Session,valueonly,separator=%x20)",
          ]).catch(() => null);
    if (log?.code === 0) this.saves = harnessesIn(log.stdout);
  }
}
