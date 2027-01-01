// Whose work is whose, and how far along: what joins the pipeline (pipeline.js), the plans Docs found and the
// activity log to one agent, for its row and its card.

import { inPushSession, whoHas } from "./shared/failures.js";
import { hc, window } from "herdr";
import { terminals } from "./shared/one-read.js";
import { isAgent } from "./shared/sessions.js";
import { tellReaders, told, toldKept } from "./shared/tell.js";
import { LINKS, linkKey } from "./shared/links.js";
import { foundOf, lookUp } from "./shared/link-looks.js";
import { STAGES, pullsOf, stagesOf } from "./shared/stages.js";
import { isHq, loading, nameOf, sayOf, spoken } from "./parts.js";
import { countsOf, readyToPush, spelled, stateOf, stepsFor } from "./pipeline.js";
import { projectNamed } from "./projects.js";
import { dayOf, oneLine } from "./shared/activity.js";
import { day } from "./shared/format.js";
import { drawn, hueIn, stands } from "./shared/agent-card.js";
import { titleOf } from "./shared/gist.js";
import { PLANS } from "./shared/docs-page.js";
import { isHidden } from "./shared/hidden-repos.js";
import { bare, changeIn, pullMark } from "./shared/titles.js";
import { lastAsk, lastWords } from "./shared/last-words.js";
import { STEP_LABEL, labelled } from "./shared/steps.js";
import { waitingOn } from "./shared/waiting.js";
import { shippedIn } from "./shared/shipped.js";
import { isOn } from "./shared/today.js";
import { laterThan } from "./shared/home-data.js";
import { isShipped } from "./shared/steps-view.js";
import { StepTimes } from "./step-times.js";
import { stepState } from "./shared/work-states.js";
import { TICKETS, ticketIn } from "./shared/tickets.js";
import { changeOf, showsCode } from "./shared/work-rows.js";

// The color a row's state takes, by its name: trouble has the one that says something went wrong, everywhere.
// By name, for Home to draw in its own theme.
export const hueName = (row) => {
  const { color, loud } = stateOf(row.state);
  return loud ? "wrong" : color;
};
export const hueOf = (t, row) => hueIn(t, hueName(row));

// The mark in front of such a row's name: what kind of change a pull request is, and for the rest how it stands, since that's all they are.
export const markOf = (row) => (row.number ? pullMark(row) : stateOf(row.state).icon);
// What that mark means, like "Fix in chat", or null for what has none.
export const kindOf = (row) => (row.number ? (changeIn(row.title)?.says ?? null) : null);
// Whether it's one to act on: it failed, someone wants changes, or it's approved and only has to go in. One that failed stays that with
// somebody on it, or a press on Fix it would send its row away from under the pointer.
export const isYours = (row) => row.state === "approved" || Boolean(stateOf(row.state).loud);
// A change of order waits while the pointer is on the rows, so none moves under a press, but not for one left lying there.
export const HOLD_MS = 30_000;
// The last updated comes first, whatever its kind, repo or state, and one you put aside last (Tommy, 12/29: "newest first"). `rowOf` gives
// the row of one of `list`, and what has no page stays where it is. With `places`, those known by it keep their order.
const newest = (a, b) => Number(Boolean(a.parked)) - Number(Boolean(b.parked)) || (b.at ?? 0) - (a.at ?? 0);
function inOrder(list, rowOf, places) {
  const placeOf = (row) => places?.get(row.id) ?? places?.size ?? 0;
  for (const isPull of [true, false]) {
    const at = list.flatMap((one, i) => (rowOf(one).url && Boolean(rowOf(one).number) === isPull ? [i] : [])),
      sorted = at
        .map((i) => ({ one: list[i], row: rowOf(list[i]) }))
        .sort((a, b) => placeOf(a.row) - placeOf(b.row) || newest(a.row, b.row));
    for (const [n, i] of at.entries()) list[i] = sorted[n].one;
  }
}

const counted = (counts) => (counts.added || counts.removed ? counts : null); // A renamed file or a changed picture has no lines.

