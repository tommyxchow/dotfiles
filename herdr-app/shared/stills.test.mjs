import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import * as helper from "../mods/tc-tabs/still.mjs";
import { host, loadMod } from "../test/fake-host.mjs";
import { pngOf } from "../test/png-of.mjs";
import { tempFolder } from "../test/temp-folder.mjs";
const { ANSWERS } = await loadMod("../shared/doc-answers.js");
const { bigPicture, showPicture, shutPicture } = await loadMod("../shared/ask-picture.js");
const { anchorOf } = await loadMod("tc-docs/comment-store.js");
const { parseDoc } = await loadMod("tc-docs/docs.js");
const { COMMENTS, wayOf } = await loadMod("../shared/doc-comments.js");
const { THREADS } = await loadMod("../shared/doc-threads.js");
const { STILLS } = await loadMod("../shared/docs-page.js");
const { KEPT_MS, forgetStills, hasStills, sendStillsTo, saidOnStills, stillsGoTo, takeStill, unsentStills } =
  await loadMod("../shared/stills.js");

const src = (n) => `still-20261231-14410${n}.png`;
const on = (n, spot = false) => ({
  kind: "image",
  key: `image${n}`,
  index: n,
  text: `![Taken then](${src(n)})`,
  ...(spot && { spot: { x: 1, y: 1, of: [9, 9], src: src(n) } }),
});
const SENT = { sent: Date.now() - 5000 };
const holds = ({ list = [], drafts = [], gone = [] }, threads = {}) =>
  host.reset({ shared: { [COMMENTS]: { [STILLS]: { list, drafts, gone } }, [THREADS]: threads } });
const left = () => (host.state.shared[COMMENTS]?.[STILLS]?.list ?? []).map(({ id }) => id);

const reply = { at: Date.now() - 1000, by: { address: "a", name: "HQ", app: null }, text: "Fixed." };

test("what's said of a still tells whether a comment there still needs it, and whether one went lately", () => {
  const whole = { kind: "doc", key: "doc", index: -1, text: "" },
    long = { sent: Date.now() - KEPT_MS };
  holds(
    {
      list: [
        { id: "waits", on: on(1), text: "waits" },
        { id: "went", on: on(2, true), text: "went", ...SENT },
        { id: "news", on: on(3), text: "answered", ...long },
        { id: "seen", on: on(4), text: "seen", ...SENT },
        { id: "late", on: on(4, true), text: "nobody answered", ...long },
        { id: "again", on: on(6), text: "sent again since its answer", sent: Date.now() },
        { id: "old", on: on(7), text: "over", ...long },
        { id: "all", on: whole, text: "all", ...SENT },
      ],
      drafts: [{ id: "half", on: on(5, true), text: "half a sen" }],
      gone: [{ id: "removed", text: "removed on its way", sent: 5, to: "t1" }],
    },
    {
      news: { replies: [reply], seen: 0 },
      seen: { replies: [reply], seen: 1 },
      again: { replies: [reply], seen: 1 },
      old: { replies: [reply], seen: 1 },
    },
  );
  assert.deepEqual(saidOnStills(), [
    [src(1), true, false],
    [src(2), true, true],
    [src(3), true, false],
    [src(4), false, true],
    [src(6), true, true],
    [src(7), false, false],
    [null, true, true],
    [src(5), true, false],
  ]);
  assert.equal(unsentStills(), 2);
});

test("one on its way no longer waits for you, and keeps its still until it has gone", () => {
  const going = { id: "a", on: on(1, true), text: "on its way" };
  holds({ list: [going] });
  host.state.shared[ANSWERS] = { [STILLS]: { sending: Date.now(), sendId: "s", goes: { [wayOf(going)]: Date.now() } } };
  assert.equal(unsentStills(), 0);
  assert.ok(hasStills(), "one that went is still there to go back to, before the list of docs has heard");
  assert.deepEqual(saidOnStills(), [[src(1), true, false]]);
});

test("only what's over goes with its still, and what names none always stays", () => {
  const under = { kind: "text", text: "x", top: "Dec 31 at 2:41pm, Home" },
    long = { sent: Date.now() - 9 * KEPT_MS };
  holds(
    {
      list: [
        { id: "over", on: on(1), text: "went", ...SENT },
        { id: "waits", on: on(1), text: "waits" },
        { id: "asks", on: on(1), text: "went, with no answer yet", ...SENT },
        { id: "here", on: on(2, true), text: "went", ...long },
        { id: "news", on: on(1), text: "answered", ...SENT },
        { id: "again", on: on(1), text: "went", ...SENT },
        { id: "old", on: under, text: "went", ...long },
        { id: "thread", on: { ...under, re: "old" }, text: "and one more thing" },
      ],
      drafts: [{ id: "again", on: on(1), text: "went, and more" }],
    },
    {
      news: { replies: [reply], seen: 0 },
      ...Object.fromEntries(["over", "again"].map((id) => [id, { replies: [reply], seen: 1 }])),
    },
  );
  forgetStills([]);
  assert.equal(left().length, 8);
  forgetStills([src(1), under.top]);
  assert.deepEqual(left(), ["waits", "asks", "here", "news", "again", "old", "thread"]);
});

