// What Home shows that isn't the sidebar's to tell: the last weeks' commits and the plan's limits.
// It asks only while a page is on screen, and keeps the last answer so the next page draws whole at once.

import { appHome, exec, home, setShared, shared, spaces, terminals } from "herdr";
import { dayOf } from "./shared/activity.js";
import { daysAgo } from "./shared/format.js";
import { firstMonday } from "./home-grid.js";
import { mondayOf, periodOf, readWindows, windowsNow } from "./home-usage.js";

const COMMITS_MS = 3 * 60_000,
  SPEND_MS = 30 * 60_000;
// Reading a week of sessions takes about ten seconds, and a busy month over a minute.
const COMMITS_LIMIT = 60_000,
  SPEND_LIMIT = 180_000;
// The dollars a week or a month has on a plan with no windows, set with `herdr-app do "tc-docs.budget=300 500 month"` and kept
// on this computer. A plain number is a week's, from before there were others.
const BUDGET = "tc.home.budget";
export const setBudget = (amount) => setShared(BUDGET, amount || null);
const PERIODS = ["week", "month"];

// Every Home shares this storage, one in another space too: what one asked for the others have, and none asks again.
const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
const keep = (key, value) => {
  localStorage.setItem(key, JSON.stringify(value));
  return value;
};
// Whether it's time to ask again. Asking claims it for as long as the script may run, and only what came of it starts
// the full wait, since a page closed meanwhile never hears the answer. One further off than any wait is a changed clock.
const due = (name, limit, now) => {
  const next = read(`${name}-next`) ?? 0;
  if (next > now && next - now <= SPEND_MS) return false;
  keep(`${name}-next`, now + limit);
  return true;
};
const local = (k) => !k.address.includes("/"); // Another computer can be on another account.

export class HomeData {
  constructor() {
    this.warned = new Set();
    this.kept = {};
    this.reload();
  }

  // Whether another Home has kept something newer.
  reload() {
    const text = ["commits", "windows", ...PERIODS.map((every) => `spend-${every}`)]
        .map((name) => localStorage.getItem(name))
        .join("\n"),
      changed = text !== this.text;
    if (changed) {
      this.text = text;
      this.kept = {
        commits: read("commits"),
        windows: read("windows") ?? [],
        ...Object.fromEntries(PERIODS.map((every) => [every, read(`spend-${every}`)])),
      };
    }
    return changed;
  }

  // Whether what was kept is this week's: last week's knows nothing of the days since.
  isCurrent(name) {
    return this.kept[name]?.monday === mondayOf(Date.now());
  }
  // Last week's still fill the weeks before, so the grid is there on a Monday too, but they can't say what this week adds up to.
  get commits() {
    const it = this.kept.commits;
    return it ? { ...it, current: this.isCurrent("commits") } : null;
  }
  // The same for a line that says today's number (shared/cheer.js), or null once that's older than the next count would be.
  counted(now) {
    this.reload();
    const { commits } = this.kept,
      at = read("commits-at");
    return commits && at <= now && now - at < COMMITS_MS + COMMITS_LIMIT && dayOf(at) === dayOf(now)
      ? { days: commits.days, since: firstMonday(now) }
      : null;
  }
  // What was counted, as { dollars, at }, with `at` when.
  get spent() {
    const { every } = this.budget ?? {},
      it = this.kept[every];
    return it && it.from === periodOf(every, Date.now()).from ? { dollars: it.dollars, at: it.at } : null;
  }
  get budget() {
    const it = shared(BUDGET) ?? null;
    return typeof it === "number" ? { aim: it, limit: null, every: "week" } : it;
  }

  // The limits as the running sessions report them, or while none does as the last ones did, until those reset. Never
  // both: a plan can lose a window. A terminal keeps its labels once its session quit, so the older one, in words that
  // give no time, counts only where a session runs and where none has the newer one.
  windows(now) {
    const all = terminals().filter((k) => k.state === "live" && local(k)),
      dated = all.filter((k) => k.labels?.limits),
      live = (dated.length ? dated : all.filter((k) => k.program?.agent)).map((k) => readWindows(k.labels)),
      found = windowsNow(live.some((one) => one.length) ? live : [this.kept.windows.filter((one) => one.resets)], now);
    const same = JSON.stringify(found) === JSON.stringify(this.kept.windows);
    if (!same) this.kept.windows = keep("windows", found);
    return found;
  }

  tick(cx, now = Date.now()) {
    if (this.reload()) cx.notify();
    if (due("commits", COMMITS_LIMIT, now)) {
      cx.spawn((cx) => this.count(cx));
    }
    const { budget } = this;
    if (budget && !this.windows(now).length && due(`spend-${budget.every}`, 2 * SPEND_LIMIT, now)) {
      cx.spawn((cx) => this.spend(budget.every, cx));
    }
  }

  async count(cx) {
    const now = Date.now(),
      folders = new Set([
        ...terminals()
          .filter((k) => k.cwd && local(k))
          .map((k) => k.cwd),
        ...spaces()
          .filter((s) => s.folder && !s.machine)
          .map((s) => s.folder),
      ]);
    const found = await this.ask(
      "commits",
      [`${appHome()}/mods/tc-docs/commits.mjs`, String(firstMonday(now)), ...folders],
      COMMITS_LIMIT,
    );
    keep("commits-next", Date.now() + COMMITS_MS);
    if (found) keep("commits-at", now);
    if (found) this.keepNew("commits", { monday: mondayOf(now), ...found }, cx);
  }

  // The days before today are read once a day and kept, since they don't change and a month of them takes a while.
  async spend(every, cx) {
    const now = Date.now(),
      { from } = periodOf(every, now),
      day = dayOf(now),
      days = daysAgo(from, now) + 1,
      last = this.kept[every],
      name = `spend-${every}`;
    const cost = async (days) =>
      (await this.ask("spend", [`${home()}/.local/bin/token-spend`, String(days), "--json"], SPEND_LIMIT))?.dollars ??
      null;
    let before = days === 1 ? 0 : last?.from === from && last.day === day ? last.before : null;
    const all = before === null ? await cost(days) : null,
      today = before === null && all === null ? null : await cost(1);
    if (before === null && all !== null && today !== null) before = Math.max(0, all - today);
    keep(`${name}-next`, Math.min(Date.now() + SPEND_MS, new Date(now).setHours(24, 0, 0, 0))); // A new day counts right away.
    if (today !== null) this.keepNew(name, { from, day, at: now, before, dollars: before + today }, cx);
  }

  keepNew(name, value, cx) {
    if (JSON.stringify(value) === localStorage.getItem(name)) return;
    keep(name, value);
    this.reload();
    cx.notify();
  }

  // What a script printed, or null, with each reason it couldn't logged once.
  async ask(name, args, timeout) {
    let why;
    try {
      const { code, stdout, stderr } = await exec("node", args, { timeout });
      if (code === 0) return JSON.parse(stdout);
      why = String(stderr).trim().split("\n")[0];
    } catch (err) {
      why = String(err?.message ?? err);
    }
    if (!this.warned.has(why)) console.log(`tc-docs: home: ${name}: ${why}`);
    this.warned.add(why);
    return null;
  }
}
