// Counts what each agent used, for its card (shared/spent.js). `token-spend live` does it in a program of its own at low priority, and reads
// only what was added to the session files since the last time: about a third of a second, and a few for the first count of a day.
// It runs once a minute while the window can be seen and an agent is at work or did something since, and at once for one that's new.

import { checking, exec, home, window } from "herdr";
import { terminals } from "./shared/one-read.js";
import { soon } from "./shared/lists.js";
import { dayOf } from "./shared/activity.js";
import { SPENT } from "./shared/spent.js";
import { called } from "./shared/session-name.js";
import { tell, wake } from "./shared/tell.js";
import { nameOf } from "./parts.js";
import { warn } from "./warn.js";

const TICK_MS = 1000,
  EVERY_MS = 60_000,
  // One that couldn't be counted is tried again no sooner than this.
  AGAIN_MS = 10_000,
  // The first count of a day can be a few GB on a slow disk.
  LIMIT_MS = 180_000,
  KEPT = "spent";

// Another computer's files are there, and only Claude Code writes any.
const counts = (k) => k.state === "live" && k.program?.key === "claude" && !k.address.includes("/");
const isToday = (it, now) => dayOf(it.at) === dayOf(now);

export class Spent {
  constructor(cx, persist, now = Date.now()) {
    this.at = 0;
    this.tried = -Infinity;
    this.said = "";
    this.running = false;
    this.failed = false; // Then a card says nothing, rather than wait for what may never come.
    try {
      this.found = JSON.parse(localStorage.getItem(KEPT));
    } catch {
      this.found = null;
    }
    // Yesterday's says nothing of today, and one kept before there was a chart has none.
    const kept = Object.values(this.found?.by ?? {});
    if (!this.found?.by || !isToday(this.found, now) || kept.some((one) => one && one.when === undefined))
      this.found = null;
    if (!persist || checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    soon(cx, (cx) => this.tick(cx));
  }

  tick(cx, now = Date.now()) {
    if (this.running || !window()?.visible) return;
    const agents = terminals().filter(counts),
      moved = agents.map(({ address, status, turn }) => `${address} ${status} ${turn}`).join(),
      isNew = agents.some(({ address }) => this.found?.by[address] === undefined),
      due = now - this.at >= EVERY_MS && (moved !== this.said || agents.some(({ status }) => status === "working"));
    if (!agents.length || now - this.tried < AGAIN_MS || !(due || isNew || !isToday(this.found, now))) return;
    this.tried = now;
    this.running = true;
    if (!isToday(this.found ?? { at: now }, now)) this.found = null; // A window left open overnight.
    if (isNew || !this.at || !this.found) this.share(agents); // A new one's card waits, and after a restart the rest have what was kept.
    cx.spawn(async () => {
      try {
        const it = await this.ask(agents);
        if (it === undefined && !this.failed) {
          this.failed = true;
          this.share(agents);
        }
        if (!it) return;
        this.failed = false;
        Object.assign(this, { found: it, at: now, said: moved });
        localStorage.setItem(KEPT, JSON.stringify(it));
        this.share(agents);
      } finally {
        this.running = false;
      }
    });
  }

  // What it printed, which is null while another window has the first count under way, or undefined where it couldn't. Both leave what was known.
  async ask(agents) {
    const name = "token-spend live",
      words = agents.map(({ address }) => [address, this.found?.by[address]?.pid].filter(Boolean).join(":")),
      r = await exec("node", [`${home()}/.local/bin/token-spend`, "live", ...words], { timeout: LIMIT_MS }).catch(
        (err) => warn(name, err),
      );
    if (r?.code !== 0) {
      if (r) warn(name, r.stderr);
      return undefined;
    }
    try {
      const it = JSON.parse(r.stdout);
      if (!it || it.by) return it;
      if (!it.unpriced) throw new Error("it printed no totals");
      // With one model's price missing every share is off, so the cards say nothing.
      warn(name, `no price for ${it.unpriced} in bin/token-spend.mjs`);
      return { at: it.at, total: 0, by: Object.fromEntries(agents.map(({ address }) => [address, null])), others: [] };
    } catch (err) {
      warn(name, err);
      return undefined;
    }
  }

  // Told and not shared, since a shared value draws every panel. Only one with such a card open draws for it.
  share(agents) {
    const { total = 0, by = {}, others = [] } = this.found ?? {},
      names = new Map(agents.map((k) => [k.address, called(nameOf(k), k.address)])),
      named = ([address, one]) => [address, one && { ...one, name: names.get(address) }];
    tell(
      SPENT,
      {
        total,
        others,
        by: Object.fromEntries(Object.entries(by).map(named)),
        due: this.failed ? [] : [...names.keys()].filter((address) => by[address] === undefined),
      },
      { quiet: true },
    );
    wake(SPENT);
  }
}