function contextOf({ ctx, ctxhigh, ctxleft }) {
  const [, percent, tokens] = /^(\d+)% (\S+)$/.exec(ctxhigh || ctx || "") ?? [];
  if (!percent) return null;
  let says = `Context ${percent}% full`;
  // Only OpenCode includes the window. Ignore an old estimate if Claude took over its terminal.
  if (tokens.includes("/") && ctxleft) {
    if (ctxleft === "0K") says += ", summary due";
    else says += `, ${ctxleft === "<1K" ? ctxleft : `~${ctxleft}`} to summary`;
  }
  return { percent: Number(percent), high: Boolean(ctxhigh), says };
}

// A row and the rest of its checkout's work, a line each, for a card. What CI came to is the first of them, as the last of its `steps`
// says it, and a pull request's own line says the rest of it, `withKind` what kind of change it is too.
function plainLines(row, steps, withKind = false) {
  const ci = steps?.at(-1).ci,
    line = (one) => ({
      icon: stateOf(one.state).icon,
      hue: hueName(one),
      says: spelled(one),
      code: one.state === "joined" ? one.into : null,
      counts: ["lines", "push"].includes(one.state) ? counted(countsOf(one)) : null,
      url: one.url,
      change: showsCode(one) ? changeOf(one) : null,
    });
  const rest = (row ? [row, ...row.also] : [])
    .filter((one) => !ci || one.number || one.url !== ci.url || !one.url)
    .map((one) => (ci && one === row && one.number && one.review ? { ...one, state: one.review } : one));
  return [
    ...(ci
      ? [
          {
            ...line({ state: row?.url && !row.number ? row.state : ci.state, also: [] }),
            ...(ci.quiet && { hue: "muted" }),
            says: ci.says,
            url: ci.url,
          },
        ]
      : []),
    ...rest.map((one) => {
      const kind = withKind && one.number === row.number && kindOf(one);
      return kind
        ? {
            ...line(one),
            says: `${spelled(one)}, ${/^[A-Z]{2}/.test(kind) ? kind : kind[0].toLowerCase() + kind.slice(1)}`,
          }
        : line(one);
    }),
  ];
}
export const linesOf = (t, row, steps, withKind) => drawn(t, { work: plainLines(row, steps, withKind) }).work;

// The branch it works on, which its row leaves out since it mostly says the name again. Null on the main one, which goes without saying.
const branchLine = (branch) =>
  branch && !["main", "master"].includes(branch)
    ? { id: "branch", icon: "mods/tc-docs/git-branch.svg", hue: "muted", says: branch, code: branch }
    : null;

const LATELY = 3;
// The terminal label that says what a session's work is for, in a sentence. HQ gives its workers one, and a session can
// set its own.
const GOAL_LABEL = "tc.goal";
export const goalOf = (k) => oneLine(k?.labels?.[GOAL_LABEL]);
// What counts as something it finished, of what the log has.
const FINISHED = new Set(["shipped", "read"]);
// When each agent's step label last changed, kept for the next copy of the sidebar. More than run in a day.
const PULLS = "work.pulls", // The pull request of each doc's work (shared/stages.js).
  LOOKED = { merged: "merged", closed: "closed", open: "review", "a draft": "testing" }, // In link-title.mjs's words.
  ASKED = 5; // Pull requests asked about at a time, each a call to GitHub.
const LABELS = "work.labels",
  LABELS_MOST = 100,
  START = new Set(["plan", "build"]);
// How long after an agent stops or starts its words are read, for what it's still writing.
const SETTLE_MS = 1000,
  READS = 3; // How often a terminal that can't be read is tried.
// Which session pushed what, by the row's id, kept for when it has closed, since Git only tells it of the ones that run.
const PUSHED = "work.pushed",
  PUSHED_MOST = 200;
const stepAt = (steps) => steps.find(({ at }) => at === "now")?.id ?? null;
const LIVE = new Set(["working", "waiting", "blocked"]),
  turnOf = (k) => `${k.status}|${k.turn ?? ""}`;

