// What you type in the Inbox, a doc's notes and comments and a code comment goes through real reloads of its panel while Herdr's memory runs out at any
// step: in a key, a press, a draw, a timer, a save, and the reload itself. You type at the end or in the middle, take words out, go to another box and back,
// one Backspace at a time too, and press Send, Add and Cancel. In some rounds a second window has the same page open and you go from one to the other. Every
// letter that could be read from a box is there once in the end, what you took out or sent isn't twice, and nobody hears that something is kept before it is.
// The short ones at the end (`STOPPED`) are what reviews found, each with its steps stopped at every call to Herdr instead of at a few.
//
//   node --test test/typed-reloads.test.mjs           RUNS and SEED as in typed-words.test.mjs
//   ALL=1                                             stops the short ones at every call, and not at one in thirteen, which takes two minutes
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { random } from "../random.mjs";
import { host, loadMod } from "./fake-host.mjs";
import { InputState } from "./fake-modules/gpui-base.mjs";
import { asksForTimer, runsOut as stops, stuck } from "./runs-out.mjs";

const get = (path) => import(new URL(path, new URL("../mods/", import.meta.url)).href);
const { Answering } = await get("tc-side/answering.js"),
  { OwnWords, keeps: sideKeeps } = await get("tc-side/own-words.js"),
  { Answers } = await get("tc-docs/answers.js"),
  { Comments } = await get("tc-docs/comments.js"),
  { keeps: docKeeps } = await get("tc-docs/keeps.js"),
  { stillDown } = await get("../shared/written-down.js"),
  { isIn = () => false } = await get("../shared/word-net.js").catch(() => ({})),
  { parseDoc } = await get("tc-docs/docs.js"),
  { questionsIn } = await get("tc-docs/questions.js"),
  { answersTo } = await get("../shared/doc-answers.js"),
  { commentsOn, saveComments } = await get("../shared/doc-comments.js"),
  { closeBoxes, keepBoxes, nameOfAsked, namesOfAsked, own = new Set() } = await get("../shared/one-box.js"),
  { keepAnswers } = await get("../shared/doc-answers.js"),
  { default: Changes, keeps: codeKeeps } = await loadMod("tc-changes/main.js");

const SEEDS = process.env.SEED
  ? process.env.SEED.split(",").map(Number)
  : Array.from({ length: Number(process.env.RUNS ?? 200) }, (_, i) => i + 1);
const ask = (key) => ({ key, boardKey: key, title: `Which ${key}?`, board: [], options: [] }),
  LINES = [ask("q1"), ask("q2")],
  // The same two questions, as HQ words the choices of one another way each time.
  docOf = (times) => ({
    ...parseDoc(
      "t.md",
      `# Picks\n\nVerdict: needs you: pick.\n\n## 20. Which?\n\n- **a. Yes.**\n- **b. No${", as now".repeat(times)}.**\n\n## 21. When?\n\n- **a. Now.**\n- **b. Later.**\n`,
      2026,
    ),
    path: "/fake/home/t.md",
    key: "~/t.md",
    hash: `t${times}`,
  }),
  PAGE = {
    ...parseDoc("p.md", "# Page\n\nWords.\n\nMore.\n\nLast.\n"),
    key: "~/p.md",
    path: "/fake/home/p.md",
    hash: "p",
  };

const DOCS = [];
let worded = 0;

