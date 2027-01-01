import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { host } from "./fake-host.mjs";
import { setup, root, shas, git, put, open, ABOVE, go, pick } from "./focus-view.fixture.mjs";

setup();

// Random runs of all that can move a line or take words away, over a file whose lines nearly all read alike. In it `if (kind === 7) {`
// stands once, so the line after that is always known, in the files and in every commit. One that fails says its seed:
// SEED=7 RUNS=1 node --test focus-walk*.test.mjs
const armsOf = (kinds, top) =>
  `${top}export function go(kind) {\n${kinds.map(({ kind, isShort }) => `  if (kind === ${kind}) {\n${isShort ? "" : "    return null;\n"}  }\n`).join("")}}\n`;
const lineOf = (words, kind) => {
  const lines = words.split("\n"),
    at = lines.indexOf(`  if (kind === ${kind}) {`);
  return at >= 0 && lines[at + 1] === "    return null;" ? at + 2 : null;
};
// The arm line n is in, or NaN for a line that isn't one's own.
const kindAt = (words, n) => Number(/^ {2}if \(kind === (\d+)\)/.exec(words.split("\n")[n - 2])?.[1]);
// The words of the file those lines are known to be counted in.
const TEXTS = Symbol.for("tc-changes.texts"),
  textIn = (on) => globalThis[TEXTS]?.get(on?.textId);
