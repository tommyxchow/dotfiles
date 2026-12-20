// The sidebar's Pipeline section: work on its way out, a row each, worst first. It looks in the
// folder of every agent on this computer, and asks GitHub for your recent pushes and open pull
// requests in those repos (`node badge.mjs --pipeline`). sections.js draws the rows. What went live or
// failed there is handed to the activity log, which is how a pull request merged on GitHub gets in it.
//
// To tune it, as a work fork would, change what is above the line below: the states, their
// order and words, which of them show on the folded sidebar, and how long a push stays.

import { exec, readTextFile, terminals, window } from "herdr";
import { CHROME, loading, userHome } from "./parts.js";
import { badgeScript, warn } from "./tc.js";
import { bare } from "./shared/titles.js";
import { waitingOnly } from "./shared/waiting.js";

const OWN = "mods/tc-side";
// Worst first. `color` is a theme color's name, for the icon; `loud` gives it to the words too, and
// `folded` shows the icon on the folded sidebar, where only what you'd act on or wait for earns one.
// `stage` is the one below that the state is at.
export const STATES = [
  { id: "failed", says: "CI failed", stage: "CI", icon: `${OWN}/circle-x.svg`, color: "ansi9", loud: true, folded: true },
  { id: "stopped", says: "CI cancelled", stage: "CI", icon: `${OWN}/circle-x.svg`, color: "ansi9", loud: true, folded: true },
  { id: "changes", says: "changes asked", stage: "Review", icon: `${OWN}/git-pull-request.svg`, color: "ansi9", loud: true, folded: true },
  { id: "approved", says: "approved", stage: "Review", icon: `${CHROME}/circle-check.svg`, color: "ansi2", folded: true },
  { id: "running", says: "CI running", stage: "CI", icon: `${OWN}/circle-dashed.svg`, color: "ansi3", folded: true },
  { id: "open", says: "in review", stage: "Review", icon: `${OWN}/git-pull-request.svg`, color: "muted" },
  { id: "draft", says: "draft", stage: "Review", icon: `${OWN}/git-pull-request-draft.svg`, color: "muted" },
  { id: "push", says: "to push", stage: "Commit", icon: `${OWN}/arrow-up.svg`, color: "muted" },
  { id: "lines", says: "not committed", stage: "Edit", icon: `${CHROME}/square-pen.svg`, color: "muted" },
  { id: "passed", says: "CI passed", stage: "CI", icon: `${CHROME}/circle-check.svg`, color: "ansi2" },
];
// The way out, as the hover card draws it. Work pushed with no pull request ends at CI.
export const STAGES = ["Edit", "Commit", "CI", "Review", "Merge"];
const PUSH_STAGES = STAGES.slice(0, 3);
// Long enough to be seen between two looks at the sidebar; after that Activity tells it.
const PASSED_MS = 60 * 60_000;
// A week, so Monday still shows Friday's. One nobody fixed by then was left.
const FAILED_MS = 7 * 86400_000;
// A run here takes three minutes or more, so a minute late still catches it running.
const EVERY_MS = 60_000;
// ---------------------------------------------------------------------------------------------

// Past the script's own limits on each call to GitHub, three in a row at most.
const LOOK_MS = 60_000;
// What the activity log was told, so it's told once. Far more than a week has in every repo.
const TOLD = "pipeline.told", TOLD_MOST = 1000, TELL_MS = 20_000;

const rankOf = new Map(STATES.map((state, i) => [state.id, i]));
export const stateOf = (id) => STATES[rankOf.get(id)];

// A pull request's state: its CI counts over a review only when that is worse.
function prStateOf(pr) {
  if (pr.ci === "failed" || pr.ci === "stopped") return pr.ci;
  if (pr.review === "changes" || pr.review === "approved" || pr.ci !== "running") return pr.review;
  return "running";
}