// What is left to do of `all` that is in one folder, for a row no session's own row has. A push whose CI runs or passed is nothing to act on, so only its
// session says that one, and what else is in its folder stands in its place.
function toDo(all) {
  const [first, ...also] = all.filter((one) => !one.url || one.number || stateOf(one.state).loud);
  return first && { ...first, also };
}

// What the log has of the day `now` is in. Its entries are the same list until it grows, and going through a week of them, each time's
// day worked out, took a third of a draw.
const todays = new WeakMap();
export function ofToday(entries, now = Date.now()) {
  const day = dayOf(now),
    was = todays.get(entries);
  if (was?.day === day) return was.list;
  const list = entries.filter(isOn(now));
  todays.set(entries, { day, list });
  return list;
}

// A failure links every run since the last pass, but names only the newest
// push's author. A close can mention a run without having pushed it.
const authors = new WeakMap();
function byRun(entries) {
  let runs = authors.get(entries);
  if (!runs) {
    runs = new Map();
    for (const entry of entries) {
      if (entry.kind !== "wrong" || !entry.id.startsWith("failed-")) continue;
      for (const url of entry.newest?.links ?? []) if (!runs.has(url)) runs.set(url, entry);
    }
    authors.set(entries, runs);
  }
  return runs;
}

export class Work {
  // `isHeld` is whether the pointer is on the rows.
  constructor(pipeline, log, persist, isHeld = () => false) {
    this.isHeld = isHeld;
    this.heldAt = null;
    this.lets = false;
    this.places = new Map(); // A row's id -> its place in the last order that wasn't held.
    this.pipeline = pipeline;
    this.log = log;
    this.persist = persist;
    this.plans = new Map(); // Each session's doc, by its address.
    this.words = new Map();
    this.opened = new Map();
    this.due = new Set();
    this.live = new Map();
    this.running = new Map();
    this.loose = [];
    this.times = new StepTimes(persist);
    try {
      this.labels = new Map(JSON.parse(localStorage.getItem(LABELS)) ?? []);
    } catch {
      this.labels = new Map();
    }
    this.asked = []; // The pull requests GitHub was asked about for a doc.
    try {
      this.pushed = new Map(JSON.parse(localStorage.getItem(PUSHED)) ?? []);
    } catch {
      this.pushed = new Map();
    }
  }

  // A recorded push outranks an earlier guess from the checkout. Two
  // sessions sharing a folder don't say which one to hand a failure to.
  signed(row, running) {
    if (!row.url) return;
    const all = (row.whose ?? []).filter((at) => running.has(at)),
      others = all.filter((at) => !isHq(running.get(at))),
      push = row.failure && byRun(this.log.entries).get(row.failure.url),
      session = push?.newest.session,
      known = push?.by || this.pushed.get(row.id),
      from = session
        ? all.filter((at) => inPushSession(running.get(at), session))
        : known
          ? all.filter((at) => nameOf(running.get(at)) === known)
          : others.length
            ? others
            : all,
      own = from.filter((at) => !from.includes(running.get(at).parent)),
      names = own.map((at) => nameOf(running.get(at)));
    // Don't remember HQ merely because it was the only session in the folder.
    if (own.length === 1 && names[0] && (session || known || others.length) && this.pushed.get(row.id) !== names[0]) {
      this.pushed.delete(row.id);
      this.pushed.set(row.id, names[0]);
      if (this.persist) localStorage.setItem(PUSHED, JSON.stringify([...this.pushed].slice(-PUSHED_MOST)));
    }
    if (!row.failure) return;
    Object.assign(row.failure, { from: own, by: own.length ? names : [known].filter(Boolean) });
  }