// Each box with the page that has it: `starts` is a new build of that, `opens` a press on one of its two boxes, and `kept` where their words outlive the
// engine. `sends` takes what one has along and gives that, `adds` keeps it where it's for, and `cancels` drops what's in the box that's open. `elsewhere` is
// more of the same answer from another place. While `isSlow` what the box is for isn't there yet after a reload, and `arrives` is when it is.
const PAGES = {
  "the Inbox": () => {
    const groups = [{ id: "hq", asks: LINES }];
    let answering,
      own,
      at = 0;
    return {
      mod: "tc-side",
      keeps: sideKeeps,
      back: null,
      starts() {
        answering = new Answering(() => groups);
        own = new OwnWords(answering, { groups: () => groups, where: () => ({}), send() {}, left() {} });
        this.back = sideKeeps.back();
        if (!this.back) answering.opened = `hq|${LINES[at].key}`; // As the Inbox itself remembers it.
      },
      opens(which) {
        if (stillDown().some(({ box }) => box !== answering.box)) this.tick(); // You see it as it's kept, which is a moment away.
        at = which;
        answering.opened = `hq|${LINES[at].key}`;
        own.follow(groups);
        own.input.focus();
      },
      tick() {
        if (this.back && sideKeeps.isElsewhere(this.back) && this.back.left.isOver) this.back = null; // As `write` in inbox.js.
        const { back } = this;
        if (back && !back.to && !this.isSlow && !sideKeeps.isElsewhere(back)) {
          own.resumes = answering.opened = back.was.id ?? `hq|${LINES[at].key}`;
          own.follow(groups);
          own.comeBack(back);
        }
        sideKeeps.keepsLast?.();
        sideKeeps.looks?.();
        // `fromHome` in inbox.js.
        for (const one of stillDown())
          if (one.box !== answering.box && !sideKeeps.waitsWith(one.box))
            answering.takeDown(LINES.find((line) => one.id === nameOfAsked(line)) ?? one.ask, one);
        own.rest(groups);
      },
      shows() {
        return [own.input, this.back?.left.input];
      },
      elsewhere(which, word) {
        const other = new Answering(() => groups),
          { note } = other.kept(LINES[which]);
        other.note(LINES[which], [note, word].filter(Boolean).join("\n"), note ?? "", null);
      },
      sends(which) {
        if (stillDown().length) return { words: "", done() {} }; // The next look takes those first, and until then it's another card you'd press.
        closeBoxes(namesOfAsked(LINES[which]));
        const words = answering.kept(LINES[which]).note ?? "";
        return { words, done: () => answering.note(LINES[which], "", words, null) };
      },
      // What's only written down goes under the answer once its question is there (`fromHome` in inbox.js), over what its box had of that. So where that's
      // what is kept, or one has all of the other, it's one.
      kept: () =>
        LINES.flatMap((line) => {
          const note = new Answering(() => groups).kept(line).note ?? "",
            waits = (host.state.shared["tc.words.typed"] ?? []).filter((one) =>
              [one.ask?.key, one.ask?.boardKey, one.id].some((key) => key === line.key || key === nameOfAsked(line)),
            ),
            all = [waits.some(({ had }) => had === note) ? "" : note, ...waits.map(({ words }) => words)].filter(
              Boolean,
            );
          return all.filter(
            (one, i) => !all.some((other, at) => at !== i && other.includes(one.trim()) && (other !== one || at < i)),
          );
        }),
    };
  },
  "a note in a doc": () => {
    let page;
    worded = 0;
    const doc = () => (DOCS[worded] ??= docOf(worded)),
      asked = (which) => questionsIn(doc())[which];
    return {
      mod: "tc-docs",
      keeps: docKeeps,
      back: null,
      starts() {
        page = new Answers(null, {});
        this.back = docKeeps.back();
      },
      opens(which) {
        page.ready(doc());
        page.notes.get(page.noteKey(doc(), asked(which))).input.focus();
      },
      tick() {
        docKeeps.keepsLast?.();
        docKeeps.looks?.();
        page.tick(doc());
        const { back } = this;
        if (back && !back.to && !this.isSlow && docKeeps.mine(back)) page.typeOn(doc(), back, docKeeps.overdue(back));
      },
      shows() {
        return [...[...page.notes.values()].map(({ input }) => input), this.back?.left.input];
      },
      elsewhere(which, word) {
        const { said } = answersTo(doc()),
          { key } = asked(which);
        keepAnswers(doc(), {
          said: { ...said, [key]: { ...said[key], note: [said[key]?.note, word].filter(Boolean).join("\n") } },
        });
      },
      sends(which) {
        const { key } = asked(which);
        closeBoxes([nameOfAsked({ path: doc().path, key })]);
        return {
          words: answersTo(doc()).said[key]?.note ?? "",
          done() {
            const { [key]: _went, ...said } = answersTo(doc()).said;
            keepAnswers(doc(), { said });
            page.ready(doc());
          },
        };
      },
      rewords() {
        worded++;
      },
      kept: () => Object.values(answersTo(doc()).said).map(({ note }) => note ?? ""),
    };
  },
  "a comment": () => {
    let page;
    return {
      mod: "tc-docs",
      keeps: docKeeps,
      back: null,
      starts() {
        page = new Comments();
        this.back = docKeeps.back();
      },
      opens(which) {
        page.ready(PAGE);
        page.open(PAGE, which + 1);
      },
      tick() {
        docKeeps.keepsLast?.();
        docKeeps.looks?.();
        page.tick(PAGE);
        const { back } = this;
        if (back && !back.to && !this.isSlow && docKeeps.mine(back)) page.typeOn(PAGE, back);
      },
      shows() {
        return [page.box && page.input, page.left && page.inputFor(page.left.box), this.back?.left.input];
      },
      adds: () => page.add(PAGE),
      edits() {
        const [one] = commentsOn(PAGE).list;
        if (one) page.edit(PAGE, one.id);
      },
      removes() {
        const one = page.all(PAGE).at(-1),
          isOpen = page.box?.id === one?.id;
        return (
          one && {
            words: `${one.text} ${isOpen ? `${page.box.text} ${comingIn(docKeeps, page.input)}` : ""}`,
            does: () => page.remove(PAGE, one.id),
          }
        );
      },
      cancels: () =>
        page.box && {
          words: `${page.box.text} ${comingIn(docKeeps, page.input)}`,
          stays: commentsOn(PAGE).list.find(({ id }) => id === page.box.id)?.text,
          does: () => page.cancel(PAGE),
        },
      kept() {
        const { drafts = [], list = [] } = host.state.shared["tc.docs.comments"]?.[PAGE.key] ?? {}; // What a new engine would have.
        return [...drafts, ...list.filter((c) => !drafts.some((d) => d.id === c.id))].map(({ text }) => text);
      },
    };
  },
  "a code comment": () => {
    let panel;
    const diff = [
      "@@ -1,3 +1,4 @@",
      " const a = 1;",
      "-const b = 2;",
      "+const b = 3;",
      "+const c = 4;",
      " const d = 5;",
    ];
    return {
      mod: "tc-changes",
      keeps: codeKeeps,
      back: null,
      starts(cx) {
        panel = new Changes();
        Object.assign(panel, { view: () => "list", refresh() {} }); // The diff it shows is given below.
        panel.init({ bare: true }, { ...cx, focus_handle: () => ({}), timer: { ...cx.timer, every() {} } });
        panel.setLines(diff);
        Object.assign(panel, {
          root: "C:/repos/api",
          on: null,
          open: "src/a.js",
          width: 600,
          files: [{ path: "src/a.js", status: "M", add: 2, del: 1 }],
          loading: Boolean(this.isSlow),
        });
        panel.restoreTyped();
      },
      arrives() {
        panel.loading = false;
        panel.restoreTyped();
      },
      opens(which) {
        if (which === 2) return panel.filterInput.focus();
        panel.sel = { path: "src/a.js", a: 2 + which, b: 3 + which };
        panel.comment.focus();
      },
      draws: (cx) => panel.render(cx),
      waits: () => panel.wasTyping,
      searches: () => panel.filterInput,
      shows: () => [(panel.sel || panel.editing) && panel.comment, panel.filterInput, codeKeeps.now.left?.input],
      tick: () => {
        panel.followDraft();
        codeKeeps.keepsLast?.();
        codeKeeps.looks?.();
      },
      adds: () => panel.submitBox(PRESS),
      edits() {
        const [one] = panel.pending();
        if (one) panel.editComment(one.id, PRESS);
      },
      removes() {
        const one = panel.pending().at(-1),
          isOpen = panel.editing && panel.editing === one?.id;
        return (
          one && {
            words: `${one.text} ${isOpen ? `${panel.comment.text} ${comingIn(codeKeeps, panel.comment)}` : ""}`,
            does: () => panel.removeComment(one.id, "list", PRESS),
          }
        );
      },
      cancels: () =>
        panel.sel && {
          words: `${panel.comment.text} ${comingIn(codeKeeps, panel.comment)}`,
          stays: panel.pending().find(({ id }) => id === panel.editing)?.text,
          does: () => panel.cancelBox(PRESS),
          isDone: () => !panel.sel,
          has: (word) => panel.pending().some(({ text }) => text.includes(word)), // Added, and back in the box as that was stopped halfway.
        },
      // One that's being edited says what it did until you save that.
      kept() {
        const drafts = panel.drafts(),
          isEdited = ({ id }) => drafts.some(({ edit }) => edit?.id === id);
        return [
          ...panel
            .pending()
            .filter((one) => !isEdited(one))
            .map(({ text }) => text),
          ...drafts.flatMap(({ words, edit }) => [words, edit?.text ?? ""]),
        ];
      },
    };
  },
};
// Whether one of `texts` has just these lines, one after the other: some more or less of them is another version.
const hasJust = (texts, text) => {
  const linesOf = (text) =>
    text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n");
  return texts.some((one) => `\n${linesOf(one)}\n`.includes(`\n${linesOf(text)}\n`));
};
// What's on its way into the box a press is on, and goes along.
const comingIn = ({ now }, input) => {
  const back = now.left?.real ?? now.given;
  return back?.to?.isIts() && back.to.input === input ? (back.left.input?.text ?? "") : "";
};
const PRESS = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after() {}, every() {} } };