async function walk(seed) {
  const { linesNow } = await import("../mods/tc-changes/line-now.js");
  let turn = seed * 7919 + 1;
  const random = (n) => {
    turn = (Math.imul(turn, 48271) >>> 0) % 2147483647 || 1;
    return turn % n;
  };
  const PATH = "src/arms.ts",
    said = [],
    commits = new Map();
  let next = 100,
    top = "",
    kinds = Array.from({ length: 8 }, (_, kind) => ({ kind, isShort: false }));
  const save = () => put({ [PATH]: armsOf(kinds, top) }),
    words = () => readFileSync(join(root, PATH), "utf8"),
    commit = async () => {
      await git("add", "-A");
      await git("commit", "-q", "--allow-empty", "-m", "more");
      commits.set(await git("rev-parse", "HEAD"), words());
    };
  await git("switch", "-q", "-C", "walk", shas.base);
  put({ "a.txt": "hello\n" });
  await git("add", "-A");
  if (random(2)) await git("update-ref", "refs/remotes/origin/walk", "HEAD");
  save();
  await commit();
  if (!random(3)) await git("update-ref", "refs/remotes/origin/walk", "HEAD");
  await git("config", "branch.walk.remote", "origin");
  await git("config", "branch.walk.merge", "refs/heads/walk");
  let it = await open({ isUp: false }),
    typing = null, // The kind whose line the words are about.
    isAway = false;
  const seen = new Map(), // The files each comment, and the words half typed, were last counted in, as only a look at them says.
    unsure = new Set(); // Those whose file changed while the panel was gone, which are found by their words alone.
  const refresh = async () => {
    it.panel.refresh(it.cx, true);
    await it.settle();
    it.draw();
  };
  let other = null; // Another copy of the panel, on a comparison of its own.
  // The line each card is under, by its comment, and the box's.
  const placesIn = ({ panel }) =>
    [...panel.layoutInline().cards].flatMap(([i, cards]) =>
      cards.map(({ c }) => `${c?.id ?? "box"} ${panel.rows[i].kind}${panel.rows[i].number}`),
    );
  const about = ({ text }) => Number(/\d+/.exec(text)[0]),
    // An arm taken out where another got its line reads as that other one renamed, so its line is that one's from there on.
    later = new Map(),
    from = new Map(), // The file each was last seen on its line in.
    isOn = (text, n, id, kind) => {
      const its = [kind, ...(later.get(id) ?? [])],
        there = its.map((one) => lineOf(text, one)).filter(Boolean);
      if (there.length) return from.set(id, text) && there.includes(n);
      const now = kindAt(text, n);
      if (!now || (lineOf(from.get(id) ?? "", now) && lineOf(words(), now))) return false;
      from.set(id, text);
      later.set(id, [...its.slice(1), now]);
      return true;
    },
    shown = () => (it.panel.viewedTo ? commits.get(it.panel.viewedTo) : (it.panel.viewedText ?? null)),
    isListed = () => it.panel.open === PATH && it.panel.view() === "list";
  const edit = () => {
    const at = random(kinds.length),
      how = random(4);
    if (how === 0) {
      kinds = kinds.toSpliced(at, 0, { kind: next++, isShort: false });
    } else if (how === 1 && kinds.length > 4) kinds = kinds.toSpliced(at, 1);
    else if (how === 2) {
      kinds = kinds.with(at, { ...kinds[at], isShort: !kinds[at].isShort });
    } else top = random(2) ? `${top}// Line ${next++}.\n` : "";
    save();
  };
  const choose = (isOld = false) => {
    const { panel } = it,
      rows = [...panel.rows.keys()].filter(
        (i) =>
          (isOld ? "-" : "+ ").includes(panel.rows[i].kind) &&
          /return null/.test(panel.rows[i].text) &&
          (!isOld || /[- ]/.test(panel.rows[i - 1]?.kind)) &&
          /kind === \d/.test(panel.rows[i - 1]?.text ?? ""),
      );
    if (typing !== null || panel.draft || !isListed() || !rows.length) return null;
    const row = rows[random(rows.length)];
    panel.sel = { path: PATH, a: row, b: row };
    return Number(/kind === (\d+)/.exec(panel.rows[row - 1].text)[1]);
  };
  const say = (text) => {
    it.panel.comment.listeners.focus?.({}, it.cx);
    it.panel.comment.set_value(text);
    it.panel.comment.listeners.change({}, it.cx);
  };
  // What can happen, each with how often. One that can't just now says false.
  const OPS = {
    edit: [4, async () => (edit(), refresh())],
    unseen: [1, async () => edit()], // Saved, and the panel hasn't looked yet.
    commit: [2, async () => (await commit(), refresh())],
    push: [1, async () => (await git("update-ref", "refs/remotes/origin/walk", "HEAD"), refresh())],
    compare: [
      4,
      async () => {
        const others = ["branch", "unpushed", "uncommitted"].filter((name) => name !== it.panel.options.compare);
        it.panel.setOption("compare", others[random(2)], it.cx);
        await it.settle();
        if (random(4) && it.panel.files.some(({ path }) => path === PATH)) await pick(it, PATH);
      },
    ],
    beside: [
      1,
      async () => it.panel.open !== "a.txt" && it.panel.files.some(({ path }) => path === "a.txt") && pick(it, "a.txt"),
    ],
    file: [3, async () => !isListed() && it.panel.files.some(({ path }) => path === PATH) && pick(it, PATH)],
    comment: [
      3,
      async () => {
        const kind = choose();
        if (kind === null) return false;
        say(`done ${kind}.`);
        it.panel.addComment(it.cx);
      },
    ],
    type: [
      3,
      async () => {
        const kind = choose();
        if (kind === null) return false;
        say(`half ${kind}.`);
        typing = kind;
        from.set("draft", shown());
        if (random(2)) it.panel.keepDraft();
      },
    ],
    more: [1, async () => typing !== null && it.panel.sel && it.panel.draft && say(`half ${typing}. and more`)],
    gone: [
      2,
      async () => {
        const kind = choose(true);
        if (kind === null) return false;
        say(`gone ${kind}.`);
        it.panel.addComment(it.cx);
      },
    ],
    other: [
      3,
      async () => {
        const isOpen = isListed() && !isAway,
          compare = ["branch", "unpushed", "uncommitted"][random(3)];
        it.panel.keepDraft();
        it.panel.followDraft();
        it.draw(); // It may still be looking for a line itself.
        while (it.panel.isSeeking) await new Promise((done) => setTimeout(done, 2));
        const were = isOpen && placesIn(it);
        if (!other) {
          const panel = await it.second({ ...it.panel.options, compare });
          other = { ...it, panel, draw: () => panel.render(it.cx) };
        } else other.panel.setOption("compare", compare, it.cx);
        const still = async () => {
          for (let i = 0; i < 3; i++) {
            while (other.panel.loading || other.panel.isSeeking) await new Promise((done) => setTimeout(done, 2));
            await it.settle();
            for (const { panel, draw } of [other, it]) {
              panel.followDraft();
              draw();
            }
          }
        };
        await still();
        if (!other.panel.files.some(({ path }) => path === PATH)) return;
        await pick(other, PATH);
        await still();
        if (typing !== null && !isAway && other.panel.draft && random(2)) {
          other.panel.comment.listeners.focus?.({}, it.cx);
          other.panel.comment.set_value(`${other.panel.draft} on`);
          other.panel.comment.listeners.change({}, it.cx);
          other.panel.typedAt = 1;
          other.panel.followDraft();
          await still();
        }
        if (!isOpen) return;
        // Words that waited for their line can find it through the other copy.
        const now = placesIn(it).filter((at) => !at.startsWith("box") || were.some((was) => was.startsWith("box")));
        assert.deepEqual(now, were, `another copy moved something, seed ${seed}: ${said.join(" ")}`);
      },
    ],
    // The other copy draws, still showing the file from before the last saves, and may look again after that.
    late: [
      3,
      async () => {
        if (!other || other.panel.open !== PATH || isAway) return false;
        const were = isListed() && placesIn(it);
        for (let i = 0; i < 3; i++) {
          if (i === 1 && random(2)) other.panel.refresh(it.cx, true);
          for (const { panel, draw } of [other, it]) {
            panel.followDraft();
            draw();
            while (panel.loading || panel.isSeeking) await new Promise((done) => setTimeout(done, 2));
          }
          await it.settle();
        }
        const text = other.panel.viewedTo ? commits.get(other.panel.viewedTo) : other.panel.viewedText;
        for (const [index, cards] of other.panel.layoutInline().cards)
          for (const { c } of cards) {
            if (!c || c.from !== undefined || unsure.has(c.id) || later.get(c.id)?.length) continue;
            const line = lineOf(text ?? "", about(c));
            if (line !== null)
              assert.equal(
                other.panel.rows[index].number,
                line,
                `${c.text} is under another line in a copy that's behind, seed ${seed}: ${said.join(" ")}`,
              );
          }
        if (!were) return;
        const now = placesIn(it).filter((at) => !at.startsWith("box") || were.some((was) => was.startsWith("box")));
        assert.deepEqual(now, were, `a copy that's behind moved something, seed ${seed}: ${said.join(" ")}`);
      },
    ],
    finish: [
      1,
      async () => {
        const { panel } = it;
        if (typing === null || !panel.sel || !panel.draft) return false;
        // Rewritten in the files, its box keeps its place, and it's about what stands there now.
        if (!panel.sel.whole?.on && lineOf(shown() ?? "", typing) === null) return false;
        panel.addComment(it.cx);
        const { id } = panel.pending().at(-1);
        if (unsure.has("draft")) unsure.add(id);
        later.set(id, later.get("draft") ?? []);
        from.set(id, from.get("draft"));
        later.delete("draft");
        typing = null;
        unsure.delete("draft");
        seen.delete("draft");
      },
    ],
    tick: [1, async () => it.panel.followDraft()],
    away: [
      1,
      async () => {
        await go(it, isAway ? null : { compare: "pull", pull: ABOVE });
        isAway = !isAway;
      },
    ],
    reload: [
      1,
      async () => {
        globalThis[TEXTS]?.clear(); // As when Herdr was closed.
        if (it.panel.typedAt) it.panel.typedAt = 1; // Half a second went by.
        it.panel.followDraft();
        other = null;
        it = await open({ isUp: false, keep: true });
        for (let i = 0; i < 4; i++) {
          it.draw();
          it.over();
          await it.settle();
        }
        if (it.panel.draft) it.panel.comment.listeners.focus({}, it.cx); // As its box says once it has the keyboard again.
      },
    ],
  };
  const names = Object.entries(OPS).flatMap(([name, [often]]) => Array(often).fill(name));
  try {
    for (let step = 0; step < 30; step++) {
      const op = step < 2 ? ["compare", "file"][step] : names[random(names.length)],
        known = new Map(it.panel.pending().map((c) => [c.id, textIn(c)])),
        hadBox = Boolean(it.panel.sel);
      if ((await OPS[op][1]()) === false) continue;
      said.push(op);
      if (op === "reload") known.clear();
      it.draw();
      const { panel } = it,
        where = `seed ${seed}: ${said.join(" ")}`,
        now = shown();
      if (typing !== null)
        assert.ok(
          (panel.draft + JSON.stringify(host.state.shared)).includes(`half ${typing}.`),
          `the words are gone, ${where}`,
        );
      if (isAway) continue;
      const sent = await linesNow(panel.pending(), panel.gitIn());
      for (const [i, c] of panel.pending().entries()) {
        const text = textIn(c);
        if (c.from !== undefined) {
          const old = commits.get(c.from.split(":")[0]);
          assert.equal(Number.parseInt(c.lines), lineOf(old, about(c)), `${c.text} names another old line, ${where}`);
          continue;
        }
        if (c.at) seen.delete(c.id);
        else if (text) {
          if (!known.get(c.id) && seen.has(c.id) && seen.get(c.id) !== text) unsure.add(c.id);
          seen.set(c.id, text);
          // With its own line rewritten it's on the nearest one that reads the same, or on none.
        } else if (!seen.has(c.id) || lineOf(words(), about(c)) === null) unsure.add(c.id);
        if (unsure.has(c.id)) continue;
        const counted = c.at ? commits.get(c.at) : text;
        if (counted && !isOn(counted, Number(c.lines), c.id, about(c))) {
          const isGone = [about(c), ...(later.get(c.id) ?? [])].every((one) => lineOf(counted, one) === null);
          assert.ok(isGone && !c.at, `${c.text} names another line, ${where}`);
          unsure.add(c.id); // Its own line isn't in the file any more, so it's on the nearest one that reads the same.
          continue;
        }
        if (c.at && /^\d+$/.test(sent[i].lines)) {
          const its = `${c.id} sent`;
          from.set(its, counted);
          later.set(its, later.get(c.id) ?? []);
          assert.ok(
            isOn(words(), Number(sent[i].lines), its, about(c)),
            `${c.text} is sent with another line, ${where}`,
          );
        }
      }
      if (!isListed() || !now || op === "unseen") continue;
      if (panel.sel && typing !== null) {
        const on = panel.wordsOn,
          text = on && !on.at ? textIn(on) : null;
        if (op === "reload" && on && !on.at && seen.get("draft") !== now) unsure.add("draft");
        if (text) seen.set("draft", text);
        else if (on && !on.at && (!hadBox || op === "reload") && seen.get("draft") !== now) unsure.add("draft");
      }
      for (const [index, cards] of panel.layoutInline().cards)
        for (const { c, box } of cards) {
          const kind = c ? about(c) : typing;
          if (kind === null || unsure.has(c?.id ?? "draft")) continue;
          if (box && panel.sel?.whole?.isNear) continue; // Its words name the commit that line is in.
          if (c?.from !== undefined) {
            const old = commits.get(panel.diffBase.split(":")[0]);
            assert.equal(panel.rows[index].number, lineOf(old, kind), `gone ${kind} is under another line, ${where}`);
            continue;
          }
          if (lineOf(now, kind) === null && !panel.viewedTo) {
            // Rewritten in the files, where it keeps its place. Words half typed are about what stands there from then on.
            const there = box && kindAt(now, panel.rows[index].number);
            if (there) {
              if (lineOf(now, there) === null) unsure.add("draft"); // On what's left of its own, which this has no name for.
              later.set("draft", [there]);
              from.set("draft", now);
            } else if (box) unsure.add("draft"); // On a line of no arm, like the last "}".
            continue;
          }
          assert.ok(
            isOn(now, panel.rows[index].number, c?.id ?? "draft", kind),
            `${kind} is shown under another line, ${where}`,
          );
        }
    }
  } finally {
    delete globalThis[Symbol.for("tc.typing")]?.["tc-changes"];
    await git("update-ref", "-d", "refs/remotes/origin/walk");
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
}

export function walks(part) {
  const first = Number(process.env.SEED ?? 1),
    runs = Number(process.env.RUNS ?? 12);
  // Each file gets its own checkout. Together they cover the same seeds, including a custom range.
  if (part >= runs) return;
  test(`random saves, commits, comparisons and reloads lose no words, and no comment names a line it isn't about (part ${part + 1})`, async () => {
    for (let seed = first + part; seed < first + runs; seed += 3) await walk(seed);
  });
}