  // Asks for the draw that lets go of a held order, since the pointer leaving a row draws only that row. Home looks here too, and one
  // it let go of (`lets`) is still to be drawn in the list.
  tick(cx, now = Date.now()) {
    if (!this.lets && (this.heldAt === null || (this.isHeld() && now - this.heldAt < HOLD_MS))) return;
    this.lets = false;
    cx.notify();
  }
  // Once a draw. A row that could be several sessions' is nobody's, since Git can't say which did it. HQ has no
  // task of its own, and a helper in its parent's folder is on its parent's.
  // `drawn` are the addresses with a row: work of one without has a row of its own.
  look(drawn, now = Date.now()) {
    const running = (this.running = new Map(
        terminals()
          .filter((k) => k.state === "live")
          .map((k) => [k.address, k]),
      )),
      live = (this.live = new Map([...running].filter(([at]) => drawn.has(at))));
    this.owned = new Map();
    this.loose = [];
    this.all = []; // Every row with something to do, with its agent, or null, and the names of each it could be from, in the order they're shown.
    // A worktree goes from one session to the next, so it's the newest one's while those before it are at rest. In the repo's own folder it could
    // be any of them. One that never had a turn made none of it.
    const isNext = ([, ...before]) => before.every((at) => ["idle", "done"].includes(live.get(at).status));
    const ownerOf = ({ whose, isWorktree }) => {
      const could = (whose ?? []).filter((at) => live.has(at) && !isHq(live.get(at))),
        all = could.filter((at) => !could.includes(live.get(at).parent)),
        began = all.filter((at) => live.get(at).turn !== 0),
        own = isWorktree && began.length && isNext(began) ? began.slice(0, 1) : all;
      return own.length === 1 && !this.owned.has(own[0]) ? own[0] : null;
    };
    for (const row of this.pipeline.rows(now)) {
      for (const one of [row, ...row.also]) this.signed(one, running);
      // Behind a push that's HQ's, the edits in its folder can be one session's.
      let left = toDo([row, ...row.also]);
      const mine = [row, left].find((one) => one && ownerOf(one)),
        owner = mine ? ownerOf(mine) : null;
      if (owner) this.owned.set(owner, mine);
      else if (loading()) continue; // Until Herdr knows every agent, whose it is can't be told.
      // Of a repo you hid, what's only here is still something to see.
      if (!owner && left?.number && isHidden(left.repo)) left = toDo(left.also.filter((one) => !one.number));
      if (!left) continue;
      const from = (left.whose ?? []).filter((at) => running.has(at) && !isHq(running.get(at))),
        whose = from.filter((at) => !from.includes(running.get(at).parent)),
        by = whose.map((at) => nameOf(running.get(at)));
      // A click goes to one its card names, and to HQ only when the work is nobody else's.
      const address = left.url ? null : (whose[0] ?? left.address);
      if (!owner)
        this.loose.push({ ...left, address, by, opens: running.has(address) ? nameOf(running.get(address)) : null });
      this.all.push({
        row: { ...left, address, opens: running.has(address) ? nameOf(running.get(address)) : null },
        owner,
        by,
      });
    }
    inOrder(this.loose, (row) => row);
    inOrder(this.all, ({ row }) => row);
    // Held from when the first one would move, not from when the pointer came.
    const ids = this.all.map(({ row }) => row.id),
      moves = this.places.size > 0 && this.isHeld() && ids.some((id, i) => this.places.get(id) !== i);
    const was = this.heldAt;
    this.heldAt = moves ? (this.heldAt ?? now) : null;
    if (moves && now - this.heldAt < HOLD_MS) {
      inOrder(this.loose, (row) => row, this.places);
      inOrder(this.all, ({ row }) => row, this.places);
    } else {
      this.lets ||= was !== null;
      this.heldAt = null;
      this.places = new Map(ids.map((id, i) => [id, i]));
    }
    // When each one's step label last changed, and when it last went `back` to the start, which a later step keeps. One that was there from the start could be from any time.
    let changed = false;
    for (const [at, k] of live) {
      const value = k.labels?.[STEP_LABEL] ?? "",
        had = this.labels.get(at);
      if (had && had.value === value) continue;
      this.labels.delete(at); // Last, so the oldest go first.
      const since = had ? now : 0;
      this.labels.set(at, { value, at: since, back: START.has(labelled(value)?.now) ? since : had?.back });
      changed = true;
    }
    if (changed && this.persist) localStorage.setItem(LABELS, JSON.stringify([...this.labels].slice(-LABELS_MOST)));
    this.plans = new Map((toldKept(PLANS) ?? []).map((plan) => [plan.address, plan]));
    const agents = [...running.values()].filter(isAgent);
    this.named = Map.groupBy(agents, (k) => nameOf(k)?.toLowerCase());
    this.found = new WeakMap(); // What `of` gave since.
    this.logged(now);
  }
  // What the log says of each, worked out again once it has grown or the day has turned.
  logged(now) {
    const { entries } = this.log,
      lately = ofToday(entries, now);
    if (this.lately === lately) return;
    const byName = (entry) => entry.by.toLowerCase();
    // A decision's title covers every reply. Mixed sessions and old board names without a destination stay in Activity.
    this.did = Map.groupBy(lately, ({ by, kind, answers }) => {
      const session = answers?.[0]?.asker;
      if (answers?.some((a) => a.asker !== session)) return null;
      if (session) return `id:${session}`;
      if (kind === "decided" && answers?.some(({ id, key, who, to }) => !to && (who || key === `board-${id}`)))
        return null;
      return by && `name:${by.toLowerCase()}`;
    });
    // How each one's work last came out, whichever day that was. What else it did since, like leaving a doc, doesn't undo it.
    this.went = Map.groupBy(
      entries.filter((entry) => entry.by && ["shipped", "wrong"].includes(entry.kind)),
      byName,
    );
    // What each one finished, any day the log has.
    this.ended = Map.groupBy(
      entries.filter((entry) => entry.by && FINISHED.has(entry.kind)),
      byName,
    );
    this.today = dayOf(now);
    this.shipped = shippedIn(lately);
    this.lately = lately; // Last, since a draw can be cut off on the way.
  }