const released = () => {
  throw new TypeError("this input state has been released");
};
const HOST_CALLS = ["value", "set_value", "selected_range", "set_selected_range"];

// One round. `steps` gets what it did, for the message of one that fails. `script` has the steps of one that's given, where you can also press before
// a box is back.
function round(seed, page, steps, second, script = null) {
  let wasStopped = false;
  const runsOut = (nth, goesOn, does) => {
    wasStopped ||= nth > 0; // Our own code can have caught it.
    return stops(nth, goesOn, does);
  };
  const roll = random(seed),
    more = random(seed + 7e6), // For what came later, so a seed plays what it did before.
    pick = (all) => all[Math.floor(roll() * all.length)],
    { keeps } = page,
    made = [],
    isCalm = !script && (Boolean(process.env.CALM) || seed % 3 === 0); // Nothing is stopped in every third, where nothing may come back or be there twice.
  InputState.made = (input) => made.push(input);
  for (const now of [sideKeeps, docKeeps, codeKeeps].map((one) => one.now))
    Object.assign(now, { box: null, left: null, given: null, own, last: null });
  Object.assign(keeps, { starts: 0, born: Date.now() });
  let has = null, // The box with the keyboard, as our code has it,
    heard = null, // as Herdr last told the boxes,
    gets = null, // and as the window was last drawn, which is where a key goes.
    jobs = [];
  InputState.prototype.focus = function () {
    has = this;
  };
  InputState.prototype.blur = function () {
    if (has === this) has = null;
  };
  const cx = {
    notify() {},
    spawn() {},
    timer: {
      after(ms, does) {
        asksForTimer();
        jobs.push({ at: Date.now() + ms, does });
      },
    },
  };
  const both = () => (second ? [page, second] : [page]);
  const draws = (nth, goesOn) => {
    // In Docs the box is for one of them, and the other goes on without.
    if (second && page.mod === "tc-docs")
      for (const one of both()) if (one.back && !keeps.mine(one.back) && !keeps.claim(one.back)) one.back = null;
    for (const one of both()) {
      if (one.draws) runsOut(nth, goesOn, () => one.draws(cx));
      if (one.back && (one.mod === "tc-side" || keeps.mine(one.back) || keeps.claim(one.back)))
        runsOut(nth, goesOn, () =>
          keeps.stand(one.back, cx, () => {
            one.back = null;
          }),
        );
    }
    if (heard !== has) {
      const was = heard;
      heard = has;
      if (was && was.value !== released) runsOut(nth, goesOn, () => was.listeners.blur?.({}, cx));
      if (heard && heard.value !== released) runsOut(nth, goesOn, () => heard.listeners.focus?.({}, cx));
    }
    if (has && has.value !== released && !both().some((one) => one.shows().includes(has))) has = heard = null; // It isn't drawn any more.
    gets = has;
  };
  const runs = (nth, goesOn) => {
    const due = jobs.filter(({ at }) => at <= Date.now());
    jobs = jobs.filter((job) => !due.includes(job));
    for (const { does } of due) runsOut(nth, goesOn, () => does(cx));
  };
  const startsAll = () => {
    const isFirst = Boolean(second) && !script && roll() < 0.5;
    if (isFirst) second.starts(cx);
    page.starts(cx);
    if (second && !isFirst) second.starts(cx);
  };
  startsAll();
  page.opens(0);
  draws(0, false);

  const live = new Set(), // What's to be there in the end, once.
    out = new Set(), // What you sent or dropped, which is never there again.
    taken = new Set(), // What you took out. With two versions kept it can be in the older one, and not twice.
    seen = new Set(), // Those that came out of a box once. One nobody could read before the box went is out of anyone's reach.
    { value } = InputState.prototype,
    wordsOf = (text) => text.match(WORD) ?? [];
  let count = 0,
    last = null;
  InputState.prototype.value = function () {
    const text = value.call(this);
    for (const word of wordsOf(text)) seen.add(word);
    return text;
  };
  const changes = (input, from, to, puts, nth, goesOn) => {
    input.text = input.text.slice(0, from) + puts + input.text.slice(to);
    input.range = { start: from + puts.length, end: from + puts.length };
    runsOut(nth, goesOn, () => input.listeners.change?.({}, cx));
  };
  const isThere = (one) => Boolean(script) || !one || !(one.waits?.() ?? one.back), // Nobody presses anything in the moment before it's drawn.
    some = second && page.adds ? STEPS.filter((step) => step !== "presses") : STEPS; // Cancelled in one window, a comment's box can come back in the other.
  for (let i = 0; i < (script?.length ?? Number(process.env.STEPS ?? 16)); i++) {
    const { step, nth, goesOn, wait, which, isStill } = script?.[i] ?? {
      step: pick(second ? [...some, "swaps", "swaps"] : some),
      nth: pick([0, 0, 1, 2, 3, 4, 5, 6, 7, 9, 12, 16, 17, 18, 20]) * Number(!isCalm),
      goesOn: pick([true, false, "after", "since"]),
      isStill: roll() < 0.3,
      wait: pick([5, 20, 600, 2500]),
      which: pick([0, 1]),
    };
    clock += wait;
    if (!script && page.rewords && more() < 0.06) {
      steps.push("(reworded)");
      page.rewords();
    }
    steps.push(
      `${isStill ? "still " : ""}${step}${nth ? ` ${{ true: "from", false: "at" }[goesOn] ?? goesOn} ${nth}` : ""} +${wait}`,
    );
    if (!isStill && (wait >= 600 || !["types", "erases"].includes(step))) {
      draws(script ? 0 : pick([0, 0, 0, nth]), goesOn);
      runs(script ? 0 : pick([0, 0, nth]), goesOn);
      // Each page looks at its boxes twice a second, and is drawn after.
      if (wait >= 600) {
        for (const one of [page, second]) if (one) runsOut(script ? 0 : nth, goesOn, () => one.tick());
        draws(0, false);
      }
    }
    if (step === "types" || step === "erases") {
      const input = gets;
      if (!input || input.value === released) continue; // For nobody, or the terminal beside it.
      const there = [...input.text.matchAll(SPACED)],
        at = there.length && !script ? pick([null, null, ...there]) : null;
      if (step === "erases") {
        if (!at) continue;
        const [word] = wordsOf(at[0]);
        live.delete(word);
        taken.add(word);
        steps.push(`(${word})`);
        const end = at.index + at[0].length;
        // By Backspace, its last letter first, which leaves a piece of it.
        if (roll() < 0.3) changes(input, end - at[0].match(/(?:é|🦄) ?$/u)[0].length, end, "", nth, goesOn);
        else changes(input, at.index, end, "", nth, goesOn);
        continue;
      }
      const word = (last = `w${++count}${roll() < 0.3 ? "🦄" : "é"}`),
        from = at ? at.index : input.text.length,
        space = !at && /\S$/.test(input.text) ? " " : "";
      (stuck.has(input) ? taken : live).add(word);
      steps.push(`(${word}${at ? ` before ${at[0].trim()}` : ""})`);
      changes(input, from, from, `${space}${word} `, nth, goesOn);
    } else if (step === "leaves") {
      has = null; // A click where nothing takes letters.
      draws(nth, goesOn);
    } else if (step === "elsewhere") {
      if (!page.elsewhere) continue;
      const word = `w${++count}é`;
      live.add(word);
      seen.add(word);
      steps.push(`(${word} in ${which})`);
      page.elsewhere(which, word);
    } else if (step === "there") {
      for (const one of both())
        if (one.isSlow) {
          one.isSlow = false;
          one.arrives?.();
        }
    } else if (step === "ticks") {
      runsOut(nth, goesOn, () => page.tick());
      if (second) runsOut(pick([0, nth]), goesOn, () => second.tick());
    } else if (step === "draws") draws(nth, goesOn);
    else if (step === "runs") runs(nth, goesOn);
    else if (step === "opens") {
      if (!isThere(page)) continue;
      steps.push(`(${which})`);
      if (runsOut(nth, goesOn, () => page.opens(which)) && (script || roll() < 0.5)) page.opens(which); // Pressed again, or not.
      draws(nth, goesOn); // The one you left hears of it then, and that can be stopped too.
    } else if (step === "swaps") {
      if (!isThere(page) || !isThere(second)) continue;
      has = null;
      draws(nth, goesOn);
      [page, second] = [second, page];
      const isLeft = host.state.focused?.pane === "p1";
      host.state.focused = isLeft ? { pane: "p2", tab: "t2" } : { pane: "p1", tab: "t1" };
      steps.push(`(${which})`);
      if (runsOut(nth, goesOn, () => page.opens(which)) && (script || roll() < 0.5)) page.opens(which);
      draws(0, false);
    } else if (step === "presses") {
      if (!isThere(page)) continue;
      const presses = ["sends", "adds", "cancels", ...(isCalm ? ["edits", "removes"] : [])],
        press = pick(presses.filter((one) => page[one] && !(script && one === "cancels"))),
        its = ["cancels", "removes"].includes(press) && page[press]();
      steps.push(`(${press} ${which})`);
      if (press === "adds" || press === "edits") runsOut(nth, goesOn, () => page[press]());
      else if (press === "sends") {
        let went = null;
        if (!runsOut(nth, goesOn, () => (went = page.sends(which)))) {
          for (const word of wordsOf(went.words)) if (live.delete(word)) out.add(word);
          went.done();
          page.opens(which);
        }
      } else if (its) {
        const isStopped = runsOut(nth, goesOn, its.does) || its.isDone?.() === false;
        // A saved comment says what it did before you opened it.
        for (const word of wordsOf(its.stays ?? "")) if (taken.delete(word) || live.has(word)) live.add(word);
        for (const word of wordsOf(its.words))
          if (!its.stays?.includes(word) && !its.has?.(word) && live.delete(word)) (isStopped ? taken : out).add(word);
      }
      // One more key that was on its way as you pressed.
      if (["adds", "cancels"].includes(press) && gets && gets.value !== released && more() < 0.3) {
        steps.push("(a late key)");
        changes(gets, gets.text.length, gets.text.length, "x", nth, goesOn);
      }
      draws(nth, goesOn);
    } else if (step === "keeps") {
      let isSafe = false;
      runsOut(nth, goesOn, () => (isSafe = keepBoxes() === true));
      // With their box gone they can wait on disk too, where a new engine finds them, and lets go of what it takes for kept.
      const down = JSON.parse(localStorage.getItem(`tc.words.net.${page.mod}`) ?? "[]"),
        saved = page.kept(),
        kept = [...saved, ...down.filter((one) => one.isLess || !isIn(saved, one.words)).map(({ words }) => words)];
      if (isSafe) {
        for (const word of live) assert.ok(!seen.has(word) || kept.join("|").includes(word), `${word} is kept`);
        // Just what's in the box, unless its last letters are still on their way there, or a stop left a word twice, which is a word too many.
        // One its page has closed isn't before you any more, though it can still have the keyboard.
        const isShown = has && has.value !== released && has !== page.searches?.() && page.shows().includes(has);
        const words = isShown ? wordsOf(has.text) : [];
        const isDoubled = kept.some((text) => words.some((word) => text.split(word).length > 2));
        if (words.some((word) => live.has(word)) && (words.includes(last) || !live.has(last)) && !isDoubled)
          assert.ok(hasJust(kept, has.text), `${has.text} is kept as it is`);
      }
    } else {
      // The boxes of the build before go with it, once the new one has started.
      const gone = made.splice(0);
      keeps.now.own = new Set(own);
      own.clear();
      const starts = () => {
        if (keeps.now.box) keeps.now.box.by = {};
        Object.assign(keeps, { starts: 0, born: Date.now() });
        startsAll();
      };
      jobs = [];
      for (const one of both()) one.isSlow = step === "slow";
      if (runsOut(nth, goesOn, starts)) {
        gone.push(...made.splice(0)); // It failed, and Herdr starts it again.
        jobs = []; // Its timers went with it.
        starts();
      }
      for (const input of gone) for (const call of HOST_CALLS) input[call] = released;
      if (gets?.value === released) gets = has?.value === released ? null : has;
    }
  }
  for (const one of both()) {
    if (one.isSlow) one.arrives?.();
    one.isSlow = false;
  }
  const rests = () => {
    for (let i = 0; i < 30; i++) {
      clock += 600;
      draws(0, false);
      runs(0, false);
      page.tick();
      second?.tick();
    }
  };
  rests();
  for (let i = 0; i < 3 && keepBoxes() === false; i++);
  // A Cancel that was stopped can leave its words in the box, which are saved nowhere then, and that's a no until you type.
  const isCancelled = ({ text }) =>
    wasStopped && wordsOf(text).length > 0 && wordsOf(text).every((word) => taken.has(word));
  if (!page.shows().some((input) => input && input.value !== released && isCancelled(input)))
    assert.notEqual(keepBoxes(), false, "with room again");
  assert.equal(page.waits?.() ?? page.back, null, "and the stand-in is done");
  // Letters no change was told of are in the box you see and in the net under it, which has them kept once that box is gone.
  const nets = Object.values(globalThis[Symbol.for("tc.words.net")] ?? {}).flat(),
    isKept = (word) => page.kept().join("|").includes(word);
  if (nets.length && [...live].some((word) => seen.has(word) && !isKept(word))) {
    for (const one of nets) one.input = null;
    rests();
    if (counted) counted["(only as its box closes)"] = (counted["(only as its box closes)"] ?? 0) + 1;
  }
  const kept = page.kept(),
    times = (word) => kept.join("|").split(word).length - 1;
  // Typed in one box while a word was taken out of the one that stood in for it, both versions are kept whole, each on a line of its own. So they can be where
  // two windows had the same words and saves were stopped in both, once in some fifteen thousand of these rounds.
  const isOwn = (line, others) => wordsOf(line).some((word) => !others.some((other) => other.includes(word))),
    differ = (word) => {
      const lines = kept.flatMap((text) => text.split("\n")).filter((line) => line.includes(word));
      return lines.every((line) =>
        isOwn(
          line,
          lines.filter((other) => other !== line),
        ),
      ); // Each has a word that the others don't.
    };
  const isTwoVersions = (word) =>
    (taken.size > 0 || Boolean(second) || differ(word)) &&
    kept
      .filter((text) => text.includes(word))
      .every((text) => text.split("\n").every((line) => line.split(word).length <= 2));
  const isPlain = isCalm && !second; // There's nobody else's version then.
  const fails = (kind, word) => {
    throw Object.assign(new Error(`${word} ${kind} in ${JSON.stringify(kept)}`), { kind });
  };
  for (const word of live) if (!times(word) && seen.has(word)) fails("is lost", word);
  // What's put back after a stop can be there twice, or once more though it went: a line too many is one you can take out.
  if (wasStopped && !process.env.STRICT) return;
  for (const word of live) if (times(word) > 1 && (isPlain || !isTwoVersions(word))) fails("is there twice", word);
  for (const word of out) if (times(word)) fails("went, and is", word);
  for (const word of taken) if (times(word) > 1 && !isTwoVersions(word)) fails("was taken out, and is twice", word);
  if (isPlain) for (const word of taken) if (times(word)) fails("was taken out, and is", word);
}
const WORD = /w\d+(?:é|🦄)/gu,
  SPACED = /w\d+(?:é|🦄) ?/gu;