// What the script answered, as rows: { id, state, name, title, number, count, added, removed, url,
// address, also }. `sessions` are the agents as { address, name, folder, since }. The work in one
// checkout is one row, its worst state, with the rest of it in `also`.
export function pipelineRows({ folders = {}, repos = {} }, sessions, now) {
  const byFolder = new Map();
  for (const s of [...sessions].sort((a, b) => b.since - a.since)) {
    const at = folders[s.folder];
    if (at?.repo) byFolder.set(at.checkout, { at, sessions: [...(byFolder.get(at.checkout)?.sessions ?? []), s] });
  }
  // Git can't say which session in a checkout did the work, so each one there that could have is
  // named, the newest first.
  const checkouts = [...byFolder.values()], names = (all) => all.map((s) => s.name).join(", ");
  const made = new Map();
  for (const checkout of checkouts) for (const [sha, at] of checkout.at.made ?? []) {
    const could = checkout.sessions.filter((s) => s.since <= at * 1000 + 999);
    if (could.length && !made.has(sha)) made.set(sha, { checkout, name: names(could) });
  }

  const rows = [], live = new Set(checkouts.map(({ at }) => at.repo));
  for (const [repo, { pushes = [], prs = [] }] of Object.entries(repos)) {
    if (!live.has(repo)) continue;
    for (const pr of prs) {
      const checkout = checkouts.find(({ at }) => at.repo === repo && at.branch === pr.branch);
      rows.push({ id: `pr-${repo}-${pr.number}`, state: prStateOf(pr), checkout, name: checkout && names(checkout.sessions), title: pr.title, number: pr.number, ci: pr.ci, url: pr.url, at: pr.at });
    }
    // A pull request says what its branch's pushes would.
    const inReview = new Set(prs.map((pr) => pr.branch)), passed = new Set(), later = new Set(), told = new Set();
    for (const push of pushes) {
      if (inReview.has(push.branch)) continue;
      const own = made.get(push.sha), mine = own && `${own.checkout.at.checkout} ${push.branch}`;
      // Once a later push passed, everything in the ones before it did too.
      const old = now - push.at >= (push.state === "passed" ? PASSED_MS : FAILED_MS);
      const over = push.state !== "running" && (passed.has(push.branch) || old || (push.state === "stopped" && later.has(push.branch)));
      if (push.state === "passed") passed.add(push.branch);
      later.add(push.branch);
      // A checkout's newest push is the one that tells where its work stands.
      if (over || told.has(mine)) { if (mine) told.add(mine); continue; }
      if (mine) told.add(mine);
      rows.push({ id: `push-${repo}-${push.branch}-${push.sha}`, state: push.state, checkout: own?.checkout, name: own?.name, title: push.title, url: push.url, at: push.at });
    }
  }
  for (const checkout of checkouts) {
    const { ahead, added, removed } = checkout.at, row = { checkout, name: names(checkout.sessions), address: checkout.sessions[0].address, at: 0 };
    if (ahead) rows.push({ ...row, id: `to-push-${checkout.at.checkout}`, state: "push", count: ahead });
    if (added || removed) rows.push({ ...row, id: `lines-${checkout.at.checkout}`, state: "lines", added, removed });
  }

  rows.sort((a, b) => rankOf.get(a.state) - rankOf.get(b.state) || b.at - a.at);
  const shown = [], known = new Map();
  for (const { checkout, ...row } of rows) {
    const one = { ...row, name: row.name ?? bare(row.title), also: [] }, first = checkout && known.get(checkout);
    if (first) { first.also.push(one); continue; }
    if (checkout) known.set(checkout, one);
    shown.push(one);
  }
  return shown;
}