  // Every row's failure, for what's worth knowing before anyone looks.
  failures() {
    return (this.all ?? []).flatMap(({ row }) => row.failure ?? []);
  }

  // { row, by } for each no agent in `shown` has, for a list that leaves some agents out, so none is lost between the two.
  besides(shown) {
    return (this.all ?? []).filter(({ owner }) => !shown.has(owner));
  }

  // Consider every live agent of this name that was already here, even when only one card is drawn.
  onCard(k, { by, at, repo, answers }) {
    const agents = this.named.get(by.toLowerCase()),
      own = agents?.find((one) => one.address === k.address);
    if (!own || own.created_ms !== k.created_ms || at < own.created_ms) return false;
    // Use the checkout directly: the project list's fallback by name can give both agents the same project.
    const project = (one) => projectNamed(this.pipeline.folders?.[one.cwd]?.main)?.toLowerCase(),
      here = repo && project(own);
    if (here && here !== repo.toLowerCase()) return false;
    // An answer says which terminal asked, even when it was typed in another. Never fall back from a closed one.
    // One HQ asked for an agent went to HQ's terminal and says `who` it's about, so its address decides only among those of that name.
    const sure = answers?.filter(({ who, to }) => !who || agents.some(({ address }) => address === to));
    if (sure?.some(({ to }) => to)) return sure.every(({ to }) => to === k.address);
    // An unknown project can't break a tie in either direction.
    return agents.every((one) => {
      if (one === own || one.created_ms > at) return true;
      const there = here && project(one);
      return there && there !== here;
    });
  }
  didToday(k) {
    const did = this.did.get(`name:${nameOf(k)?.toLowerCase()}`)?.filter((entry) => this.onCard(k, entry)) ?? [],
      session = k.labels?.["tc.session"],
      asked =
        session && this.running.get(k.address)?.labels?.["tc.session"] === session && this.did.get(`id:${session}`);
    return asked ? [...asked, ...did].sort((a, b) => b.at - a.at) : did;
  }