const STEPS = [
  "types",
  "types",
  "types",
  "types",
  "erases",
  "opens",
  "presses",
  "ticks",
  "draws",
  "runs",
  "keeps",
  "reloads",
];

// "step which wait", and "still" before it where nothing was drawn since the step before. A and B are the calls to Herdr it's stopped at: none and each of the first, and both as it does that one and right before it.
const STOPPED = [
  [
    "a Send before its box is back",
    1,
    ["the Inbox", "a note in a doc"],
    "types; ticks 0 2500; reloads; presses 0 A; draws; runs; draws",
  ],
  [
    "another box after a reload",
    1,
    ["the Inbox", "a note in a doc", "a comment"],
    "reloads; draws; runs; ticks; draws; runs; draws; types; opens 1 A; reloads 0 B; draws",
  ],
  [
    "the same box in another window",
    2,
    ["the Inbox", "a note in a doc"],
    "types; swaps 0 A; reloads 0 B; draws; runs; draws",
  ],
  [
    "another box before its own is back",
    1,
    ["the Inbox", "a note in a doc", "a comment"],
    "reloads; types 0 A; opens 1; reloads 0 B",
  ],
  ["its own box opened before it's back", 1, ["the Inbox"], "types; reloads 0 A; opens 0 B; reloads; keeps"],
  [
    "a box opened and typed in before its own is back",
    1,
    ["the Inbox"],
    "reloads; types; draws 0 A; ticks 0 B; opens; types; ticks 0 600; runs; reloads 0 600",
  ],
  [
    "another box where no stand-in could be made",
    1,
    ["the Inbox", "a note in a doc", "a comment"],
    "types; reloads 0 A; still opens 1; types; still reloads; ticks 0 600",
  ],
  ["more from another window", 1, ["the Inbox", "a note in a doc"], "elsewhere; ticks 0 A; types; ticks 0 600"],
  [
    "its own box typed in before it's back",
    1,
    ["the Inbox", "a note in a doc"],
    "types; reloads 0 A; still opens 0; types 0 B; ticks 0 600",
  ],
  [
    "a box you left as a letter was on its way there",
    2,
    ["the Inbox", "a note in a doc", "a comment"],
    "types; reloads; types 0 A 2500; still opens 1; still reloads 0 B",
  ],
  [
    "a question that takes long to be back, with more from another window",
    1,
    ["the Inbox"],
    "slow; elsewhere; types; still ticks 0 A 12000; types; ticks; there; ticks 0 600",
  ],
  [
    "a diff that takes long to be back",
    1,
    ["a code comment"],
    "types; ticks 0 600; slow; draws; runs; types; opens 2; slow; keeps; there; ticks 0 600",
  ],
  [
    "Add in the other tab",
    2,
    ["a code comment"],
    "types; ticks 0 2500; reloads; draws; runs; draws; runs; draws; types; runs 0 600; presses",
  ],
];
const callsTo = (last) =>
    Array.from({ length: last }, (_, i) => i + 1).flatMap((nth) =>
      [false, true, "after", "since"].map((goesOn) => ({ nth, goesOn })),
    ),
  FIRST = callsTo(20),
  MORE = callsTo(60),
  NONE = { nth: 0, goesOn: false };