// A row's state in words, like "#37 changes asked", "CI failed" or "2 to push".
export function wordsOf(row) {
  if (row.state === "lines") return [row.added, row.removed].filter(Boolean).join(" ");
  if (row.state === "push") return `${row.count} ${stateOf("push").says}`;
  return row.number ? `#${row.number} ${stateOf(row.state).says}` : stateOf(row.state).says;
}
// The same for the row's hover card, which has room to say what the numbers are.
export function spelled(row) {
  if (row.state === "lines") return `${[row.added && `${row.added.slice(1)} lines added`, row.removed && `${row.removed.slice(1)} removed`].filter(Boolean).join(", ")}, not committed`;
  if (row.state === "push") return `${row.count} ${row.count === 1 ? "commit" : "commits"} to push`;
  return wordsOf(row);
}

// The stages a row goes through, with the one it's at: { name, at } where `at` is "done", "now" or
// "next". A review can start before CI passes, which then isn't done.
export function stagesOf(row) {
  const stages = row.number ? STAGES : PUSH_STAGES, now = stages.indexOf(stateOf(row.state).stage);
  return stages.map((name, i) => ({ name, at: i < now && (name !== "CI" || row.ci === "passed") ? "done" : i === now ? "now" : "next" }));
}

// What the activity log should hear of, from what the script answered: each push CI is done with, and
// each merged pull request, as { key, folder, args } for the `activity` command. Words that could start
// with a dash go after an =, or it would take them for an option. It leaves out what
// isn't on a main branch, and knows a push that push-watch told it of already.
export function newsOf({ folders = {}, repos = {} }, sessions, now) {
  const news = [], names = (all) => all.map((s) => s.name).join(", "), recent = (one) => now - one.at < FAILED_MS;
  for (const [repo, { pushes = [], merged = [] }] of Object.entries(repos)) {
    const here = sessions.filter((s) => folders[s.folder]?.repo === repo), folder = here.length && folders[here[0].folder].checkout;
    if (!folder) continue;
    for (const push of pushes.filter((one) => recent(one) && ["passed", "failed"].includes(one.state))) {
      const by = names(here.filter((s) => (folders[s.folder].made ?? []).some(([sha, at]) => sha === push.sha && s.since <= at * 1000 + 999)));
      news.push({ key: `${push.sha} ${push.state}`, folder, at: push.at, args: ["pushed", push.state, "--branch", push.branch, "--commit", push.sha, "--since", String(Math.floor(push.pushed / 1000)), "--at", String(push.at), "--link", push.url, `--title=${push.title}`, `--by=${by}`] });
    }
    for (const pr of merged.filter(recent)) news.push({ key: pr.url, folder, at: pr.at, args: ["merged", pr.url, "--branch", pr.branch, "--at", String(pr.at), `--title=${pr.title}`, `--by=${names(here.filter((s) => folders[s.folder].branch === pr.branch))}`] });
  }
  return news.sort((a, b) => a.at - b.at);
}

const asked = (nameOf) => terminals().filter((k) => k.state === "live" && k.program?.agent && k.cwd && !k.address.includes("/"))
  .map((k) => ({ address: k.address, name: nameOf(k), folder: k.cwd, since: k.created_ms ?? 0 }));

// The repos still looked in that the script had no answer about.
const kept = (folders, repos = {}) => Object.fromEntries(Object.values(folders).filter((at) => at?.repo in repos).map((at) => [at.repo, repos[at.repo]]));

export class Pipeline {
  constructor(cx, persist, nameOf) {
    this.persist = persist;
    this.nameOf = nameOf;
    this.tried = new Set(); // The folders last asked about, so one that gives no answer isn't asked on every draw.
    // What was last answered, so a new copy of the sidebar draws it on its first frame.
    try { this.found = JSON.parse(localStorage.getItem("pipeline")) ?? {}; } catch { this.found = {}; }
    if (!persist) return;
    cx.timer.every(EVERY_MS, (cx) => { if (window()?.visible) this.refresh(cx); });
    this.refresh(cx);
  }

  get folders() { return this.found.folders ?? {}; }
  rows(now = Date.now()) { return pipelineRows(this.found, asked(this.nameOf), now); }

