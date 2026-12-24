// What an agent last had in front of it, for the card that opens on its own (home-cards.js): a picture, a change or the CI
// run it waits on, which look.mjs finds, and its last words. With no card open none is looked at. The one whose card opens
// comes first and then the others, since the pointer going on to them has their cards up at once. One at rest is
// looked at only once, since nothing of it changes until it works again or who it shares its checkout with does.

import { agents, appHome, exec, hc, home, terminals } from "herdr";
import { imageCopier } from "./shared/doc-images.js";
import { DOC_FOLDERS } from "./shared/docs-page.js";
import { lastWords } from "./shared/last-words.js";

// A working agent's newest file changes every minute or so, and each look starts Git once for each of them.
const EVERY_MS = 20_000;
// A CI run's jobs take minutes, and each look is a call to GitHub.
const RUN_MS = 30_000;
// Two changes of state in a row are one look.
const SOON_MS = 2000;
const LIMIT_MS = 30_000;
// What it was still writing as it came to rest is its own.
const SETTLE_MS = 10_000;
// One that keeps failing is asked for twice as rarely each time, up to this.
const FAILING_MS = 300_000;
const LIVE = new Set(["working", "waiting", "blocked"]);

// Shared by every Home, so one opened later draws whole at once: address -> { stamp, among, at, fails, unseen, seen, own, settled, run, runAt, runOf, runFailed, words, wordsAt }.
const known = new Map();
const copy = imageCopier("home-images");

