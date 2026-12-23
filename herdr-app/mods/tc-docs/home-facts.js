// What Home shows that isn't the sidebar's to tell: the last weeks' commits and the plan's limits.
// It asks only while a page is on screen, and keeps the last answer so the next page draws whole at once.

import { appHome, exec, home, setShared, shared, spaces, terminals } from "herdr";
import { dayOf } from "./shared/activity.js";
import { firstMonday } from "./home-grid.js";
import { dayIndex, mondayOf, readWindows, windowsNow } from "./home-usage.js";

const COMMITS_MS = 3 * 60_000, SPEND_MS = 30 * 60_000;
// Reading a week of sessions takes about ten seconds, and longer on a slower computer.
const COMMITS_LIMIT = 60_000, SPEND_LIMIT = 180_000;
// The dollars a week has on a plan with no windows, set with `herdr-app do "tc-docs.budget=250"` and kept on this computer.
const BUDGET = "tc.home.budget";
export const setBudget = (amount) => setShared(BUDGET, amount || null);

// Every Home shares this storage, one in another space too: what one asked for the others have, and none asks again.
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const keep = (key, value) => { localStorage.setItem(key, JSON.stringify(value)); return value; };
// Whether it's time to ask again. Asking claims it for as long as the script may run, and only what came of it starts
// the full wait, since a page closed meanwhile never hears the answer. One further off than any wait is a changed clock.
const due = (name, limit, now) => { const next = read(`${name}-next`) ?? 0; if (next > now && next - now <= SPEND_MS) return false; keep(`${name}-next`, now + limit); return true; };
const local = (k) => !k.address.includes("/"); // Another computer can be on another account.

export class HomeData {
  constructor() { this.warned = new Set(); this.kept = {}; this.reload(); }

  // Whether another Home has kept something newer.
  reload() {
    const text = ["commits", "spend", "windows"].map((name) => localStorage.getItem(name)).join("\n"), changed = text !== this.text;
    if (changed) { this.text = text; this.kept = { commits: read("commits"), spend: read("spend"), windows: read("windows") ?? [] }; }
    return changed;
  }

  // Whether what was kept is this week's: last week's knows nothing of the days since.
  isCurrent(name) { return this.kept[name]?.monday === mondayOf(Date.now()); }
  // Last week's still fill the weeks before, so the grid is there on a Monday too, but they can't say what this week adds up to.
  get commits() { const it = this.kept.commits; return it ? { ...it, current: this.isCurrent("commits") } : null; }
  // The same for a line that says today's number (shared/cheer.js), or null once that's older than the next count would be.
  counted(now) { this.reload(); const { commits } = this.kept, at = read("commits-at"); return commits && at <= now && now - at < COMMITS_MS + COMMITS_LIMIT && dayOf(at) === dayOf(now) ? { days: commits.days, since: firstMonday(now) } : null; }
  get spent() { return this.isCurrent("spend") ? this.kept.spend.dollars : null; }
  get budget() { return shared(BUDGET) ?? null; }

  // The limits as the running sessions report them, or while none does as the last ones did, until those reset. Never
  // both: a plan can lose a window. A terminal keeps its labels once its session quit, so the older one, in words that
  // give no time, counts only where a session runs and where none has the newer one.
  windows(now) {
    const all = terminals().filter((k) => k.state === "live" && local(k)), dated = all.filter((k) => k.labels?.limits), live = (dated.length ? dated : all.filter((k) => k.program?.agent)).map((k) => readWindows(k.labels)), found = windowsNow(live.some((one) => one.length) ? live : [this.kept.windows.filter((one) => one.resets)], now);
    const same = JSON.stringify(found) === JSON.stringify(this.kept.windows);
    if (!same) this.kept.windows = keep("windows", found);
    return found;
  }

  tick(cx, now = Date.now()) {
    if (this.reload()) cx.notify();
    if (due("commits", COMMITS_LIMIT, now)) { cx.spawn((cx) => this.count(cx)); }
    if (this.budget && !this.windows(now).length && due("spend", SPEND_LIMIT, now)) { cx.spawn((cx) => this.spend(cx)); }
  }

  async count(cx) {
    const now = Date.now(), folders = new Set([...terminals().filter((k) => k.cwd && local(k)).map((k) => k.cwd), ...spaces().filter((s) => s.folder && !s.machine).map((s) => s.folder)]);
    const found = await this.ask("commits", [`${appHome()}/mods/tc-docs/commits.mjs`, String(firstMonday(now)), ...folders], COMMITS_LIMIT);
    keep("commits-next", Date.now() + COMMITS_MS);
    if (found) keep("commits-at", now);
    if (found) this.keepNew("commits", { monday: mondayOf(now), ...found }, cx);
  }

  async spend(cx) {
    const now = Date.now(), found = await this.ask("spend", [`${home()}/.local/bin/token-spend`, String(dayIndex(now) + 1), "--json"], SPEND_LIMIT);
    keep("spend-next", Date.now() + SPEND_MS);
    if (found) this.keepNew("spend", { monday: mondayOf(now), dollars: found.dollars }, cx);
  }

  keepNew(name, value, cx) {
    if (JSON.stringify(value) === JSON.stringify(this.kept[name])) return;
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
    } catch (err) { why = String(err?.message ?? err); }
    if (!this.warned.has(why)) console.log(`tc-docs: home: ${name}: ${why}`);
    this.warned.add(why);
    return null;
  }
}