  // { row, steps, wrong, ready, plan, did } for one agent, which a draw asks for a few times over.
  of(k) {
    if (!k || isHq(k)) return { did: k ? this.didToday(k) : [] };
    if (!this.found.has(k)) this.found.set(k, this.find(k));
    return this.found.get(k);
  }
  // Where the work of each doc stands, for Docs, looked at again when any of what it goes by has changed.
  tellStages(cx) {
    const from = () => [this.owned, this.plans, this.pipeline.found, told(LINKS), ...this.asked.map(foundOf)],
      now = from();
    if (!this.persist || (now.length === this.stagesFrom?.length && now.every((one, i) => one === this.stagesFrom[i])))
      return;
    const works = [...this.plans.values()].flatMap(({ address, path }) =>
        path ? [{ path, row: this.owned.get(address) ?? null }] : [],
      ),
      merged = new Set(
        Object.values(this.pipeline.found?.repos ?? {}).flatMap((repo) => (repo.merged ?? []).map(({ url }) => url)),
      ),
      open = new Map(
        this.pipeline
          .rows()
          .flatMap((row) => [row, ...row.also])
          .filter(({ number }) => number)
          .map(({ url, review }) => [url, review === "draft" ? "testing" : "review"]),
      );
    const standsOf = (url) => {
      if (open.has(url)) return open.get(url);
      if (merged.has(url) || told(LINKS)?.get(linkKey(url))?.says === "merged") return "merged";
      return LOOKED[foundOf(url)?.stands] ?? null;
    };
    // Kept by all windows together, so each time it's what they have now and not what this one had.
    let was = new Map();
    try {
      was = new Map(JSON.parse(localStorage.getItem(PULLS)) ?? []);
    } catch {
      /* Then it starts anew. */
    }
    const pulls = pullsOf(was, works, standsOf);
    if (pulls !== was) localStorage.setItem(PULLS, JSON.stringify([...pulls]));
    const stages = stagesOf(pulls, works);
    if (JSON.stringify(stages) !== JSON.stringify(toldKept(STAGES) ?? null)) tellReaders(STAGES, stages);
    // One that's no longer among the open ones merged or was closed where nobody looks now, like in a repo with no session for a week.
    if (this.pipeline.found && cx) {
      this.asked = [...pulls.values()]
        .filter(({ url, stands }) => !open.has(url) && !["merged", "closed"].includes(stands))
        .map(({ url }) => url)
        .slice(-ASKED);
      for (const url of this.asked) lookUp(url, cx);
    }
    this.stagesFrom = from();
  }
  find(k) {
    const row = this.owned.get(k.address) ?? null,
      plan = this.plans.get(k.address) ?? null,
      did = this.didToday(k);
    // A later failure only counts against the same agent. One working another day is on the next thing.
    const last = this.went
        .get(nameOf(k)?.toLowerCase())
        ?.find((entry) => this.onCard(k, entry) && (k.status !== "working" || dayOf(entry.at) === this.today)),
      label = k.labels?.[STEP_LABEL];
    // At work a good while after it shipped it's on something new, and until it says what, its last job's check isn't where that stands.
    // A push since then is the next job's own, whose line in the log comes only once its CI is done.
    const shipped = this.shippedAt(k),
      pushed = row?.main ? (row.pushed ?? row.at) : 0,
      going = pushed > shipped && row.state === "checking",
      again =
        k.status === "working" &&
        shipped != null &&
        !going &&
        laterThan({ since: Date.now() }, { at: Math.max(shipped, pushed) });
    // Back at the start since then, it's on the next thing, whether or not it has got further with that. A step marked done
    // later, as HQ does for a review it knows of, isn't that.
    const back = this.labels.get(k.address)?.back,
      anew = row?.state !== "joined" && back > (row?.main ? (row.pushed ?? row.at) : last?.at);
    // Its turn is over and its commits only wait to be pushed. One that never had a turn made none of them.
    const ready = ["idle", "done"].includes(k.status) && k.turn > 0 && readyToPush(row);
    // Nor did it make the edits there, so they don't put it at Build.
    const found =
      ["idle", "done"].includes(k.status ?? "idle") && k.turn === 0 && ["lines", "push"].includes(row?.state);
    // A failure someone else is on, or that a newer push may have mended.
    const has = row?.failure && whoHas(row.failure),
      seenTo = Boolean(has?.on),
      wrong = Boolean(row && stateOf(row.state).loud) && !seenTo,
      steps = stepsFor(found ? null : row, {
        plan: Boolean(plan),
        settled: Boolean(plan?.settled),
        label,
        ready,
        anew,
        seenTo,
        shipped: last?.kind === "shipped" && !anew ? last : null,
      });
    return {
      row,
      plan,
      did,
      ready,
      goal: goalOf(k),
      wrong,
      seenTo,
      waitingFor: seenTo && has.says,
      steps: again && !wrong && !seenTo && steps && isShipped(steps) ? null : steps,
    };
  }