function* scriptsOf(text, isLong = true) {
  const two = / B/.test(text);
  for (const A of / A/.test(text) ? [NONE, ...(two || !isLong ? FIRST : MORE)] : [NONE])
    for (const B of two ? [NONE, ...FIRST] : [NONE])
      yield text.split("; ").map((one) => {
        const isStill = one.startsWith("still "),
          [step, ...rest] = one.replace("still ", "").split(" "),
          which = /^[0-2]$/.test(rest[0]) ? rest.shift() : 0,
          stop = { A, B }[rest.find((part) => part === "A" || part === "B")] ?? NONE;
        return { step, isStill, which: Number(which), wait: Number(rest.find((part) => Number(part)) ?? 5), ...stop };
      });
}

const EVERY = process.env.ALL || process.env.COUNT ? 1 : 13; // No stop comes round in thirteens, so each is in there with some other step.
function* some(rounds) {
  let at = 0;
  for (const one of rounds) if (at++ % EVERY === 0) yield one;
}

let clock = 0;
// With COUNT=1 nothing fails, and it says how many rounds of each test ended how, to compare two versions.
const counted = process.env.COUNT ? {} : null;
if (counted)
  afterEach((t) => {
    process.stderr.write(`COUNT ${t.name.slice(0, 110)} | ${JSON.stringify(counted)}\n`);
    for (const kind of Object.keys(counted)) delete counted[kind];
  });