const local = (agent) => !agent.address.includes("/"); // Another computer's files aren't here.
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
    this.all = [];
    this.live = () => true;
    this.opened = new Map();
    this.warned = false;
    this.busy = 0;
  }

  // The agents with a card on the page, out of all the sidebar shares, and `live`, which says whether one's is open. A pointer that only
  // brushed a card draws nothing as it leaves, so that's asked at each look and not kept from the last draw.
  want(agents, all = agents, live = () => true) {
    this.wanted = agents;
    this.all = all;
    this.live = live;
  }

  // What to draw for one: what it waits on or what stopped it, and otherwise the newest it has. Null until it's known, and with nothing.
  of({ address, state }) {
    const it = known.get(address);
    if (!it) return null;
    const { seen, run } = it,
      began = run && Math.max(0, ...run.jobs.map((job) => job.from ?? 0));
    if (run && (state === "waiting" || state === "wrong" || !seen || began > seen.at)) return { kind: "run", ...run };
    return seen ?? null;
  }
  // Its last words for the card that opens on its name: the sidebar's, which reads them each time it stops or starts. One at
  // work says more as it goes, so its are read again as the card opens, which `opened` counts.
  said(agent, opened) {
    const { address } = agent;
    if (opened != null && this.cx && this.opened.get(address) !== opened) {
      this.opened.set(address, opened);
      this.tick(this.cx); // Now, so what it has in front of it is there as the card opens.
      if (LIVE.has(agent.state) || !agent.said) this.cx.spawn(() => this.read(agent));
    }
    const it = known.get(address);
    return (it?.wordsAt === stampOf(agent) && it.words) || agent.said || it?.words || "";
  }

  due(agent, now, among) {
    const it = known.get(agent.address),
      stamp = stampOf(agent);
    if (!it?.stamp) return true; // Its card may have opened before it was ever looked at.
    if (it.stamp !== stamp || it.among !== among) return now - it.at >= SOON_MS;
    if (LIVE.has(agent.state) && !it.unseen) return now - it.at >= EVERY_MS;
    if (it.fails) return now - it.at >= Math.min(FAILING_MS, EVERY_MS * 2 ** (it.fails - 1)); // It's owed another.
    return Boolean(agent.run && it.run && !ended(it, agent)) && now - it.at >= EVERY_MS; // Failed, while its other jobs run on.
  }

  tick(cx, now = Date.now()) {
    if (this.busy > now) return;
    const open = this.wanted.filter((agent) => this.live(agent));
    if (!open.length) return;
    const among = amongOf(this.all),
      due = [open, this.wanted]
        .map((some) => some.filter((agent) => this.due(agent, now, among)))
        .find((some) => some.length);
    if (!due) return;
    this.busy = now + LIMIT_MS; // Each page's own, since one closed meanwhile never hears the answer and would hold up the rest.
    cx.spawn(async (cx) => {
      try {
        await this.look(cx, due, now, among);
      } finally {
        this.busy = 0;
      }
      this.tick(cx);
    });
  }

  async look(cx, due, now, among) {
    // The rest are named too, on screen or not, since whose a change is depends on who else is in the checkout.
    const asked = new Set(due.map((agent) => agent.address)),
      runs = new Map();
    // How many turns each has ended, HQ's own agents too. The sidebar's `since` moves when only its state does.
    const turns = new Map(terminals().map((k) => [k.address, k.turn]));
    // When Herdr saw each stop. The sidebar's `since` can be from before Herdr was last closed, or from a later change of state, but
    // it's all there is for one with no pane.
    const stops = new Map(agents().map((a) => [a.address, a.since]));
    const ask = this.all.filter(local).map((agent) => {
      const it = known.get(agent.address),
        stop = stops.get(agent.address) ?? agent.since,
        run =
          asked.has(agent.address) &&
          agent.run &&
          (it?.runOf !== agent.run || (now - it.runAt >= RUN_MS && !ended(it, agent)))
            ? agent.run
            : null;
      if (run) runs.set(agent.address, run);
      return {
        id: agent.address,
        folder: agent.folder,
        docs: foldersOf(agent, home()),
        since: agent.born,
        ...(!LIVE.has(agent.state) && stop && { until: stop + SETTLE_MS }),
        known: it?.seen?.key,
        run,
        skip: !asked.has(agent.address),
      };
    });
    const found = ask.some((one) => !one.skip) ? await this.ask(ask) : {};
    let changed = false;
    for (const agent of due) {
      const { address } = agent,
        was = known.get(address),
        said = found[address],
        asks = runs.has(address);
      // Nothing new at rest is its own work: whoever else was in its checkout made that. So once it was looked at after
      // its last turn, a look can only hide what it had or bring it back, and add a picture in its own folders.
      const live = LIVE.has(agent.state),
        turn = turns.get(address),
        rested = !live && turn != null && was?.settled === turn,
        next = { ...was, at: now, stamp: stampOf(agent), among };
      // With no answer, or a picture that can't be read, like one still being written, what it had stands.
      if (
        said?.seen &&
        rested &&
        !said.seen.same &&
        !foldersOf(agent, home()).some((folder) => slashed(said.seen.key).startsWith(`${folder}/`))
      )
        next.seen = was.own ?? null;
      else if (said?.seen !== undefined && !said.seen?.same)
        next.seen = said.seen?.kind === "image" ? ((await this.picture(said.seen, cx)) ?? was?.seen) : said.seen;
      if (!rested) Object.assign(next, { own: next.seen, settled: live || said?.seen === undefined ? null : turn });
      else if (next.seen?.kind === "image" && next.seen.at > (was.own?.at ?? 0)) next.own = next.seen;
      if (asks)
        Object.assign(next, { runOf: agent.run, runAt: now, runFailed: said?.run === undefined, runStamp: next.stamp });
      if (asks && said?.run !== undefined) next.run = said.run;
      if (next.run?.url !== agent.run) next.run = null;
      if (!agent.run) next.runOf = null; // Should it come back, its jobs are asked for again.
      next.unseen = local(agent) && said?.seen === undefined;
      next.fails =
        next.unseen || (agent.run && next.runFailed) ? (was?.stamp === next.stamp ? (was.fails ?? 0) : 0) + 1 : 0;
      known.set(address, next);
      changed ||=
        JSON.stringify({ ...was, at: 0, stamp: "", among: "" }) !==
        JSON.stringify({ ...known.get(address), at: 0, stamp: "", among: "" });
    }
    if (changed) cx.notify();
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

  // Herdr draws pictures only from its own folder.
  async picture(seen, cx) {
    const copied = (path) => path && copy(path, null, (ms) => cx.sleep(ms)).catch(() => null),
      [it, light] = await Promise.all([copied(seen.path), copied(seen.light)]);
    return it?.path ? { ...seen, image: it.path, light: it.light ?? light?.path, size: it.size ?? null } : null;
  }

  async ask(agents) {
    let why;
    try {
      const { code, stdout, stderr } = await exec(
        "node",
        [`${appHome()}/mods/tc-docs/look.mjs`, JSON.stringify(agents)],
        { timeout: LIMIT_MS },
      );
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
// Every agent here and its folder, since only look.mjs can tell which folders are one checkout.
const amongOf = (all) =>
  all
    .filter(local)
    .map(({ address, folder }) => `${address} ${folder}`)
    .sort()
    .join("\n");
const stampOf = (agent) => [agent.state, agent.since, agent.run, agent.going].join("|");
// A run whose answer is final. A pull request keeps its address when more is pushed, and a run when it's started again, so
// that holds only while the sidebar says nothing new of it.
const ended = (it, agent) => over(it.run, agent.run) && !agent.going && it.runStamp === stampOf(agent);
const over = (run, url) =>
  run?.url === url && run.jobs.length > 0 && run.jobs.every((job) => job.to || job.state === "skipped");