  // Which step each agent is at and whether it's at work on it, for how long that takes. A command left running is work too. While the
  // window is hidden nobody asks Git or GitHub, so until they've answered again only a session's own label is news, and so it
  // is for one whose checkout has work that could be another's.
  // Whether one came to another step, whose time its row then says.
  time(now = Date.now()) {
    if (!this.did || loading()) return false;
    const agents = terminals().filter((k) => k.state === "live" && k.program?.agent && !isHq(k));
    this.shownAt = window()?.visible ? (this.shownAt ?? now) : null;
    const fresh = this.shownAt != null && this.pipeline.answered > this.shownAt,
      shared = new Set(this.loose.flatMap(({ whose }) => whose ?? [])),
      begun = () =>
        agents.map(({ address }) => this.times.began(address, this.times.on.get(address)?.step) ?? "").join(),
      was = begun();
    this.times.look(
      agents.map((k) => {
        const { steps, row } = this.of(k);
        return {
          address: k.address,
          step: steps ? stepAt(steps) : "",
          said: labelled(k.labels?.[STEP_LABEL])?.now,
          sure: fresh && (Boolean(row) || !shared.has(k.address)),
          busy: k.status === "working",
          born: k.created_ms ?? 0,
        };
      }),
      now,
    );
    return begun() !== was;
  }
  timeOn(k, steps) {
    return steps ? this.times.says(k.address, stepAt(steps), Date.now(), !LIVE.has(k.status)) : null;
  }

  // When it came to the step it's at, or null where that isn't known.
  stepBegan(k, steps) {
    return k && steps ? this.times.began(k.address, stepAt(steps)) : null;
  }

  // The one doc it's written up in, for its card, or null.
  docOf({ plan }) {
    return plan ? { path: plan.path, title: plan.title, says: plan.says ?? "", at: plan.at ?? null } : null;
  }

  // The number its work goes by, as { says, url }, or null: its pull request's, else its ticket's by its branch, its doc's folder or its name.
  numberOf(k) {
    if (!k || isHq(k)) return null;
    const { row, plan } = this.of(k),
      pull = [row, ...(row?.also ?? [])].find((one) => one?.number);
    if (pull) return { says: `#${pull.number}`, url: pull.url };
    // Those folders are this computer's, and a session elsewhere can have one by the same path.
    const branch = k.address?.includes("/") ? null : this.pipeline.folders?.[k.cwd]?.branch;
    return ticketIn([branch, plan?.path?.split("/").at(-2)], nameOf(k), toldKept(TICKETS) ?? {});
  }

  // What it's for, by its label, else its plan's title, else its change's.
  task({ goal, plan, row }) {
    return goal || (plan?.title ?? (row?.title ? bare(row.title) : null));
  }

