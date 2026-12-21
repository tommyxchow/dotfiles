// Whose work is whose, and how far along: what joins the pipeline (pipeline.js), the plans Docs found and the
// activity log to one agent, for its row and its card.

import { hc, shared, terminals } from "herdr";
import { shortDay } from "./asks.js";
import { isHq, loading, nameOf, sayOf } from "./parts.js";
import { spelled, stateOf, stepsFor } from "./pipeline.js";
import { dayOf } from "./shared/activity.js";
import { kindIcon } from "./shared/activity-view.js";
import { PLANS } from "./shared/docs-page.js";
import { bare } from "./shared/titles.js";
import { lastWords } from "./shared/last-words.js";
import { STEP_LABEL, labelled } from "./shared/steps.js";
import { waitingOn } from "./shared/waiting.js";
import { isShipped } from "./shared/steps-view.js";
import { stateColor, workState } from "./shared/work-states.js";

// The color a row's state takes: trouble has the one that says something went wrong, everywhere.
export const hueOf = (t, row) => { const { color, loud } = stateOf(row.state); return loud ? stateColor(t, "wrong") : t[color]; };

// A row and the rest of its checkout's work, a line each, for a card.
export const linesOf = (t, row) => [row, ...row.also].map((one) => ({ icon: stateOf(one.state).icon, color: hueOf(t, one), says: spelled(one), url: one.url }));

const LATELY = 3;
// When each agent's step label last changed, kept for the next copy of the sidebar. More than run in a day.
const LABELS = "work.labels", LABELS_MOST = 100;

export class Work {
  constructor(pipeline, log, persist) {
    this.pipeline = pipeline; this.log = log; this.persist = persist; this.words = new Map();
    try { this.labels = new Map(JSON.parse(localStorage.getItem(LABELS)) ?? []); } catch { this.labels = new Map(); }
  }

  // Once a draw. A row that could be several sessions' is nobody's, since Git can't say which did it. HQ has no
  // task of its own, and a helper in its parent's folder is on its parent's.
  // `drawn` are the addresses with a row: work of one without has a row of its own.
  look(drawn, now = Date.now()) {
    const live = new Map(terminals().filter((k) => k.state === "live" && drawn.has(k.address)).map((k) => [k.address, k]));
    this.owned = new Map();
    this.loose = [];
    for (const row of this.pipeline.rows(now)) {
      const could = (row.whose ?? []).filter((at) => live.has(at) && !isHq(live.get(at))), own = could.filter((at) => !could.includes(live.get(at).parent));
      if (own.length === 1 && !this.owned.has(own[0])) this.owned.set(own[0], row);
      else if (!loading()) this.loose.push(row); // Until Herdr knows every agent, whose it is can't be told.
    }
    // When each one's step label last changed. One that was there from the start could be from any time.
    let changed = false;
    for (const [at, k] of live) {
      const value = k.labels?.[STEP_LABEL] ?? "", had = this.labels.get(at);
      if (had && had.value === value) continue;
      this.labels.delete(at); // Last, so the oldest go first.
      this.labels.set(at, { value, at: had ? now : 0 });
      changed = true;
    }
    if (changed && this.persist) localStorage.setItem(LABELS, JSON.stringify([...this.labels].slice(-LABELS_MOST)));
    this.plans = new Map((shared(PLANS) ?? []).map((plan) => [plan.address, plan]));
    const today = dayOf(now);
    const lately = this.log.entries.filter((entry) => dayOf(entry.at) === today);
    this.did = Map.groupBy(lately.filter((entry) => entry.by), (entry) => entry.by);
    this.shipped = lately.filter((entry) => entry.kind === "shipped").length;
  }

  // { row, steps, wrong, plan, did } for one agent.
  of(k) {
    if (!k || isHq(k)) return { did: this.did.get(k && nameOf(k)) ?? [] };
    const row = this.owned.get(k.address) ?? null, plan = this.plans.get(k.address) ?? null, did = this.did.get(nameOf(k)) ?? [];
    // Another session can have had the name before this one started.
    const last = did.find((entry) => entry.at >= (k.created_ms ?? 0)), label = k.labels?.[STEP_LABEL];
    // Back at the start since then, it's on the next thing.
    const anew = ["plan", "build"].includes(labelled(label)?.now) && this.labels.get(k.address)?.at > last?.at;
    return { row, plan, did, wrong: Boolean(row && stateOf(row.state).loud), steps: stepsFor(row, { plan: Boolean(plan), label, shipped: last?.kind === "shipped" && !anew ? last : null }) };
  }

  // The color of the step it's at: red while it needs you, amber while it's on it, orange when it stopped with something wrong.
  color(t, status, { wrong }) { return status === "blocked" ? stateColor(t, "blocked") : status === "working" || status === "waiting" ? stateColor(t, "working") : wrong ? stateColor(t, "wrong") : t.foreground; }

  // Its last words, read from its terminal each time its card opens, which `opened` counts (null until it's
  // about to), and again when it moves on meanwhile. The old ones stay until the new ones are there.
  said(k, cx, opened) {
    if (opened == null) return this.words.get(k.address)?.words ?? "";
    const had = this.words.get(k.address), stamp = `${opened}|${k.status}|${sayOf(k) ?? ""}|${k.turn ?? ""}`;
    if (had?.stamp !== stamp) {
      this.words.set(k.address, { stamp, words: had?.words ?? "" });
      cx.spawn(async (cx) => {
        const r = await hc(["read", k.address]).catch(() => null), words = r?.code === 0 ? lastWords(r.stdout) : "";
        if (this.words.get(k.address)?.stamp !== stamp || !words || words === had?.words) return;
        this.words.set(k.address, { stamp, words });
        cx.notify();
      });
    }
    return this.words.get(k.address).words;
  }

  // What its card says (shared/agent-card.js).
  facts(t, k, { name, status, says, age, model, icon, opened, now = Date.now() }, cx) {
    const { row, plan, steps, did, wrong } = this.of(k), live = status === "idle" && steps && isShipped(steps), label = k.labels ?? {}, high = Boolean(label.ctxhigh), [, percent, used, size] = /^(\d+)% (\S+)\/(\S+)$/.exec(label.ctxhigh || label.ctx || "") ?? [];
    return {
      id: k.address, name, icon, state: status === "done" || live ? "shipped" : status, says: live ? workState("shipped").name : says, age, model, steps,
      task: plan?.title ?? (row?.title ? bare(row.title) : null), now: this.color(t, status, { wrong }),
      work: row ? linesOf(t, row) : [],
      doing: (status === "waiting" && waitingOn(k)) || sayOf(k), said: this.said(k, cx, opened),
      context: percent && { percent: Number(percent), high, says: `${percent}% of ${size}` },
      did: did.slice(0, LATELY).map((entry) => ({ id: entry.id, icon: kindIcon(t, entry.kind), title: entry.title, at: shortDay(entry.at, now) })),
    };
  }
}