async function play(name, rounds) {
  const { now } = Date,
    { made } = InputState,
    { focus, blur, value } = InputState.prototype,
    { log } = console;
  clock = now();
  Date.now = () => clock;
  console.log = () => {}; // A line for each step that was stopped.
  let played = 0;
  try {
    for (const { seed, isTwo, script = null } of rounds) {
      if (++played % 500 === 0) await new Promise((done) => setImmediate(done)); // Nothing a WeakRef gave is let go of before this.
      clock += 400_000;
      const page = PAGES[name](),
        steps = [];
      InputState.prototype.value = value;
      host.reset({
        props: null,
        focused: { pane: "p1", tab: "t1" },
        panes: [{ pane: "p1", mod: page.mod, tab: "t1" }, ...(isTwo ? [{ pane: "p2", mod: page.mod, tab: "t2" }] : [])],
      });
      for (const all of [globalThis[Symbol.for("tc.boxes")], own]) all.clear();
      for (const list of Object.values(globalThis[Symbol.for("tc.words.net")] ?? {})) list.length = 0;
      for (const mod of ["tc-side", "tc-docs", "tc-changes"]) localStorage.removeItem(`tc.words.net.${mod}`);
      saveComments(true);
      globalThis.tcComments = undefined;
      host.state.shared = {};
      try {
        round(seed, page, steps, isTwo ? PAGES[name]() : null, script);
      } catch (e) {
        if (!counted) throw new Error(`seed ${seed}, ${steps.join(", ")}: ${e.message}`, { cause: e });
        if (process.env.SHOW && Object.values(counted).reduce((a, b) => a + b, 0) < 4)
          process.stderr.write(
            `SHOW ${name} seed ${seed}, ${steps.join(", ")}: ${e.stack
              .split("\n")
              .slice(0, e.kind ? 1 : 14)
              .join(" ")}\n`,
          );
        if (process.env.SHOW && Object.values(counted).reduce((a, b) => a + b, 0) < 4)
          for (const [mod, list] of Object.entries(globalThis[Symbol.for("tc.words.net")] ?? {}))
            for (const one of list)
              process.stderr.write(
                `HELD ${mod} ${JSON.stringify(one.words)} shown ${JSON.stringify(one.shown)} open ${one.isOpen} since ${one.since && Date.now() - one.since} ${JSON.stringify(one.place).slice(0, 90)}\n`,
              );
        const kind = e.kind ?? e.message.replace(/w\d+(é|🦄)/gu, "W").slice(0, 90);
        counted[kind] = (counted[kind] ?? 0) + 1;
      }
    }
  } finally {
    Date.now = now;
    console.log = log;
    InputState.made = made;
    Object.assign(InputState.prototype, { focus, blur, value });
  }
}
for (const name of Object.keys(PAGES))
  test(`what's typed in ${name} is there once after reloads, with memory running out at any step`, () =>
    play(
      name,
      // A whole panel for each, which takes twenty times as long as the others.
      (process.env.RUNS || process.env.SEED || name !== "a code comment" ? SEEDS : SEEDS.slice(0, 50)).map((seed) => ({
        seed,
        isTwo: name !== "a code comment" && seed % 4 === 0,
      })),
    ));