  // Reads the last words of each agent once it's at another turn or status, before anyone points at it, since a card is up
  // at once when the pointer comes from another one. One terminal at a time.
  ahead(cx) {
    for (const [at, k] of this.live) if (this.words.get(at)?.turn !== turnOf(k)) this.due.add(at);
    if (!this.due.size || this.reading) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      try {
        await cx.sleep(SETTLE_MS);
        for (const at of this.due) {
          this.due.delete(at);
          await this.read(at);
        }
      } finally {
        this.reading = false;
      }
    });
  }
  // With none in its terminal, the ones it had stay. One that couldn't be read is read again, a few times, or what it asked would be missed.
  async read(at) {
    const k = this.live.get(at);
    if (!k) return;
    const turn = turnOf(k),
      r = await hc(["read", at]).catch(() => null),
      ok = r?.code === 0,
      was = this.words.get(at),
      failed = ok ? 0 : was?.of === turn ? was.failed + 1 : 1;
    this.words.set(at, {
      turn: ok || failed >= READS ? turn : null,
      of: turn,
      failed,
      words: (ok && lastWords(r.stdout)) || (was?.words ?? ""),
      // Only Claude Code marks which words are its own.
      asks: ok ? { of: k.turn ?? 0, says: k.program?.key === "claude" ? lastAsk(r.stdout) : null } : null,
    });
  }
  // The question the turn it's at rest after ended on, null for one that asked nothing, or undefined while that isn't read.
  asks(k) {
    const it = this.words.get(k.address)?.asks;
    return it?.of === (k.turn ?? 0) ? it.says : undefined;
  }
  // Its last words as far as they're known. One at work says more as it goes, so it's read again when its card is about to
  // open, which `opened` counts (null until then), for each on its own, since two are drawn as one card takes another's place. Nothing is redrawn for that: the card draws as it comes up.
  said(k, cx, opened) {
    if (opened != null && opened !== this.opened.get(k.address) && (LIVE.has(k.status) || !this.words.has(k.address))) {
      this.opened.set(k.address, opened);
      cx.spawn(() => this.read(k.address));
    }
    return this.words.get(k.address)?.words ?? "";
  }

  // Whether what Git and GitHub last said can have been so for a while.
  get lapsed() {
    return Boolean(this.pipeline.lapsed);
  }
  // When it last shipped, or null.
  shippedAt(k) {
    return (
      this.went.get(nameOf(k)?.toLowerCase())?.find((entry) => entry.kind === "shipped" && this.onCard(k, entry))?.at ??
      null
    );
  }

  // The last thing it finished, of what the log has, or null. A session of the same name before it can have finished others.
  finishedBy(k) {
    const last = this.ended.get(nameOf(k)?.toLowerCase())?.find((entry) => this.onCard(k, entry));
    return last ? { title: last.title, at: last.at, kind: last.kind } : null;
  }

  // The part of its card that has no words of its own: how full it is, where its work stands and what it did
  // lately, as plain data, since the Home page draws it too (shared/home-data.js).
  more(k, { row, did, steps } = this.of(k), now = Date.now()) {
    return {
      finished: this.finishedBy(k),
      work: [branchLine(this.pipeline.folders?.[k.cwd]?.branch), ...plainLines(row, steps)].filter(Boolean),
      context: contextOf(k.labels ?? {}),
      did: did
        .slice(0, LATELY)
        .map((entry) => ({ id: entry.id, kind: entry.kind, title: titleOf(entry), at: day(entry.at, { now }) })),
    };
  }

  // What its card says (shared/agent-card.js).
  facts(t, k, { name, status, since, worked, quiet = "", model, icon, opened, asks = null }, cx) {
    const work = this.of(k),
      { steps, wrong } = work,
      live = status === "idle" && steps && isShipped(steps),
      more = this.more(k, work);
    return {
      id: k.address,
      name,
      icon,
      state: live ? "shipped" : status,
      ...stands(live ? "shipped" : status, { since, worked, shippedAt: this.shippedAt(k), quiet }),
      model,
      steps,
      time: this.timeOn(k, steps),
      task: this.task(work),
      now: stepState(status, wrong),
      doc: this.docOf(work),
      doing: asks ?? spoken((status === "waiting" && waitingOn(k)) || sayOf(k)),
      said: this.said(k, cx, opened),
      ...drawn(t, more),
    };
  }
}
