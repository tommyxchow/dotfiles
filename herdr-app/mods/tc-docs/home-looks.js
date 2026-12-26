// What the card that opens on an agent on Home (home-cards.js) has fetched for it: the jobs of the CI run it waits on, which look.mjs
// asks GitHub for, and its last words. With no card open nothing is asked. The one whose card opens comes first and then the others
// on the page, since the pointer going on to them has their cards up at once.

import { hc } from "herdr";
import { DOC_FOLDERS } from "./shared/docs-page.js";
import { lastWords } from "./shared/last-words.js";
import { helper } from "./shared/where.js";
import { asksFor } from "./shared/stalls.js";

// A CI run's jobs take minutes, and each look is a call to GitHub.
const RUN_MS = 30_000,
  LIMIT_MS = 30_000;
// One that keeps failing is asked for twice as rarely each time, up to this.
const FAILING_MS = 300_000;
const LIVE = new Set(["working", "waiting", "blocked"]);

// Shared by every Home, so one opened later draws whole at once: address -> { run, runOf, runAt, runStamp, fails, words, wordsAt }.
const known = new Map();

const local = (agent) => !agent.address.includes("/"); // Another computer's aren't here.
const slashed = (path) => path.replace(/\\/g, "/");
// The folders an agent's pictures land in: its plan's, and the one with its name.
export function foldersOf({ name, plan }, base) {
  const docs = `${slashed(base)}/${DOC_FOLDERS[0]}`,
    own = plan && slashed(plan).replace(/\/[^/]*$/, "");
  return [
    ...new Set([own?.startsWith(`${docs}/`) && own, /^[\w.-]+$/.test(name) && `${docs}/${name}`].filter(Boolean)),
  ];
}

export class Looks {
  constructor() {
    this.wanted = [];
    this.live = (_agent) => true;
    this.opened = new Map();
    this.warned = false;
    this.busy = 0;
    this.cx = undefined; // The page's, for a look a card asks for, once it has drawn.
  }

  // The agents with a card on the page, and `live`, which says whether one's is open. A pointer that only
  // brushed a card draws nothing as it leaves, so that's asked at each look and not kept from the last draw.
  want(agents, live = (_agent) => true) {
    this.wanted = agents;
    this.live = live;
  }

  // The CI run it waits on or that stopped it, as { url, name, jobs }, or null. One that went through says nothing of what it does since.
  of({ address, state, run: url }) {
    const { run } = known.get(address) ?? {};
    return url &&
      run?.url === url &&
      (state === "waiting" || state === "wrong" || run.jobs.some((job) => !settled(job)))
      ? run
      : null;
  }
  // Its last words for the card that opens on its name: the sidebar's, which reads them each time it stops or starts. One at
  // work says more as it goes, so its are read again as the card opens, which `opened` counts.
  said(agent, opened) {
    const { address } = agent;
    if (opened != null && this.cx && this.opened.get(address) !== opened) {
      this.opened.set(address, opened);
      this.tick(this.cx); // Now, so its CI run is there as the card opens.
      if (LIVE.has(agent.state) || !agent.said) this.cx.spawn(() => this.read(agent));
    }
    const it = known.get(address);
    return (it?.wordsAt === stampOf(agent) && it.words) || agent.said || it?.words || "";
  }

  due(agent, now) {
    if (!agent.run || !local(agent)) return false;
    const it = known.get(agent.address);
    if (it?.runOf !== agent.run) return true;
    return !ended(it, agent) && now - it.runAt >= Math.min(FAILING_MS, RUN_MS * 2 ** Math.max(0, it.fails - 1));
  }

  tick(cx, now = Date.now()) {
    if (this.busy > now) return;
    const open = this.wanted.filter((agent) => this.live(agent));
    if (!open.length) return;
    const due = [open, this.wanted]
      .map((some) => some.filter((agent) => this.due(agent, now)))
      .find((some) => some.length);
    if (!due) return;
    this.busy = now + LIMIT_MS; // Each page's own, since one closed meanwhile never hears the answer and would hold up the rest.
    cx.spawn(async (cx) => {
      try {
        await this.look(cx, due, now);
      } finally {
        this.busy = 0;
      }
      this.tick(cx);
    });
  }

  async look(cx, due, now) {
    const found = await this.ask(due.map(({ address, run }) => ({ id: address, run })));
    let changed = false;
    for (const agent of due) {
      const { address, run: url } = agent,
        was = known.get(address),
        run = found[address] === undefined ? (was?.runOf === url ? was.run : null) : found[address],
        fails = found[address] === undefined ? (was?.runOf === url ? was.fails : 0) + 1 : 0;
      known.set(address, { ...was, run, runOf: url, runAt: now, runStamp: stampOf(agent), fails });
      changed ||= JSON.stringify(was?.run ?? null) !== JSON.stringify(run);
    }
    if (changed) asksFor("a CI run on Home", cx);
  }

  // Its last words, out of its terminal.
  async read(agent) {
    const { address } = agent,
      r = await hc(["read", address]).catch(() => null),
      it = known.get(address) ?? {};
    known.set(address, {
      ...it,
      words: (r?.code === 0 && lastWords(r.stdout)) || it.words || "",
      wordsAt: stampOf(agent),
    });
  }

  async ask(agents) {
    let why;
    try {
      const { code, stdout, stderr } = await helper("tc-docs/look.mjs", [JSON.stringify(agents)], {
        timeout: LIMIT_MS,
      });
      if (code === 0) return JSON.parse(stdout);
      why = String(stderr).trim().split("\n")[0];
    } catch (err) {
      why = String(err?.message ?? err);
    }
    if (!this.warned) console.log(`tc-docs: home: looks: ${why}`);
    this.warned = true;
    return {};
  }
}
const stampOf = (agent) => [agent.state, agent.since, agent.run, agent.going].join("|");
const settled = (job) => Boolean(job.to) || job.state === "skipped";
// A run whose answer is final. A pull request keeps its address when more is pushed, and a run when it's started again, so
// that holds only while the sidebar says nothing new of it.
const ended = ({ run, runStamp, fails }, agent) =>
  !fails &&
  (run === null || (run.jobs.length > 0 && run.jobs.every(settled))) &&
  !agent.going &&
  runStamp === stampOf(agent);