test("what's over and names no still isn't told, so the command never grows with what you once said", () => {
  const list = Array.from({ length: 2000 }, (_, i) => ({
    id: `a${i}`,
    on: { kind: "text", text: "x", top: `Dec ${i}, Home` },
    text: "went",
    sent: 5,
  }));
  holds({ list });
  assert.deepEqual(saidOnStills(), []);
});

test("comments go to HQ until you pick a session, and back to HQ once that has closed", () => {
  const agent = (address, more = {}) => ({
      address,
      state: "live",
      program: { name: "Claude Code", agent: true },
      cwd: "/x",
      ...more,
    }),
    hq = agent("t1", { labels: { "tc.agent": "hq" } }),
    other = agent("t2");
  host.reset({ terminals: [hq, other] });
  assert.equal(stillsGoTo()?.address, "t1");
  sendStillsTo(other);
  assert.equal(stillsGoTo()?.address, "t2");
  host.state.terminals = [hq];
  assert.equal(stillsGoTo()?.address, "t1");
  host.state.terminals = [hq, other];
  sendStillsTo(hq);
  assert.equal(stillsGoTo()?.address, "t1");
});

// The window's own side with the helper it runs, in a folder of the test's own. `during` happens while Herdr's picture is being made, and `clock`
// is what time the helper has, or else each take is as much later as it says.
async function taking({ during, clock } = {}) {
  const home = tempFolder("stills-"),
    folder = `${home}/.local/state/herdr-stills`,
    said = [];
  let now = new Date(2026, 11, 31, 14, 41, 5).getTime();
  Object.assign(host.state, {
    home,
    appHome: `${home}/.config/herdr-app`,
    notify: (note) => said.push(note),
    exec: async (_node, [, words]) => {
      const ask = JSON.parse(words);
      const out = await (ask.free
        ? helper.drop(ask, { now: clock?.() ?? now })
        : helper.take(ask, {
            now: clock?.() ?? now,
            shoot: async (file) => {
              await during?.();
              writeFileSync(file, pngOf(40, 20));
            },
          }));
      return { code: 0, stdout: JSON.stringify(out), stderr: "" };
    },
  });
  host.ran.length = 0;
  const take = async (later = 0) => {
    now += later;
    await takeStill();
    const [, spec] = host.ran.findLast(([name]) => name === "openOverlay") ?? [];
    return spec?.props.still?.src;
  };
  return { folder, said, take, takeAt: () => takeStill(), has: (src) => existsSync(`${folder}/${src}`) };
}
const HOUR = 3_600_000;
const comments = (state) => {
  host.state.shared[COMMENTS] = { [STILLS]: { list: [], drafts: [], gone: [], ...state } };
};
const onStill = (src) => ({ kind: "image", key: src, index: 1, text: `![Taken then](${src})` });

test("five quick presses keep all five pictures but add only commented stops", async () => {
  host.reset({});
  const at = await taking(),
    first = await at.take();
  comments({ list: [{ id: "a", on: onStill(first), text: "First", ...SENT }] });
  const second = await at.take(5000),
    third = await at.take(5000);
  comments({
    list: [{ id: "a", on: onStill(first), text: "First", ...SENT }],
    drafts: [{ id: "b", on: onStill(third), text: "Still typing" }],
  });
  const fourth = await at.take(5000),
    last = await at.take(10000);
  assert.ok([first, second, third, fourth, last].every(at.has));
  assert.deepEqual(host.ran.findLast(([name]) => name === "openOverlay")[1].props.still.history, [first, third]);
  assert.deepEqual(at.said, []);
  shutPicture(false);
});

test("a still you comment on while another is being taken stays, and others go", async () => {
  host.reset({});
  let old = null;
  const at = await taking({
      during: () => old && comments({ drafts: [{ id: "a", on: onStill(old), text: "half a sen" }] }),
    }),
    other = await at.take(),
    first = await at.take(1000);
  old = first;
  const fresh = await at.take(2 * HOUR);
  assert.deepEqual([other, first, fresh].map(at.has), [false, true, true]);
  assert.deepEqual(at.said, []);
  shutPicture(false);
});