for (const [what, windows, names, text] of STOPPED)
  for (const name of names)
    test(`${what}: what's typed in ${name} is there once, wherever it's stopped`, () =>
      play(
        name,
        Array.from(some(scriptsOf(text)), (script) => ({ seed: 1, isTwo: windows > 1, script })),
      ));

// Nobody has to think of these: each row of that many steps with a letter and a reload in it, and one step stopped at every call. LENGTH=4 takes minutes. It
// loses nothing either, and has words twice where a Send or a box coming back is stopped halfway.
const LENGTH = Number(process.env.LENGTH ?? 3);
function* rowsOf(all, length) {
  if (!length) yield [];
  else for (const row of rowsOf(all, length - 1)) for (const one of all) yield [...row, one];
}
for (const [name, windows] of [
  ["the Inbox", 1],
  ["the Inbox", 2],
  ["a note in a doc", 1],
  ["a note in a doc", 2],
  ["a comment", 1],
  ["a comment", 2],
]) {
  const all = ["types", "reloads", "opens 0", "opens 1", "ticks", "draws", "runs"];
  if (name !== "a comment") all.push("presses 0");
  if (windows > 1) all.push("swaps 0");
  test(`every ${LENGTH} steps in a row, with ${windows === 1 ? "one window" : "two windows"}: what's typed in ${name} is there once`, () => {
    const scripts = function* () {
      for (const row of rowsOf(all, LENGTH)) {
        if (!row.includes("types") || !row.includes("reloads")) continue;
        for (const i of row.keys())
          yield* scriptsOf([...row.map((one, at) => (at === i ? `${one} A` : one)), "keeps"].join("; "), false);
      }
    };
    return play(
      name,
      (function* () {
        for (const script of some(scripts())) yield { seed: 1, isTwo: windows > 1, script };
      })(),
    );
  });
}