  // Asks again at once when an agent starts in a folder not looked at yet, or ends its turn or the wait
  // after it, since that is when there is a commit or a push to show. Called on each draw.
  due(cx) {
    if (!this.persist) return;
    const busy = (k) => (waitingOnly(k) ? "waiting" : k.status === "working" ? "working" : "");
    const was = this.was ?? new Map(), agents = terminals().filter((k) => k.state === "live" && k.program?.agent && !k.address.includes("/"));
    this.was = new Map(agents.map((k) => [k.address, busy(k)]));
    const settled = agents.some((k) => was.get(k.address) && was.get(k.address) !== busy(k) && busy(k) !== "working");
    if (!this.looked || settled || agents.some((k) => k.cwd && !(k.cwd in this.folders) && !this.tried.has(k.cwd))) this.refresh(cx);
  }

  refresh(cx) {
    // Asked again during a look: one more after it, rather than none.
    if (this.asking) { this.again = true; return; }
    if (loading()) return;
    this.looked = true;
    const folders = [...new Set(asked(this.nameOf).map((s) => s.folder))];
    this.asking = true;
    this.tried = new Set(folders);
    this.again = false;
    cx.spawn(async (cx) => {
      try {
        // Awaited with no folders too: a draw can start this, and Herdr refuses a redraw asked for during one.
        const found = await (folders.length ? this.look(folders) : { folders: {}, repos: {} });
        if (!found) return;
        for (const { error } of [...Object.values(found.folders), ...Object.values(found.repos)].filter((x) => x?.error)) warn("pipeline", error);
        // Signed out or offline: what GitHub said last still stands, beside the new counts.
        const repos = Object.fromEntries(Object.entries(found.repos).map(([repo, said]) => [repo, said.error ? this.found.repos?.[repo] ?? {} : said]));
        // And so does what a folder last was, when git couldn't say this time.
        const now = Object.fromEntries(Object.entries(found.folders).map(([folder, said]) => [folder, said?.error ? this.folders[folder] ?? null : said]));
        const next = { folders: now, repos: { ...kept(now, this.found.repos), ...repos } };
        cx.spawn(() => this.tell(found));
        if (JSON.stringify(next) === JSON.stringify(this.found)) return;
        this.found = next;
        localStorage.setItem("pipeline", JSON.stringify(next));
        cx.notify();
      } finally {
        this.asking = false;
        if (this.again) this.refresh(cx);
      }
    });
  }

  // One at a time, oldest first, as they happened. Without the log on this computer there is nobody to tell.
  async tell(found) {
    if (this.telling) return;
    this.telling = true;
    try {
      const told = () => { try { return JSON.parse(localStorage.getItem(TOLD)) ?? []; } catch { return []; } };
      const known = new Set(told()), news = newsOf(found, asked(this.nameOf), Date.now()).filter(({ key }) => !known.has(key)), activity = `${userHome()}/.local/bin/activity`;
      if (!news.length || (await readTextFile(activity).catch(() => null)) == null) return;
      for (const { key, folder, args } of news) {
        const r = await exec("node", [activity, ...args], { cwd: folder, timeout: TELL_MS }).catch((err) => warn("node activity", err));
        // What it calls misuse (64) never gets better. Anything else is told again with the next look.
        if (r?.code === 0 || r?.code === 64) localStorage.setItem(TOLD, JSON.stringify([...told(), key].slice(-TOLD_MOST)));
        if (r?.code) warn("activity", r.stderr.trim().split("\n")[0]);
      }
    } finally { this.telling = false; }
  }

  async look(folders) {
    const r = await exec("node", [badgeScript(), "--pipeline", ...folders], { timeout: LOOK_MS }).catch((err) => warn("node badge.mjs --pipeline", err));
    if (!r) return null;
    if (r.code !== 0) return warn("badge.mjs --pipeline", r.stderr.trim());
    try { return JSON.parse(r.stdout); } catch (err) { return warn("badge.mjs --pipeline output", err); }
  }
}