const DAY = 24 * HOUR;
// What may never happen, whatever you do and in whatever order: a still or a comment goes while that comment waits, is being written, was sent
// and has no answer yet, or has one you haven't seen. The model below knows which still each comment is really on. What's over goes in the end.
test("at random, no still goes that a comment needs, nor the comment, and what's over goes in the end", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  for (let seed = 1; seed <= 8; seed++) {
    host.reset({});
    let state = seed * 7919,
      over = false,
      next = 0;
    const random = (n) => (state = (state * 48271) % 2147483647) % n,
      pick = (some) => some[random(some.length)],
      mine = [], // Each comment: { id, src, sent, answered, seen, isPast }.
      did = [];
    const at = await taking({
        during: () => over || random(3) || !existsSync(`${at.folder}/stills.md`) || says(),
        clock: () => now,
      }),
      file = () => `${at.folder}/stills.md`,
      doc = () => ({ ...parseDoc("x.md", readFileSync(file(), "utf8"), 2026), key: STILLS, path: "C:/x.md" }),
      kept = () => ({ list: [], drafts: [], gone: [], ...host.state.shared[COMMENTS]?.[STILLS] }),
      threads = () => host.state.shared[THREADS] ?? {};
    function says() {
      const now = doc(),
        pictures = now.blocks.flatMap(({ src }, i) => (src ? [i] : []));
      if (!pictures.length) return;
      const index = pick(pictures),
        { src } = now.blocks[index],
        under = [undefined, "h2"].includes(now.blocks[index + 1]?.kind) ? index : index + 1, // The words under it, where it has some.
        place = random(8) ? pick([index, index, index - 1, under]) : null,
        on = place === null ? { kind: "doc", key: "doc", index: -2, text: "" } : anchorOf(now, place),
        one = { id: `c${next++}`, on, text: "words" },
        { list, drafts } = kept();
      if (random(2)) comments({ ...kept(), list: [...list, one] });
      else comments({ ...kept(), drafts: [...drafts, one] });
      mine.push({ id: one.id, src, sent: 0, answered: false, seen: false });
      did.push(`${one.id} on ${src} at ${place === null ? "all" : place - index}`);
    }
    // One more in the thread of one that went. The first is needed as long as that is.
    const replies = () => {
      const { list } = kept(),
        first = pick(list.filter((c) => c.sent && !c.on.re));
      if (!first) return;
      const { spot: _spot, ...on } = first.on,
        one = { id: `c${next++}`, on: { ...on, re: first.id }, text: "and" },
        { src, isPast } = mine.find(({ id }) => id === first.id);
      comments({ ...kept(), list: [...list, one] });
      mine.push({ id: one.id, src, sent: 0, answered: false, seen: false, isPast, re: first.id });
      did.push(`${one.id} on ${first.id}`);
    };
    // One that went can be written on again, and is then sent anew.
    const again = () => {
      const { list, drafts } = kept(),
        old = pick(list.filter((c) => c.sent && !drafts.some((d) => d.id === c.id)));
      if (!old) return;
      const { sent: _sent, to: _to, ...words } = old;
      comments({ ...kept(), drafts: [...drafts, { ...words, text: `${old.text} more` }] });
      Object.assign(
        mine.find((one) => one.id === old.id),
        { sent: 0, answered: false, seen: false },
      );
      did.push(`${old.id} again`);
    };
    const sends = () => {
      const { list, drafts, gone } = kept(),
        all = [...list.filter((c) => !drafts.some((d) => d.id === c.id)), ...drafts];
      comments({ list: all.map((c) => (c.sent ? c : { ...c, sent: now })), drafts: [], gone });
      for (const one of mine) one.sent ||= now;
      did.push("send");
    };
    const answers = (some) => {
      now += 1000;
      // One that comes after its time has nowhere to show, as its still may have gone.
      for (const one of some.filter((one) => one.sent && (one.answered || now - one.sent < KEPT_MS))) {
        one.answered = true;
        one.seen = false;
        did.push(`${one.id} answered`);
        const { replies, seen } = threads()[one.id] ?? { replies: [], seen: 0 };
        host.state.shared[THREADS] = { ...threads(), [one.id]: { replies: [...replies, { ...reply, at: now }], seen } };
      }
    };
    const sees = () => {
      for (const one of mine) one.seen ||= one.answered;
      host.state.shared[THREADS] = Object.fromEntries(
        Object.entries(threads()).map(([id, { replies }]) => [id, { replies, seen: replies.length }]),
      );
      did.push("see");
    };
    const needs = (one) => !one.sent || (one.answered ? !one.seen : now - one.sent < KEPT_MS);
    const step = {
      says,
      replies,
      again,
      sends,
      sees,
      answers: () => answers(mine.filter(() => random(2))),
      waits: () => {
        const ms = pick([HOUR / 2, 2 * HOUR, DAY, 9 * DAY]);
        now += ms;
        did.push(`${ms / HOUR}h`);
      },
      // A session that was asked to fix something can write so in the doc.
      rewords: () => {
        const old = pick(helper.stillsIn(readFileSync(file(), "utf8")));
        if (!old) return;
        writeFileSync(file(), readFileSync(file(), "utf8").replace(`## ${old.title}`, `## ${old.title} (fixed)`));
        did.push(`${old.src} reworded`);
      },
      // As many more as there's room for, taken since.
      many: () => {
        const more = Array.from({ length: helper.MOST }, (_, i) => {
          const at = now + (helper.MOST - i) * 1000;
          return { src: helper.nameAt(at), at, title: "Home", facts: [] };
        });
        now += (helper.MOST + 1) * 1000;
        const [head, ...rest] = readFileSync(file(), "utf8").split(/^(?=## )/m);
        writeFileSync(file(), [head, ...more.map(helper.sectionOf), ...rest].join("\n"));
        for (const { src } of more) writeFileSync(`${at.folder}/${src}`, "");
        did.push("many");
      },
      loose: () => {
        writeFileSync(`${at.folder}/${helper.nameAt(now - 9 * KEPT_MS)}`, "");
        did.push("loose");
      },
    };
    const holdsUp = async () => {
      now += 1000 * (1 + random(90));
      await at.takeAt();
      did.push("take");
      const { list, drafts } = kept(),
        there = new Set([...list, ...drafts].map(({ id }) => id));
      for (const one of [...mine]) {
        const why = `${one.id} on ${one.src}, seed ${seed}, after ${did.join(", ")}`,
          isHere = at.has(one.src);
        if (needs(one)) assert.ok(isHere || one.isPast, `the still went of ${why}`);
        // One that's over can go as there are too many, and what's said of it later has no still.
        one.isPast ||= !isHere;
        if (needs(one) || (isHere && now - one.sent < KEPT_MS)) {
          assert.ok(there.has(one.id), `the comment went: ${why}`);
          assert.ok(!one.re || there.has(one.re), `the first of its thread went: ${why}`);
        } else if (!there.has(one.id)) mine.splice(mine.indexOf(one), 1);
      }
      assert.deepEqual(at.said, []);
    };
    await holdsUp();
    for (let i = 0; i < 25; i++) {
      await pick(Object.values(step))();
      if (random(2)) await holdsUp();
    }
    // All of it answered and seen, and long ago.
    sends();
    answers(mine);
    sees();
    now += 2 * KEPT_MS;
    over = true;
    await at.takeAt();
    const { length } = readdirSync(at.folder).filter((name) => name.endsWith(".png"));
    assert.equal(length, 1, `seed ${seed}: only the new one is left after ${did}`);
    // Those on words around a still stay, as in any doc.
    assert.ok(!kept().list.some(({ on }) => JSON.stringify(on).includes("](still-")), `seed ${seed} after ${did}`);
    shutPicture(false);
  }
});

test("a comment on a picture holds that still, and one on the words around it holds them all", () => {
  const taken = [0, 65_000, 130_000].map((ago) => {
    const at = new Date(2026, 11, 31, 14, 41, 5).getTime() - ago;
    return { src: helper.nameAt(at), at, title: "a & b, `c`", facts: ["y".repeat(400)] };
  });
  const text = `# T\n\nVerdict: good, nothing for you\n\n${taken.map(helper.sectionOf).join("\n")}`,
    doc = { ...parseDoc("x.md", text, 2026), key: STILLS, path: "C:/x.md" },
    middle = doc.blocks.findIndex(({ src }) => src === taken[1].src);
  for (const index of [middle - 1, middle, middle + 1]) {
    holds({ list: [{ id: "a", on: anchorOf(doc, index), text: "waits" }] });
    const free = helper.freeOf(helper.stillsIn(text), saidOnStills(), Date.now() + 99 * DAY);
    assert.deepEqual(
      free.map((one) => one.src),
      index === middle ? [taken[0].src, taken[2].src] : [],
      `on block ${index}, ${doc.blocks[index].kind}`,
    );
  }
});

test("a still never closes a picture whose Send is still going out, and says so", async () => {
  for (const when of ["before the press", "while it's taken"]) {
    host.reset({ focused: { tab: "t1", pane: "p1" } });
    let isPressed = false;
    const sends = () => {
      if (isPressed) return;
      isPressed = true;
      host.state.shared[ANSWERS] = { "~/docs/x/plan.md": { sending: Date.now(), sendId: "page-1-0.5@" } };
    };
    const at = await taking({ during: when === "before the press" ? null : sends });
    showPicture("hq 7", { left: 392 }, { doc: { key: "~/docs/x/plan.md" }, index: 1 });
    if (when === "before the press") sends();
    assert.equal(await at.take(), undefined, when);
    assert.equal(bigPicture(), "hq 7");
    assert.equal(at.said.length, 1);
    host.state.shared[ANSWERS] = {};
    assert.ok(at.has(await at.take(1000)), "and once it has gone, it does");
    shutPicture(false);
  }
});
