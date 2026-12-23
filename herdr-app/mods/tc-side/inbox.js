// The sidebar's Inbox, under the Docs row: the questions waiting on the person, each answered in
// place, and the docs that need them otherwise. It's always there, and says when nothing needs you.
// Under it Decided has the last few questions you answered, a section of its own that starts closed.
// HQ isn't needed: with none running the questions are those in the docs live sessions wrote, and
// older docs are left to the Docs page.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Popover, ScrollHandle } from "gpui-base";
import { focused, machines, readTextFile, run, setShared, settings, shared, terminals, watchFolder, window } from "herdr";
import { questionsOn, unreadable } from "./asks.js";
import { Answering, idOf } from "./answering.js";
import { listedAgents, needingYou } from "./agents.js";
import { ARROW_PX, CARD_AS, CARD_PAD, DOT_PX, GAP, HEADING_BOTTOM, HEADING_TOP, HOLDING, INDENT_PX, LINE_PX, RAIL_H, RETRY_MS, SIDES_PX, TICK_MS, besideCard, CardRows, dayHeading, firstFew, goTo, heading, hqDir, isHq, line, loading, nameOf, railCell, sayOf, userHome } from "./parts.js";
import { answeredCard, choiceWords, columnOf, docCard, questionCard } from "./shared/inbox-cards.js";
import { cardRoom } from "./rail.js";
import { Split, toggleSidebar } from "./sidebar.js";
import { openList, slash } from "./shared/docs-open.js";
import { CARD_ROOM, HoverCards } from "./shared/hover-card.js";
import { asksStill, isDealtWith, taskOf, DOC_LIST, DOC_QUESTIONS, NEEDS_DOCS } from "./shared/docs-page.js";
import { agentCard, cardFacts } from "./shared/agent-card.js";
import { LogReader, NAME_GAP } from "./shared/activity-view.js";
import { answersOf, dayOf } from "./shared/activity.js";
import { says as wordsBy, sameQuestion } from "./shared/answer-text.js";
import { count, day, moment } from "./shared/format.js";
import { STOPPED } from "./shared/home-data.js";
import { harnessIcon } from "./shared/app-icon.js";
import { answered, named, shownLetter } from "./shared/decision.js";
import { SMALL_LETTER, letterAt, letterBox } from "./shared/choice-letter.js";
import { choiceRows, idBesideIcons, letterPx } from "./shared/decided-view.js";
import { answersTo, stillAsked } from "./shared/doc-answers.js";
import { figures } from "./shared/figures.js";
import { appsIn } from "./shared/harness.js";
import { textPx, twoLines } from "./shared/lines.js";
import { ownerOf } from "./shared/owner.js";
import { goalOf } from "./work.js";
import { TEXT, ROW, ICON, FLOAT_ENDS, lookOf } from "./shared/look.js";
import { AIMS, Motion, NEXT, NO_FILL, PICK, afterScroll, checkOver, foldArrow, lights, pop } from "./shared/motion.js";
import { tipOn } from "./shared/tip.js";
import { needsHue, wash } from "./shared/wash.js";
import { scrollBar, thumbAt } from "./shared/scroll-bar.js";

const TITLE = "Inbox", FOLDED = "answer.folded";
// What you answered lately, as Activity calls it: how many it lists, and from how many days, as Activity's page looks back.
const DECIDED = "Decided", LATELY = 7, LATELY_DAYS = 7;
// What a harness's icon takes of a line, before the name.
const APP_PX = ICON + NAME_GAP;
// How long the list holds still for a card you only read.
const READ_MS = 60_000;
// From this much room on, a line has room for a time at its end.
const TIME_FROM = 200;
// As the Docs homepage says it.
const CLEAR = "Nothing needs you";
// The Send line kept under the card's list: its button, the padding around it and the line over it.
const KEPT_PX = ROW + 6 + 8 + 1;
// The heading with the line over it, and the room under the last row, or under the heading alone, with
// the line that ends it.
const HEAD_PX = 1 + HEADING_TOP + ROW + HEADING_BOTTOM, END_PX = 8 + 1;
// The tint fades out where an Inbox with nothing in it ends, so it never reaches Spaces. Over rows it
// ends with the heading, where the list's edge would cut it off.
const TINT = HEAD_PX + END_PX;
// Decided closed: the same line, heading and room, which ends on the part's own line.
const PAST_PX = HEAD_PX + END_PX - 1;
// 18%: at the 8% the Docs homepage has over 170px, green over these 48 was lost on a dark sidebar.
const TINT_STRENGTH = "2e";
// The folded sidebar's one cell with 4px around it, between two lines, kept when there is nothing to show in it.
const RAIL_ROOM = RAIL_H + 8, RAIL_PX = RAIL_ROOM + 2;
// Bolder than the icons around it, since it's the one that says you're done.
const CHECK = "mods/tc-side/check-bold.svg";
// A choice's letter, in a column as wide as an icon so its words start where a row's would, and
// "Recommended" at the end of one, with a gap. Where the choice's name would wrap beside the tag,
// the tag leads its reason instead, so it never takes a line of its own.
// What a question's row and the parts of it are named after.
const nameOfAsk = (group, ask) => (ask.boardKey ? ask.id : `${group.id}-${ask.key}`);
// Where Send goes until something is picked, and on a question already answered.
const NOT_YET = ["Pick one to send", "Pick another"];
const OWN_WORDS = ["Open the doc to write your own", "Write your own"], BUTTON_PX = 22; // A button's sides.
const MEDIUM = 0.96; // Medium weight runs a little wider than the regular one a line is measured in.
const LETTER_PX = ICON, LINK_SIDES = 16 + LETTER_PX + GAP;
// How far a choice's fill reaches past the words of the card it's on, and what that leaves of the card's side.
const CARD_REACH = 8, CARD_INSET = 6;
// Over the first doc under the questions, and over what you answered at another time than the one above. A row's measured height leaves it out.
const APART = 6, SENT_APART = 8;
// The rows of the open sidebar and of the folded one's card, for what leaves each (motion.js).
const LIST = "inbox", CARD_LIST = "inbox-card";
// The folds of all that waits, under the Inbox's own heading, and of what Decided opens.
const ALL = "answer", PAST = "decided";

// Less than Herdr lets a draw go on.
const DRAW_MS = 40;

const isRemote = (k) => k.address.includes("/");
const hqTerminal = () => terminals().find((k) => isHq(k) && !isRemote(k));

// What a question recommends, for Home's card of it: the choice's letter and own words, and why.
const recommends = ({ options = [] }) => { const best = options.find((option) => option.recommended); return { letter: best?.letter ?? null, pick: named(best) || null, why: best?.label ? best.why || null : null }; };

// A title's two lines, the first shorter by what ends it. One that starts with a word too long for that line, like a path,
// would leave it empty, so both are the shorter width then.
const titleLines = (title, room, ends) => { const two = twoLines(title, TEXT, room, ends); return two.first ? two : twoLines(title, TEXT, room - ends); };

export class Inbox {
  constructor(cx, persist, split = new Split(), told = () => {}) {
    this.persist = persist;
    this.told = told; // Says that how they share it changed.
    this.split = split; // What it, Spaces and Agents share (sidebar.js).
    this.cards = new HoverCards();
    this.questions = [];
    this.lately = []; // The last few answered (shared/decision.js).
    this.answered = []; // Every one of the last days.
    this.past = { rows: [], laid: [], scroll: ScrollHandle.new() }; // What the last draw had under Decided: none while it's closed, and null for `rows` with nothing in it at all.
    this.apps = appsIn([]);
    this.said = JSON.stringify([[], [], []]);
    this.goals = new Map(); // What each session a row names is for, by its name.
    this.leaves = []; // What the last draw had on its way out.
    this.inSight = new Set(); // And every row it had, by key.
    this.bars = new Set(); // The Send lines it had, by the name each folds under.
    this.link = null; // The way to its doc beside Send, for the question it was last there for: { id, words }.
    this.asOf = null; // What `answers` gives while this draws, as { at, answers }.
    this.laid = []; // What the last draw put in the list, in order: { id, margin, group }.
    this.heights = this.sizes = new Map(); // A row's id -> how tall it was laid out.
    this.scroll = ScrollHandle.new();
    this.look = null; // Where you were just after you opened Decided, "" until that's known, or null while it's closed, as it always starts.
    this.on = new Set(); // What of this the pointer is on: its list, or the card you answer in over it.
    this.moving = 0; // When it last moved there.
    this.cardAt = 0; // When it came onto that card.
    this.answering = new Answering();
    this.saysIt = new Map(); // What each group's Send said it sends, by the group's id (`goes`).
    this.late = new Set(); // What you answered in a card that has just gone, whose group's Send line hasn't come into the list yet.
    this.pressing = false; // Whether the press that closed that card is still down.
    this.asking = null; // The card over a row you're answering in, once you've pressed something in it: { name, from, sends }, `from` being where you were.
    this.cards.keeps = () => this.keepsCard();
    // The card the folded sidebar's count opens, to answer from: whether it's open, whether it has come all the way in, and its keyboard.
    this.card = { open: false, up: true, handle: cx.focus_handle(), rows: new CardRows(), heights: new Map() };
    if (!persist) return;
    cx.timer.every(TICK_MS, () => { this.answering.renew(); if (hqTerminal() && this.answering.waitsToHear()) this.hear(); const { groups } = this.answers(); this.answering.link(groups); this.answering.follow(groups); });
    cx.spawn((cx) => this.watch(cx));
    // Today's answers and, after midnight, yesterday's last ones.
    this.typed = new LogReader(1);
    cx.spawn((cx) => this.typed.watch(cx, async (cx) => {
      this.heard = answersOf(await this.typed.lines()); this.hear();
    }));
    const log = new LogReader(LATELY_DAYS);
    cx.spawn((cx) => log.watch(cx, async (cx) => {
      const lines = await log.lines(), from = log.from(), all = answered(lines.filter((one) => !from || one.at >= from)), lately = all.slice(0, LATELY), rows = all.map(({ at, row }) => [at, row]);
      // A doc that's gone since leaves the entry in Activity to open.
      for (const one of lately) if (one.doc && !(await this.onDocsPage(slash(one.doc)))) Object.assign(one, { gone: slash(one.doc), doc: null });
      const apps = appsIn(lines), said = JSON.stringify([lately, [...apps.names], rows]);
      if (said === this.said) return;
      Object.assign(this, { apps, lately, answered: all, said });
      cx.notify();
    }));
  }

  async load(cx) {
    // The watcher and a retry can each be reading. A read that began before another one has
    // nothing newer to say, so it's dropped rather than undoing the newer one and its picks.
    const turn = this.loads = (this.loads ?? 0) + 1, stale = () => turn !== this.loads;
    // Null is no board at all, which is fine without HQ. One that can't be read says nothing new, so
    // the questions stay as they were until it can.
    const board = await readTextFile(`${hqDir()}/board.md`).catch(() => undefined);
    if (stale()) return;
    if (board === undefined) {
      this.board = null;
      cx.timer.after(TICK_MS, (cx) => cx.spawn((cx) => this.load(cx)));
      return cx.notify();
    }
    const questions = questionsOn(board, userHome());
    const holding = heldFor(await readTextFile(`${hqDir()}/holding`).catch(() => null));
    if (stale()) return;
    if (holding !== (shared(HOLDING) ?? null)) setShared(HOLDING, holding); // HQ's row says it (agents.js).
    // A question opens its doc only when the Docs page has it.
    for (const q of questions) if (q.doc && !(await this.onDocsPage(q.doc))) q.doc = null;
    if (stale()) return;
    const read = { found: board != null, unreadable: unreadable(board) };
    if (JSON.stringify([questions, read]) === JSON.stringify([this.questions, this.board])) return;
    this.questions = questions;
    this.board = read;
    if (board != null) this.answering.forget(questions);
    this.hear();
    cx.notify();
  }

  // Answers typed in chat. One to a question on HQ's board can only be taken once that has been read, and while HQ
  // runs, since its questions are asked only then.
  // What is taken goes in the shared state, which draws this again.
  hear() {
    if (this.heard && this.board !== undefined) this.answering.hear(this.heard, this.answers().groups, Boolean(hqTerminal() && this.board?.found));
  }

  async onDocsPage(path) {
    if (taskOf(path, userHome()) === null) return false;
    return (await readTextFile(path).catch(() => null)) != null;
  }

  // Watching starts again before each load, so a save during one isn't missed.
  async watch(cx) {
    for (;;) {
      try {
        let next = watchFolder(hqDir());
        next.catch(() => {});
        // What was there already, or was saved while nothing watched, like a first HQ's board.
        await this.load(cx);
        for (;;) {
          await next;
          next = watchFolder(hqDir());
          next.catch(() => {});
          await cx.sleep(150); // A save is often a few writes.
          await this.load(cx);
        }
      } catch { await cx.sleep(RETRY_MS); }
    }
  }

  // What waits on the person: the agents stopped on a prompt, the questions, in groups that each go to
  // one session, and the docs that ask something no question here does. `open` is how many of them
  // still wait, and `older` how many more docs do that asked before yesterday. `only` is the
  // one agent when nothing else is open, which the heading has room for. `shown` are the groups with what the list has of each.
  answers() {
    // Herdr cuts a draw off at about 50ms, before its `finally`, and a click after it has to get what's so now.
    if (this.asOf && Date.now() - this.asOf.at < DRAW_MS) return this.asOf.answers;
    const hq = hqTerminal(), questions = hq ? this.questions : [];
    const groups = this.answering.groups(questions, hq && { address: hq.address, name: nameOf(hq) });
    const asked = new Set(groups.flatMap((group) => group.asks.map((ask) => ask.path)));
    const needs = shared(NEEDS_DOCS) ?? [], docs = needs.filter((doc) => asksStill(doc) && (!asked.has(doc.path) || this.answering.asksMore(doc.path, groups)));
    const older = needs.filter((doc) => !asksStill(doc) && (!asked.has(doc.path) || this.answering.asksMore(doc.path, groups))).length;
    const waiting = groups.flatMap((group) => group.asks).filter((ask) => !this.answering.answer(ask).sent);
    const all = loading() ? [] : terminals(), needing = new Set(needingYou(listedAgents(all), all));
    const stopped = all.filter((k) => needing.has(k.address)).map((k) => ({ address: k.address, app: k.program, name: nameOf(k) || "An agent", says: sayOf(k)?.replace(/\s+/g, " ") }));
    const open = stopped.length + waiting.length + docs.length, only = open === 1 ? stopped[0] : undefined;
    // One that's answered has left the list, unless it's opened again to change what was sent.
    const shown = groups.map((group) => ({ ...group, whole: group, asks: group.asks.filter((ask) => !this.answering.answer(ask).sent || this.answering.opened === idOf(group, ask)) })).filter((group) => group.asks.length);
    return { stopped: only ? [] : stopped, only, groups, shown, docs, older, waiting, open };
  }

  // Its doc can have gone since the log was read. One asked in no doc that's still asked opens in the list again, where what
  // was sent can be changed, as a doc has it for one of its own.
  revisit(one, cx) {
    const asked = !one.doc && this.answers().groups.flatMap((group) => group.asks.map((ask) => ({ group, ask }))).find(({ ask }) => ask.options.length && isAsk(one, ask));
    if (asked) { this.answering.opened = idOf(asked.group, asked.ask); this.reveal = rowOf(asked.group, asked.ask); localStorage.setItem(FOLDED, "false"); this.cards.reset(); return cx.notify(); }
    this.leave(cx, () => cx.spawn(async () => (one.doc && await this.onDocsPage(slash(one.doc)) ? openDoc(slash(one.doc), one) : run(`tc-docs.activity=${one.entry}`))));
  }

  // The questions you answered lately, whatever else waits. One that's still in the list, on its way out or open to be
  // changed, isn't here yet.
  decided({ shown }) {
    if (loading()) return [];
    const asks = [...shown.flatMap((group) => group.asks), ...this.leaves.map(({ ask }) => ask).filter(Boolean)];
    return this.lately.filter((one) => !asks.some((ask) => isAsk(one, ask)));
  }

  // What Inbox says beside its name instead of a count: { kind, says, or, go }, where `or` has shorter
  // words for a narrow sidebar.
  //   agent     one agent stopped on a prompt, with what it asks, and nothing else open
  //   clear     nothing is asked of you anywhere, not even by an older doc
  //   unknown   a board this sidebar can't read may be asking, so it isn't called clear
  // Null while Herdr starts, and with older docs, which have a line of their own. A machine that's
  // offline doesn't count, or one that stays off would hide the answer for good.
  quiet({ open, older, only }) {
    if (only) return { kind: "agent", app: only.app, says: only.says ? `${only.name}: ${only.says}` : `${only.name} needs you`, or: [`${only.name} needs you`, "1 needs you"], go: only.address };
    if (open > 0 || loading()) return null;
    const all = terminals();
    if (older > 0 || this.board === undefined || machines().some((m) => m.layout === "loading")) return null;
    const hq = hqTerminal(), asked = this.questions.length;
    if (!hq && this.board && asked > 0) return { kind: "unknown", says: `HQ closed with ${count(asked, "question")} open` };
    if (!this.board || this.board.unreadable || (hq && !this.board.found) || all.some((k) => isHq(k) && k.address !== hq?.address)) return { kind: "unknown", says: "Couldn't read HQ's questions" };
    return { kind: "clear", says: CLEAR, or: ["All clear"] };
  }

  // The same for the Home page (shared/home-data.js), which has a card for each. Null until HQ's board was read.
  forHome() {
    if (loading() || this.board === undefined) return null;
    this.sessions = this.agents(); // Home can ask before this has drawn.
    const answers = this.answers(), { stopped, only, waiting, docs, open, older } = answers, titles = new Map([...(shared(DOC_QUESTIONS) ?? []), ...(shared(NEEDS_DOCS) ?? [])].map((doc) => [doc.path, doc.title]));
    const quiet = this.quiet(answers);
    // What was dealt with, so Home can tell one of those from one that was taken back.
    const { groups } = answers, needing = new Set([only, ...stopped].filter(Boolean).map(({ address }) => address)), went = [...this.sessions.filter(({ address }) => !needing.has(address)).map(({ address }) => `agent ${address}`), ...groups.flatMap((group) => group.asks).filter((ask) => !waiting.includes(ask)).map(homeId)];
    return {
      open, older, went, quiet: quiet && quiet.kind !== "agent" ? { kind: quiet.kind, says: quiet.says } : null,
      items: [
        ...[only, ...stopped].filter(Boolean).map(({ address, name, says, app }) => ({ id: `agent ${address}`, kind: "agent", title: says || `${name} needs you`, from: name, address, ...this.ran({ app, address }) })),
        ...waiting.map((ask) => ({ id: homeId(ask), kind: "question", number: ask.id ?? null, title: ask.title, from: ask.who || null, ...this.ran(this.owner(ask.path, ask.who)), doc: titles.get(ask.path) ?? null, path: ask.path ?? null, question: ask.path ? String(ask.id ?? ask.key) : null, address: hqTerminal()?.address ?? null, onBoard: Boolean(ask.boardKey), asks: ask.key ?? null, ...recommends(ask) })),
        ...docs.map((doc) => ({ id: `doc ${doc.path}`, kind: "doc", title: doc.ask.replaceAll("`", ""), from: null, doc: doc.title, at: doc.at, path: doc.path })),
      ],
    };
  }

  // The harness a session runs in, as another mod can draw its icon.
  ran({ app, address }) { return { app: app?.icon ? { name: app.name, icon: app.icon, tint: Boolean(app.tint) } : null, runs: Boolean(address) }; }

  // ---- how tall it is

  // What its rows need, up to half of what it and the agents list share, so neither ever pushes the
  // other out: past that its rows scroll, and the Send button stays in sight under them.
  // Decided's heading comes out of that half, open or not, so it holds still as it's pressed. What it opens has the rest of
  // two thirds, since you asked to see it and it closes by itself.
  // Its own and Decided's most: { own, past }, and whether its rows run past that.
  most() {
    const past = this.past.rows ? PAST_PX : 0, waits = HEAD_PX + this.tall() + END_PX, both = this.split.below(), half = Math.floor(both / 2);
    // Until the column has a size, only the heading is sure to fit.
    const own = Math.max(HEAD_PX + 1, half - past);
    this.capped = waits > own;
    const taken = Math.min(waits, own);
    return { own, past: Math.max(PAST_PX, Math.floor(this.pastOpen() ? (both * 2) / 3 : half) - taken) };
  }
  // It has that room until it has closed.
  pastOpen() { return this.past.open || Boolean(this.motion?.folds.has(PAST)); }
  // How tall it ends up, which Spaces makes way for.
  need() { return this.narrow ? RAIL_PX : Math.ceil(HEAD_PX + this.tall() + END_PX + (this.past.rows ? PAST_PX + this.tall(this.past.laid) : 0)); }
  // Only once what folds has, or Spaces would jump under it. The draw a fold ends with asks again.
  needs(cx) { if (this.persist && !this.folding() && this.split.inbox !== this.need()) this.fitSoon(cx); }
  folding() { return Boolean(this.motion?.folds.has(ALL) || this.motion?.folds.has(PAST)); }
  // After rows changed size, once for all that did in one draw. Only what that divides is drawn again.
  fitSoon(cx) {
    if (this.fitting) return;
    this.fitting = true;
    cx.timer.after(0, (cx) => {
      this.fitting = false;
      const spaces = this.split.spacesMost(), was = this.fits;
      if (!this.folding()) this.split.inbox = this.need();
      this.fits = JSON.stringify([this.most(), this.capped]);
      if (this.split.spacesMost() !== spaces) this.told(cx); else if (this.fits !== was) cx.notify();
    });
  }
  // Each row is drawn through here, which notes what it is and how tall it comes out. Herdr says a size
  // only when it changes, by the element's own id, so `id` has to change exactly when that one does: a
  // question HQ reworded, noted under its words, had no height and was cut off after its first line.
  lay(id, el, { margin = 0, group = null, past = false } = {}) {
    this.laid.push({ id, margin, group, past });
    const { heights } = this;
    return el.on_size_change((size, cx) => { heights.set(id, size.height / (settings().zoom ?? 1)); this.fitSoon(cx); this.moved(cx); });
  }

  // Whether a group has its Send line: from when one of its questions is opened, so a pick moves nothing.
  sends(group) {
    const { answering } = this, { carded } = answering;
    // A card you answer in has its own, and the list doesn't move under it, nor under what you go to press next (`late`).
    const mine = new Set([...this.late, ...(carded && !this.asking?.sends ? [carded] : [])].filter((id) => id.startsWith(`${group.id}|`))), inCard = mine.size > 0;
    return Boolean(this.openIn(group)) || answering.waiting(group).some((ask) => !mine.has(idOf(group, ask))) || (!inCard && (answering.sending(group) || answering.failed?.group === group.id));
  }
  openIn(group) { return group.asks.find((ask) => ask.options.length && this.answering.opened === idOf(group, ask)); }

  // The group whose Send line is past the edge. With picks for two sessions, the one whose question is open.
  below({ capped, room, scroll } = this) {
    if (!capped || !room) return null;
    const { answering } = this, waits = (group) => this.sends(group);
    // A pixel of give, since sizes come back rounded at a zoom like 110%.
    const end = scroll.offset().y + room + 1;
    let at = 0;
    const placed = this.laid.map((row) => ({ ...row, end: (at += (this.heights.get(row.id) ?? ROW) + row.margin) }));
    const bars = placed.filter((row) => row.group && waits(row.group) && row.end > end);
    return (bars.find(({ group }) => answering.opened?.startsWith(`${group.id}|`)) ?? bars[0])?.group ?? null;
  }
  // Redraws only when what is kept at the bottom edge changes, not on every wheel step. Folded, only its card keeps anything.
  moved(cx) { if (this.narrow ? this.card.open && this.below(this.sized())?.id !== this.kept : this.below()?.id !== this.kept) cx.notify(); }

  // The card, with whether its rows are past its room by how tall they are now.
  sized() { return Object.assign(this.card, { capped: this.tall() > this.card.room }); }
  tall(laid = this.laid) { return laid.reduce((sum, row) => sum + row.margin + (this.heights.get(row.id) ?? ROW), 0); }

  // Scrolls to the question just opened: to its end and then back to its start, so one taller than
  // the list starts at its top.
  scrollTo(cx, scroll = this.scroll) {
    const at = this.laid.findIndex((row) => row.id === this.reveal);
    this.reveal = null;
    if (at < 0) return;
    scroll.scroll_to_item(at);
    // A request runs after layout, and only the last one made before it.
    cx.timer.after(50, (cx) => { scroll.scroll_to_item(at); cx.notify(); });
  }

  // The pointer came onto it, or went.
  pointed(over, cx, part = "list") {
    if (over) this.on.add(part); else this.on.delete(part);
    if (over && part === "card") this.cardAt = Date.now();
    if (this.over) this.split.still.moves("inbox"); else this.split.still.leaves("inbox", cx);
  }
  get over() { return this.on.size > 0; }
  // The rows as they were when the pointer came on, each saying what's so now. A new one waits, unless you opened it, and
  // one that went without being dealt with stays, as `gone`. What was dealt with goes its own way, with its check (motion.js).
  asHeld(items) {
    const held = this.split.still.of("inbox");
    if (!held) return items;
    const now = new Map(items.map((item) => [item.key, item])), here = new Set(held.map(({ key }) => key));
    const kept = held.map((item) => now.get(item.key) ?? (this.isSettled(item) ? null : { ...item, gone: true })).filter(Boolean), opened = items.filter(({ key, group, ask }) => ask && !here.has(key) && this.answering.opened === idOf(group, ask));
    return [...kept.filter(({ doc }) => !doc), ...opened, ...kept.filter(({ doc }) => doc)];
  }

  // ---- drawing

  // What waits is worked out once for all of a draw, since that was half the time one took.
  render(t, narrow, width, cx) {
    this.asOf = null; // A draw Herdr cut off left its own.
    this.asOf = { at: Date.now(), answers: this.answers() };
    try { return this.part(t, narrow, width, cx); } finally { this.asOf = null; }
  }
  part(t, narrow, width, cx) {
    this.narrow = narrow; this.motion = motionOf(t);
    if (this.answering.settle(this.answers().groups)) this.asOf = null; // What's open changed with it.
    this.cardLeft(narrow, cx);
    const part = v_flex().id("sheet-inbox-part").w_full().text_size(TEXT).on_hover((over, cx) => this.pointed(over, cx)).on_mouse_move(() => { this.moving = Date.now(); this.split.still.moves("inbox"); }).child(this.release());
    if (narrow) this.needs(cx);
    if (narrow) return part.h(RAIL_PX).border_b(1).border_color(t.border).child(this.rail(t, cx));
    if (this.card.open) this.shut();
    motionOf(t)?.forget(CARD_LIST);
    const rows = this.rows(t, width, false, cx);
    if (this.reveal) this.scrollTo(cx);
    const past = this.pastRows(t, width);
    const most = this.most(); // How the two divide it.
    this.needs(cx);
    this.fits = JSON.stringify([most, this.capped]);
    const group = this.below();
    this.kept = group?.id;
    return part.min_h(TINT).border_b(1).border_color(t.border).child(this.rule(t)).child(this.heading(t, width))
      .child(v_flex().id("inbox-room").w_full().min_h(0).max_h(most.own - HEAD_PX - 1).on_size_change((size, cx) => { this.room = size.height / (settings().zoom ?? 1); this.moved(cx); })
        .child(v_flex().relative().w_full().min_h(0)
          .child(v_flex().id("inbox-list").w_full().min_h(0).px(8).pb(END_PX - 1).overflow_y_scroll().track_scroll(this.scroll).on_scroll_wheel((_e, cx) => afterScroll(cx, (cx) => this.moved(cx))).children(motionOf(t)?.spread(ALL, !this.folded(), () => rows) ?? rows))
          .children(scrollBar(t, "inbox-list", this.scroll)))
        .when(Boolean(group), (el) => el.child(this.sendBar(t, group, width - SIDES_PX - INDENT_PX, true).px(16).pt(6).border_t(1).border_color(t.border))))
      .when(Boolean(past), (el) => el.child(v_flex().id("decided-part").w_full().max_h(most.past).when(!this.split.own, (e) => e.flex_none()).min_h(PAST_PX).overflow_hidden().child(this.pastRule(t)).child(this.pastHeading(t, width).mx(8).mt(HEADING_TOP).mb(HEADING_BOTTOM))
        .child(v_flex().relative().w_full().min_h(0)
          .child(v_flex().id("decided-list").w_full().min_h(0).px(8).pb(END_PX - 1).overflow_y_scroll().track_scroll(this.past.scroll).children(motionOf(t)?.folded(PAST, this.past.open, () => past) ?? past))
          .children(scrollBar(t, "decided-list", this.past.scroll)))));
  }
  // Decided's rows, none while it's closed, or null with nothing in it.
  pastRows(t, width) {
    const { laid } = this, { lately, open } = this.past;
    this.laid = [];
    const rows = lately.length ? open || motionOf(t)?.folds.has(PAST) ? this.decisions(t, lately, width) : [] : null;
    Object.assign(this.past, { rows, laid: this.laid });
    this.laid = laid;
    return rows;
  }
  // The line Spaces and Agents have over them too.
  pastRule(t) { return div().id("rule-decided").flex_none().h(1).bg(t.border); }
  // Today's, since the list ends at the last few and its own count would never change.
  pastHeading(t, width, inCard = false) {
    const today = dayOf(Date.now()), { card } = this, open = inCard ? card.look : this.looking();
    const flip = (cx) => { if (inCard) card.look = !open; else { this.look = open ? null : ""; this.past.scroll = ScrollHandle.new(); motionOf(t)?.fold(PAST, !open, cx); } this.cards.reset(); cx.notify(); };
    return dayHeading(t, "decided", DECIDED, { today: this.answered.filter(({ at }) => dayOf(at) === today).length, width, closed: !open, onClick: flip, all: (cx) => this.leave(cx, () => run("tc-docs.activity=decided")) });
  }

  // The folded sidebar's: how many wait on you, which opens them beside it to answer there, or a check once nothing
  // does, which opens what you decided lately, or with none of that unfolds the sidebar.
  rail(t, cx) {
    const answers = this.answers(), names = [...[answers.only, ...answers.stopped].filter(Boolean).map((k) => `${k.name} needs you`), ...answers.waiting.map((ask) => ask.title), ...answers.docs.map((doc) => doc.title)];
    const { card } = this, clear = this.quiet(answers)?.kind === "clear", lately = this.decided(answers).length > 0, big = (n) => div().text_size(16).font_semibold().text_color(t.needs_count).child(figures(n, 16));
    motionOf(t)?.forget(LIST);
    // It stays until the last one has shown its check and gone, and while the pointer holds one that was taken back.
    let rows = card.open ? this.rows(t, CARD_AS, true, cx) : null;
    if (card.open && !names.length && !(card.look && lately) && !this.leaves.length && !this.split.still.of("inbox")?.length) this.shut();
    if (!card.open) { this.reveal = rows = null; this.leaves = []; this.bars.clear(); motionOf(t)?.forget(CARD_LIST); this.split.still.drew("inbox", null); }
    const cell = names.length ? railCell(t, "answer-count", card.open ? "" : `${TITLE}: ${firstFew(names)}`, big(names.length)).when(card.open, (el) => el.bg(`${needsHue(t, true)}33`))
      : clear || card.open ? railCell(t, "answer-clear", card.open ? "" : "Inbox: nothing needs you", svg(CHECK).size(16).text_color(clear ? t.finished : t.muted)).when(!card.open && !lately, (el) => el.on_click(() => unfold())) : null;
    return v_flex().items_center().child(this.rule(t, RAIL_ROOM).w_full()).child(h_flex().h(RAIL_ROOM).items_center().children(!cell ? [] : names.length || lately || card.open
      ? [Popover.new("answer-card").anchor("top_left").open(card.open).track_focus(card.handle).on_open_change((open, cx) => this.showCard(open, cx)).trigger(cell).when(card.open, (el) => el.content(this.answerCard(t, rows, cx)))]
      : [cell]));
  }

  showCard(open, cx) {
    const { card, answering } = this;
    if (!open) this.shut();
    else {
      const now = this.answers();
      // What you decided is what it's opened for with nothing waiting.
      Object.assign(card, { open, up: false, held: false, look: !now.open });
      cx.timer.after(NEXT, (cx) => { card.up = true; cx.notify(); });
      // The first question left is open from the start, since answering it is what the card is for.
      const { groups } = this.answers(), left = new Map(groups.flatMap((group) => group.asks.filter((ask) => ask.options.length && !answering.answer(ask).sent).map((ask) => [idOf(group, ask), rowOf(group, ask)])));
      if (left.size && !left.has(answering.opened)) card.first = answering.opened = [...left.keys()][0];
      this.reveal = left.get(answering.opened) ?? null; // The list is where it was scrolled to last time.
    }
    cx.notify();
  }
  // The question it opened by itself closes with it, or the open sidebar would show one you never opened.
  shut() {
    const { card, answering } = this;
    if (card.first && answering.opened === card.first) answering.opened = null;
    Object.assign(card, { open: false, up: true, first: null });
  }
  // From the part's timer, as an open menu is (shared/menu.js): one that lost the keyboard was left behind, like by a
  // switch to another tab.
  closeIfLeft(cx) {
    this.tidy(cx);
    // The card takes the pointer from the list, which holds still all the same: the card is beside its row and would move with it.
    // For a pointer only lying there it lets go after a while.
    if (this.on.has("card") && window()?.active && (this.asking || Date.now() - this.cardAt < READ_MS)) this.split.still.moves("inbox");
    if (this.asking && (this.asking.from !== tabNow() || this.cards.unused)) this.cardDone(cx);
    const { card } = this;
    if (!card.open) return;
    if (card.handle.is_focused()) card.held = true;
    else if (card.held) this.showCard(false, cx);
  }
  // Goes to what a row is about, which its card or the folded sidebar's would cover.
  leave(cx, go) { this.cards.hide(cx); go(); if (this.card.open) this.showCard(false, cx); }

  answerCard(t, rows, cx) {
    const { card } = this, most = cardRoom(this.split) - ROW - 2 * CARD_PAD;
    Object.assign(card, { room: most, scroll: card.rows.scroll });
    if (this.reveal) this.scrollTo(cx, card.scroll);
    // Under a long list, as the open sidebar keeps it.
    const group = this.below(this.sized());
    this.kept = group?.id;
    return besideCard(t, pop(v_flex(), card.up, { left: -6 }).id("answer-card-inside").track_focus(card.handle).on_hover((over, cx) => this.pointed(over, cx)).on_mouse_move(() => { this.moving = Date.now(); this.split.still.moves("inbox"); }), RAIL_H)
      .child(this.heading(t, CARD_AS, true)).child(card.rows.draw(t, "answer-card-list", most - (group ? KEPT_PX : 0), rows, (cx) => this.moved(cx)))
      .when(Boolean(group), (el) => el.child(this.sendBar(t, group, CARD_AS - SIDES_PX - INDENT_PX, true).pt(6).pb(8 + FLOAT_ENDS).border_t(1).border_color(t.border)));
  }

  folded() { return listed(this.answers()) && localStorage.getItem(FOLDED) === "true"; }

  // `all` is for the card, which has no folding.
  rows(t, width, all = false, cx = null) {
    this.laid = [];
    this.heights = all ? this.card.heights : this.sizes; // The card's rows wrap at its own width.
    // This computer's first, then the newest, so a name two sessions share goes to the likelier one.
    this.sessions = this.agents();
    const list = all ? CARD_LIST : LIST, motion = motionOf(t);
    const answers = this.answers();
    if (!all && this.folded() && !motion?.folds.has(ALL)) { this.leaves = []; this.bars.clear(); motion?.forget(list); this.lead = ICON + 2; this.keepPast(answers, this.looking()); this.split.still.drew("inbox", null); this.inSight = new Set(); return []; }
    const { stopped: many, only, shown, docs, older } = answers, stopped = all && only ? [only] : many; // The card's heading has no words of its own to press.
    const items = this.asHeld([...stopped.map((agent) => ({ key: `stopped ${agent.address}`, agent })), ...shown.flatMap((group) => group.asks.map((ask) => ({ key: rowOf(group, ask), group, ask }))), ...docs.map((doc) => ({ key: `doc ${doc.path}`, doc }))]);
    this.split.still.drew("inbox", items);
    this.inSight = new Set(items.map(({ key }) => key));
    const isGone = new Set(), asked = (group) => (isGone.size ? { ...group, asks: group.asks.filter((ask) => !isGone.has(rowOf(group, ask))) } : group);
    // What you answered closes up under a pointer once it rests, whether that's on it or on the button that sent it. Anything
    // else that was dealt with shows its check in place until the list lets go, and so does that with the pointer on the agents.
    const held = ({ ask }) => (ask && this.over ? this.moving + AIMS - Date.now() : this.split.still.of("inbox") ? Infinity : 0), drawn = motion ? motion.leaving(list, items, cx, { done: (item) => this.isSettled(item), held }) : items.map((item) => ({ item, open: true, done: false }));
    for (const { item } of drawn) if (item.gone) isGone.add(item.key);
    const before = new Set(this.leaves.map(({ key }) => key));
    this.leaves = drawn.filter(({ going }) => going).map(({ item }) => item);
    for (const item of this.leaves) if (!before.has(item.key)) this.left(item, motion, cx);
    // The widest number sets where every row's words start.
    this.lead = Math.max(ICON + 2, ...drawn.map(({ item }) => idBesideIcons(item.ask?.id ?? (item.doc && idsOf(item.doc)[0]))));
    this.keepPast(answers, all ? this.card.look : this.looking());
    const { lately, open: looks } = this.past, groups = new Map(shown.map((group) => [group.id, group]));
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX, firstDoc = drawn.findIndex(({ item }) => item.doc);
    const row = (id, el, more) => el && this.lay(id, el, more);
    // In a fold of its own, so it's one thing from before it leaves until it has. Its measured height has the space above it then.
    const folds = (id, open, draw, more = {}) => (motion ? motion.folded(`${list}-${id}`, open, () => [draw()]).map((el) => this.lay(id, el, { ...more, margin: 0 })) : [row(id, draw(), more)]);
    const isLast = (i) => drawn[i].item.group && drawn.slice(i + 1).every(({ item }) => item.group?.id !== drawn[i].item.group.id);
    return [
      ...drawn.flatMap(({ item, open, done }, i) => {
        const { agent, group, ask, doc } = item, apart = i === firstDoc && i > 0;
        const el = folds(item.key, open, () => (agent ? this.stoppedRow(t, agent, done) : ask ? this.question(t, group, ask, room, done && item.answer, item.gone) : this.doc(t, doc, now, apart, room - this.lead + ICON + 2, done)), { margin: apart ? APART : 0 });
        return isLast(i) ? [...el, ...this.bar(t, list, groups.get(group.id) ?? asked(group), room, motion, Boolean(this.split.still.of("inbox")) && drawn.some(({ item: one }) => one.gone && one.group?.id === group.id))] : el;
      }),
      ...(older ? [row("older", this.older(t, older))] : []),
      // In the card it goes on under what waits, in one list.
      ...(all && lately.length ? [this.pastRule(t).mx(-CARD_PAD).mt(8), this.pastHeading(t, width, true).mt(HEADING_TOP).mb(HEADING_BOTTOM)].map((el, i) => this.lay(`decided-${i}`, el, { margin: i ? HEADING_TOP + HEADING_BOTTOM : 8, past: true })) : []),
      ...(all && looks ? this.decisions(t, lately, width) : []),
    ];
  }
  // What Decided has for this draw.
  keepPast(answers, open) { Object.assign(this.past, { lately: this.decided(answers), open }); }
  // Its numbers have a column of their own, or a wider one there would push what waits aside as it opens.
  decisions(t, lately, width) {
    const { lead } = this;
    this.lead = Math.max(ICON + 2, ...lately.map((one) => idBesideIcons(one.id)));
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX - (this.lead - ICON - 2);
    const rows = lately.map((one, i) => { const above = lately[i - 1], along = Boolean(above) && one.entry === above.entry && one.doc === above.doc, apart = Boolean(above) && !along ? SENT_APART : 0; return this.lay(`decided ${one.row}`, this.decision(t, one, now, room, along).mt(apart), { margin: apart, past: true }); });
    this.lead = lead;
    return rows;
  }
  // A group's Send line, which closes up as what it sent leaves, and otherwise is there or not. `keep` is while a question of
  // it that was taken back keeps its place: the line's room stays with it, and they close up together.
  bar(t, list, group, room, motion, keep = false) {
    const id = `send ${group.id}`, el = this.sendBar(t, group, room), name = `${list}-${id}`;
    if (!el && keep && this.bars.has(name)) return [this.lay(id, div().id(`${name}-room`).flex_none().h(motion?.sizes.get(name) ?? ROW))];
    // It closes in one move with the choices over it, so both get ready while the answer is on its way.
    // Nothing here leaves when Docs sent something else to the same session, so then it only goes.
    if (el && this.answering.sending(group)) motion?.ready(name); else if (el) motion?.folds.delete(name); else motion?.stays(name);
    if (el) this.bars.add(name); else this.bars.delete(name);
    if (el || !motion?.folds.has(name)) return el ? (motion ? motion.folded(name, true, () => [el]) : [el]).map((one) => this.lay(id, one, { group })) : [];
    // What it was for can also have been taken back, and then nothing says it went.
    const went = this.leaves.find(({ group: from, answer }) => from?.id === group.id && answer?.sent);
    return motion.folded(name, false, () => [went ? this.sendBar(t, went.group, room, false, true) : div().h(motion.sizes.get(name) ?? ROW)]).map((one) => this.lay(id, one));
  }
  // Whether something that left the list was dealt with, rather than taken back or put elsewhere in it.
  isSettled({ agent, ask, doc }) {
    if (agent) return this.sessions.some(({ address }) => address === agent.address) && !needingYou(listedAgents(terminals()), terminals()).includes(agent.address);
    return ask ? Boolean(this.answering.answer(ask).sent) : isDealtWith(doc.path, shared(NEEDS_DOCS), shared(DOC_LIST));
  }
  // As a row starts to leave: what was sent is kept with it, since the board can drop the question while it's still in sight,
  // and its choices and the button under it close with it.
  left(item, motion, cx) {
    const { group, ask } = item, name = item.agent ? `stopped-${item.agent.address}` : ask ? `question-${nameOfAsk(group, ask)}` : `needs-${item.doc.path}`;
    if (this.cards.on === name && !this.cards.ending) this.cards.reset(); // Its card would say it still waits. One you answered in fades.
    if (!ask) return;
    // One that was taken back isn't in what its group asks now.
    const now = item.gone ? this.answers().groups.find(({ id }) => id === group.id) : group;
    item.answer = { ...this.answering.answer(ask) };
    if (this.drawnOpen === idOf(group, ask)) motion.fold(`choices-${name}`, false, cx);
    // Once for all that left together, and only one that was there.
    const bar = `${this.narrow ? CARD_LIST : LIST}-send ${group.id}`;
    if (!(now && this.sends(now)) && this.bars.delete(bar)) motion.fold(bar, false, cx);
  }
  looking() { return this.look !== null; }
  // What you last answered is worth a look, not that much of the sidebar for good. So it closes by itself once you've gone to
  // another tab or session and the pointer is off it. While you read it the pointer is on it or its card, which stays up
  // while the pointer crosses to it, or you're still where you opened it.
  tidy(cx) {
    if (this.look === null) return;
    this.look ||= place();
    if (!(this.over || this.split.still.held || this.cards.warm || this.look === place())) { this.look = null; this.motion?.fold(PAST, false, cx); cx.notify(); }
  }

  // The line over it carries a tint down behind its heading, so it stands apart from the parts
  // under it: red while something needs you, green when all is clear, and none while neither is known. `under` is how far down.
  rule(t, under = this.laid.length ? HEAD_PX : TINT) {
    const answers = this.answers(), kind = this.quiet(answers)?.kind, needs = answers.open > 0;
    const line = div().id("rule-answer").flex_none().h(1).bg(t.border);
    return needs || kind === "clear" ? line.relative().child(wash(needsHue(t, needs), under, TINT_STRENGTH)) : line;
  }

  // In the card it only names it, with no fold.
  heading(t, width, inCard = false) {
    const answers = this.answers(), { groups, open } = answers, quiet = inCard && answers.only ? null : this.quiet(answers), closed = !inCard && this.folded();
    const dot = quiet ? quiet.kind === "agent" : open > 0, room = width - SIDES_PX - (dot ? DOT_PX : 0);
    const fold = listed(answers) ? (cx) => { localStorage.setItem(FOLDED, String(!closed)); motionOf(t)?.fold(ALL, closed, cx, this.tall()); cx.notify(); } : null;
    // A step darker than the others, since its tint takes the quiet gray under 4.5:1 in light. The tint and the one dot say
    // that something needs you, so the rows under it are in ordinary colors.
    const el = heading(t, "answer", TITLE, { label: t.muted, count: quiet ? 0 : open, color: t.foreground, dot, closed: fold && !inCard ? closed : null, onClick: inCard ? null : fold ?? (quiet?.go ? () => goTo(quiet.go) : null), extra: quiet && this.quietLine(t, quiet, room), end: [closed ? null : this.recommendAll(t, groups, open, room)] });
    return inCard ? el : el.mx(8).mt(HEADING_TOP).mb(HEADING_BOTTOM);
  }

  // In the count's place, shorter on a narrow sidebar.
  quietLine(t, { kind, says, or = [], go, app }, wide) {
    const clear = kind === "clear", room = wide - GAP - (clear ? ICON + 4 : app?.icon ? APP_PX : 0);
    const words = [says, ...or].find((some) => !twoLines(`${TITLE} ${some}`, TEXT, room).rest) ?? or.at(-1) ?? says, fits = words === says;
    return h_flex().id("inbox-quiet").min_w(0).gap(4).items_center().font_normal().when(!fits, (el) => el.map(tipOn(t, "inbox-quiet", says)))
      // It goes to the agent even where a click on the rest of the heading folds the rows.
      .when(Boolean(go), (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); goTo(go); }))
      .when(clear, (el) => el.child(svg(CHECK).size(ICON).flex_none().text_color(t.finished)))
      .children(harnessIcon(t, "inbox-quiet", app, true))
      .child(div().min_w(0).truncate().text_color(clear || kind === "agent" ? t.muted : t.dim).child(words));
  }

  // One you answered: its question, then its choices, what you picked behind a check. A click opens its doc at that
  // question, or its entry in Activity when it was asked in no doc. Resting on it shows all of it,
  // which in the folded sidebar's card is a tooltip on the words that are cut.
  // `along` is one sent together with the one above, which has said when and from where for both.
  decision(t, one, now, room, along) {
    const { row: key, id, title, doc } = one, timed = room >= TIME_FROM && !along, time = day(one.at, { now }), faint = lookOf(t).faint, at = { wide: this.lead, high: LINE_PX, gap: 6 };
    const { first, rest } = titleLines(title, room, (doc ? ICON + GAP : 0) + (timed ? textPx(time, TEXT) + GAP : 0));
    const cut = (words) => this.card.open && textPx(words, TEXT) > (room - letterPx() - at.gap) * MEDIUM, told = (words) => line(words).when(cut(words), (el) => el.id(`decided-${key}-${words}`).map(tipOn(t, `decided-${key}-${words}`, words)));
    const row = v_flex().id(`decided-${key}`).px(8).py(6).rounded(lookOf(t).corner).cursor_pointer().map(lights(t, `decided-${key}`)).on_click((_e, cx) => this.revisit(one, cx))
      .child(h_flex().mb(2).gap(6).items_start().child(number(t, id ?? "?", faint).w(this.lead))
        // The button and the time end the first line, and the second has their room too.
        .child(v_flex().flex_1().min_w(0).text_color(t.muted).child(h_flex().gap(8).child(line(first).flex_1().min_w(0)).child(h_flex().h(LINE_PX).gap(GAP).flex_none().items_center().text_color(faint)
            .children(doc ? [this.docButton(t, `decided-open-${key}`, "Open its doc at this question", (cx) => this.revisit(one, cx))] : []).children(timed ? [line(time)] : [])))
          .when(Boolean(rest), (el) => el.child(line(rest)))))
      .children(choiceRows(t, one, at, told));
    const owner = this.owner(doc && slash(doc), one.by, null), card = () => answeredCard(t, one, { owner, doc: this.docTitle(doc && slash(doc)), when: `Answered ${day(one.at, { now, within: true })}` });
    return div().id(`decided-row-${key}`).flex_none().child(this.card.open ? row : this.cards.card(`decided-${key}`, t, row, card, { beside: true }));
  }

  // What "g" is in chat: it picks the recommended choice wherever there's no answer yet, and each
  // group's button then names what goes out. In the heading, whose right side is free.
  // Not for one that waits out of sight until the pointer goes, which would be answered unread.
  recommendAll(t, groups, open, room) {
    const left = groups.filter((group) => !this.answering.sending(group)).map((group) => [group, this.answering.leftToRecommend(group).filter((ask) => this.inSight.has(rowOf(group, ask)))]).filter(([, asks]) => asks.length), asks = left.flatMap(([, some]) => some);
    if (!asks.length) return null;
    const fits = (label) => !twoLines(`${TITLE} ${open} ${label}`, TEXT, room - 2 * GAP - ARROW_PX).rest;
    const label = (asks.length > 1 ? ["Use all recommended", "Use recommended"] : ["Use recommended"]).find(fits) ?? (asks.length > 1 ? "Use all" : "Use pick");
    const picks = asks.map((ask) => `${ask.id ?? ""}${shownLetter(ask.options.find((o) => o.recommended).letter)}`).join(" ");
    return h_flex().id("recommend-all").h(ROW - 4).px(6).mx(-6).flex_none().items_center().rounded(lookOf(t).corner).cursor_pointer().font_normal().text_color(t.muted)
      .map(lights(t, "recommend-all", { color: t.selected })).hover((s) => s.text_color(t.foreground)).map(tipOn(t, "recommend-all", `Pick ${picks}. Nothing goes out until you press Send.`))
      .on_click((_e, cx) => { cx.stop_propagation(); this.late.clear(); for (const [group, some] of left) this.answering.recommend(group, some); cx.notify(); }).child(label);
  }

  // Opens in place to its choices, one question at a time. One whose choices can't be read opens
  // its doc, or goes to HQ, where the answer is typed.
  // What a row starts with: its number or an icon, in one column, which gives way to a check once it's dealt with.
  start(t, name, el, done) {
    return h_flex().relative().w(this.lead).h(LINE_PX).flex_none().items_center().child(div().id(`start-${name}`).opacity(done ? 0 : 1).transition("opacity", PICK).child(el))
      .child(h_flex().absolute().top(0).left(0).h(LINE_PX).items_center().child(checkOver(t, `went-${name}`, null, done)));
  }
  // An agent stopped on a prompt, with what it asks. Its answer goes in its own terminal.
  stoppedRow(t, { address, name, says, app }, done = false) {
    const goal = goalOf(this.sessions.find((k) => k.address === address));
    const row = h_flex().id(`stopped-${address}`).px(8).py(6).gap(6).flex_none().items_start().rounded(lookOf(t).corner).cursor_pointer()
      .map(lights(t, `stopped-${address}`)).when(this.card.open, (el) => el.map(tipOn(t, `stopped-${address}`, `${says ? `${says} ` : ""}Go to ${name}`))).on_click((_e, cx) => this.leave(cx, () => goTo(address)))
      .child(this.start(t, `stopped-${address}`, svg("mods/tc-docs/message-square.svg").size(ICON).text_color(t.muted), done))
      .child(v_flex().flex_1().min_w(0).child(h_flex().gap(NAME_GAP).items_center().children(harnessIcon(t, `stopped-${address}`, app, true)).child(line(name).min_w(0))
          .when(Boolean(goal), (el) => el.child(line(`· ${goal}`).flex_1().min_w(0).text_color(lookOf(t).faint)))).child(line(says ?? "Needs you").mt(2).text_color(t.muted)));
    // The agents list knows its work (home.js), and until it has said so its card has what Herdr says of it.
    const facts = () => ({ address, name, app, state: "blocked", ...shared(STOPPED)?.find((one) => one.address === address), says });
    return this.card.open ? row : this.cards.card(`stopped-${address}`, t, row, () => agentCard(t, cardFacts(t, facts())), { beside: true });
  }

  agents() { return terminals().filter((k) => k.state === "live" && k.program?.agent).sort((a, b) => isRemote(a) - isRemote(b) || (b.created_ms ?? 0) - (a.created_ms ?? 0)); }
  // Whose a row is, as { name, address, app }, so it carries the name that chat and the agents list use: the
  // session that asked, else a live one that calls the doc its plan, else the doc's own task folder.
  // Only a live session has an address to go to, and `app` is its harness, which the activity log knows of a closed one.
  owner(path, who, address) {
    const its = ownerOf(path, who, address, this.sessions, userHome());
    // One that has closed was still for what it was for, and its rows would get shorter as it went.
    if (its.address) this.goals.set(its.name, goalOf(this.sessions.find((k) => k.address === its.address)));
    return { ...its, app: its.app ?? this.apps.names.get(its.name.toLowerCase()) ?? null, goal: this.goals.get(its.name) ?? "" };
  }

  // The one line under a row's title: whose it is, then what it says. A click on the name goes to the session. `color` is the
  // words', and the name is always quieter or the same, and takes no more than half where the words need the rest.
  says(t, id, { name, address, app }, words, room, { color = t.muted } = {}) {
    const icon = name ? harnessIcon(t, `owner-${id}`, app, Boolean(address)) : [];
    const most = Math.round(Math.max(room / 2, room - (icon.length ? ICON + NAME_GAP : 0) - textPx(`${words ?? ""}\u00a0· `, TEXT) - 4));
    const label = name && div().id(`owner-${id}`).min_w(0).truncate().when(Boolean(words), (el) => el.max_w(most)).text_color(lookOf(t).faint).child(name).map(tipOn(t, `owner-${id}`, address ? `Go to ${name}` : name))
      .when(Boolean(address), (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); this.leave(cx, () => goTo(address)); }));
    return h_flex().id(`says-${id}`).mt(2).h(LINE_PX).line_height(`${LINE_PX}px`).text_color(color).children(icon.map((el) => el.mr(NAME_GAP))).when(Boolean(label), (el) => el.child(label))
      .when(Boolean(label && words), (el) => el.child(div().flex_none().whitespace_nowrap().text_color(lookOf(t).faint).child("\u00a0· ")))
      .when(Boolean(words), (el) => el.child(div().flex_1().min_w(0).truncate().child(words)));
  }

  // `went` is the answer of one on its way out. One that's `gone` was taken back and only keeps its place, so nothing in it answers.
  question(t, group, ask, wide, went = null, gone = false) {
    const room = wide - (this.lead - ICON - 2); // What a third digit leaves its words.
    const { answering } = this, id = idOf(group, ask), name = nameOfAsk(group, ask), answer = went || answering.answer(ask), can = ask.options.length > 0, open = can && answering.opened === id;
    if (open) this.drawnOpen = id; else if (this.drawnOpen === id) this.drawnOpen = null;
    const { first, rest, cut } = titleLines(ask.title, room, (can ? ICON + GAP : 0) + (ask.path ? ICON + GAP : 0)), chosen = answer.pick ?? ask.options.find((o) => o.recommended)?.letter, option = ask.options.find((o) => o.letter === chosen);
    // Its choices as they go with a send: they fade, then close up under it, as a doc's do, while the check draws over its number.
    const folds = `choices-question-${name}`, moves = motionOf(t);
    if (open && answering.sending(group) && answering.waiting(group).includes(ask)) moves?.ready(folds);
    else if (open) moves?.folds.delete(folds); // Opened again on its way, or it didn't go.
    else moves?.stays(folds); // Closed before it went.
    const owner = this.owner(ask.path, ask.who, ask.boardKey ? null : group.to.address);
    const task = owner.goal || this.titleOf(ask.path) || "";
    const tag = `${ask.id ?? ""}${shownLetter(chosen)}`, named = option?.label ? `${tag}: ${option.label}` : tag, note = answer.note?.trim();
    const words = answer.pick ? named : answer.words || note, done = Boolean(words) && !answer.sent && !answer.returned;
    const again = !answer.pick && !note && !answer.was && this.before(ask);
    // Shorter on a sidebar where the lead would leave the choice no room on its line.
    const [picked, advised] = twoLines(`Recommended ${tag}: abcdef`, TEXT, room).rest ? ["Pick", "Rec"] : ["Your pick", "Recommended"];
    // One line, always as tall: what you said or what became of it, else what the task is for, and what's recommended only
    // where nothing says that. Its choices and its card have the reasons.
    const state = answer.sent ? (open ? `Sent ${day(answer.sent, { within: true })}${!answer.pick && answer.words ? `: ${answer.words}` : ""}` : `Sent ${answer.pick || answer.words ? `${words}${note ? `. ${note}` : ""}` : `your note: ${note}`}`) : open ? "" : answer.returned ? "Stopped with the same choices" : again ? `Asked again after you picked ${again.id}${shownLetter(again.pick)}${again.says ? `: ${again.says}` : ""}` : answer.pick ? `${picked} ${named}${note ? `. ${note}` : ""}` : note ? `Your note: ${note}` : "";
    const says = gone ? "No longer asked" : state || task || (open || !chosen ? "" : `${advised} ${named}`), long = textPx(`${owner.name ? `${owner.name} · ` : ""}${says}`, TEXT) > room - (owner.name && owner.app?.icon ? APP_PX : 0);
    // A press of your own closes a Send line at once, with no room left for it.
    const click = (cx) => {
      if (gone && can && !open) return;
      if (can) { this.bars.clear(); this.late.clear(); answering.opened = open ? null : id; answering.carded = this.asking = null; this.cards.reset(); if (!open) this.reveal = rowOf(group, ask); cx.notify(); return; }
      this.leave(cx, () => (ask.path ? openDoc(ask.path, ask) : goTo(group.to.address)));
    };
    const row = h_flex().id(`question-row-${name}`).px(8).pt(6).pb(open ? 4 : 6).gap(6).items_start().rounded(lookOf(t).corner).cursor_pointer().map(lights(t, `question-row-${name}`))
        .when(!can && this.card.open, (el) => el.map(tipOn(t, `question-row-${name}`, `${cut ? `${ask.title}. ` : ""}${long ? `${says} ` : ""}${ask.path ? "Open its doc" : "Go to HQ"}`)))
        .on_click((_e, cx) => click(cx))
        .child(this.start(t, name, number(t, ask.id ?? "?", done || gone ? lookOf(t).faint : t.muted), Boolean(answer.sent)))
        // Once answered its question is quiet, so what's left to answer stands out.
        .child(v_flex().flex_1().min_w(0).when(Boolean(answer.sent) || (done && !open) || gone, (el) => el.text_color(t.muted))
          .child(h_flex().items_start().gap(GAP).child(line(first).flex_1().min_w(0))
            // What every row has is at the edge, and what only some have goes before it, so none leaves a blank.
            .when(Boolean(ask.path), (el) => el.child(this.docButton(t, `question-open-${name}`, "Open its doc at this question", () => openDoc(ask.path, ask))))
            .when(can, (el) => el.child(h_flex().h(LINE_PX).flex_none().items_center().opacity(gone && !open ? 0 : 1).text_color(lookOf(t).faint).child(foldArrow(t, `question-arrow-${name}`, open))))).when(Boolean(rest), (el) => el.child(open ? div().line_height(`${LINE_PX}px`).child(rest) : line(rest))) // All of it on the one you're answering.
          .child(this.says(t, name, owner, says, room, { color: state && !gone && (done || answer.sent) ? t.foreground : t.muted })));
    const body = () => [this.choices(t, group, ask, name, answer, room, wide, gone)];
    const about = { ask, answer, owner, task: owner.goal, doc: this.docTitle(ask.path), last: this.lastNote(ask, answer) ?? "" };
    const card = () => (can ? this.askCard(t, group, about, name, gone || Boolean(went), row) : this.cards.card(`question-${name}`, t, row, () => questionCard(t, about), { beside: true, lights: `question-row-${name}` }));
    return v_flex().id(`question-${name}`).flex_none().child(open || this.card.open ? row : card())
      .children((moves?.folded(folds, open, body) ?? (open ? body() : [])));
  }

  // The card over a question's row, where it can be answered as in the open row: the same choices and the same Send, which
  // stays under them while they scroll, with a line between where some are cut. It only shows them until you press one.
  askCard(t, group, about, name, off, row) {
    const { ask, answer } = about, id = `question-${name}`, column = columnOf(ask.id);
    const choices = [...this.docAsks(t, ask, name), v_flex().mx(-CARD_REACH).gap(2).opacity(off && !answer.sent ? 0.5 : 1).children(ask.options.map((option) => this.choice(t, group, ask, { ...option, why: option.more ?? option.why, more: null }, name, answer.pick === option.letter, CARD_ROOM - column, answer, off, { column, name: id })))];
    return this.cards.card(id, t, row, () => questionCard(t, { ...about, choices }), { beside: true, lights: `question-row-${name}`, foot: () => this.cardFoot(t, group, ask, name, off), hovers: (on, cx) => this.pointed(on, cx, "card"), outside: (cx) => { this.pressing = true; this.cardDone(cx); } });
  }
  // Send, as under the open row, or what to do first until this question has an answer.
  cardFoot(t, group, ask, name, off) {
    const { answering } = this, answer = answering.answer(ask), went = Boolean(answer.sent), sending = !off && answering.sending(group), ready = !off && answering.waiting(group).includes(ask);
    return v_flex().id(`card-foot-${name}`).flex_none().border_t(1).border_color(thumbAt(this.cards.scroll) ? t.border : NO_FILL).px(CARD_INSET).pt(5).pb(CARD_INSET).gap(6)
      .child(h_flex().h(ROW).items_center().justify_end()
        .child(ready || sending || went ? this.sendButton(t, group, this.sendWords(group, CARD_ROOM - INDENT_PX), { as: "-card", sending, went: went && !ready, card: [idOf(group, ask), `question-${name}`] }) : this.notYet(t, `send-none-${group.id}-card`, off ? "" : NOT_YET[0]).pr(CARD_REACH)))
      .children(off ? [] : this.failure(t, group, "-card"));
  }
  // The first press on something to answer with: from here the card stays until you're done with it.
  takes(id, name, cx) {
    const { answering } = this, group = this.answers().groups.find((group) => id.startsWith(`${group.id}|`)), sends = this.asking?.name === name ? this.asking.sends : Boolean(group && this.sends(group));
    answering.carded = id; this.asking = { name, from: tabNow(), sends }; // `sends` is whether the list had its Send line already.
    cx.notify();
  }
  // Whether the card you're answering in stays though the pointer has left it (hover-card.js): while its pick hasn't gone.
  keepsCard() {
    const { answering, asking, cards } = this, id = answering.carded;
    return Boolean(id) && cards.on === asking?.name && this.answers().groups.some((group) => answering.waiting(group).some((ask) => idOf(group, ask) === id));
  }
  // You're done with it. What you picked is kept, which its row says.
  cardDone(cx) { this.cardOff(); this.cards.finish(cx); cx.notify(); }
  cardOff() {
    const { answering, asking } = this;
    if (answering.carded && asking && !asking.sends) this.late.add(answering.carded);
    answering.carded = this.asking = null;
  }
  // Hears a press end anywhere. What it was on has had its click by the time anything moves.
  release() {
    const up = (_e, cx) => { if (this.pressing) afterScroll(cx, (cx) => { this.pressing = false; cx.notify(); }); };
    return div().id("inbox-release").absolute().size(0).on_window_mouse_up("left", up).on_window_mouse_up("right", up).on_window_mouse_up("middle", up)
      .when(this.pressing, (el) => el.on_window_mouse_move(({ pressed_button }, cx) => { if (!pressed_button) up(null, cx); })); // One let go outside the window is never heard.
  }
  // Whether the card's number is another question's by now.
  cardChanged() {
    const { answering: { carded }, asking } = this;
    const its = carded ? this.answers().groups.flatMap((group) => group.asks.filter((ask) => `question-${nameOfAsk(group, ask)}` === asking.name).map((ask) => idOf(group, ask))) : [];
    return its.length > 0 && !its.includes(carded); // A board can have one number twice.
  }
  // Before each draw: a card that went, like for another row's, isn't answered in any more, and one whose answer went fades.
  cardLeft(narrow, cx) {
    const { answering, asking, cards } = this;
    if (narrow && cards.on) cards.reset();
    if (this.on.has("card") && !cards.warm) cx?.timer.after(0, (cx) => this.pointed(false, cx, "card")); // Herdr never says the pointer left it.
    if (!asking) { if (this.late.size && !this.pressing && !this.split.still.held) this.late.clear(); return; }
    if (this.cardChanged()) { this.cardOff(); cards.reset(); return; } // At once, since a press there would be for the other one.
    if (answering.carded && cards.shows(asking.name)) return;
    if (!answering.carded && cx && cards.shows(asking.name)) cards.finish(cx);
    this.cardOff();
  }

  // The choices are its doc's, which can ask it the other way around, as "disable" for "enable".
  docAsks(t, ask, name) { return ask.inDoc && !sameQuestion(ask.title, ask.inDoc) ? [div().id(`in-doc-${name}`).line_height(`${LINE_PX}px`).child(`Its doc asks: ${ask.inDoc}`)] : []; }

  // What an open question has under it: its choices, what else you said of it, and the way to its doc.
  choices(t, group, ask, name, answer, room, wide, gone) {
    const last = this.lastNote(ask, answer);
    return v_flex().id(`choices-${name}`).pl(this.lead + 6).pb(6).gap(2).opacity(gone ? 0.5 : 1)
        .children(this.docAsks(t, ask, name).map((el) => el.px(8).pb(2)))
        .children(ask.options.map((option) => this.choice(t, group, ask, option, name, answer.pick === option.letter, room - LETTER_PX - GAP - 8, answer, gone)))
        .when(Boolean(answer.note?.trim()) && !(answer.sent && answer.pick), (box) => box.child(div().id(`note-${name}`).px(8).pt(2).line_height(`${LINE_PX}px`).text_color(t.muted).child(`Your note: ${answer.note.trim()}`)))
        .when(Boolean(last), (box) => box.child(div().id(`told-${name}`).px(8).pt(2).line_height(`${LINE_PX}px`).text_color(t.muted).child(last)))
        // Its doc has the whole reasons, and a box for an answer that isn't one of these.
        .when(Boolean(ask.path) && !this.besideSend(group, ask, wide), (box) => box.child(this.docLink(t, name, ask, OWN_WORDS[0])));
  }

  docLink(t, name, ask, words) {
    return h_flex().id(`question-doc-${name}`).px(8).py(5).rounded(lookOf(t).corner).cursor_pointer().text_color(t.link)
      .map(lights(t, `question-doc-${name}`)).map(tipOn(t, `question-doc-${name}`, "Open its doc, with the full reasons and a box for your own words")).on_click((_e, cx) => this.leave(cx, () => openDoc(ask.path, ask)))
      .child(div().w(LETTER_PX + GAP).flex_none()).child(line(words).flex_1().min_w(0));
  }

  // The way to its doc, on every row that has one, whatever a click on the row itself does.
  docButton(t, id, tip, go) {
    return h_flex().id(id).h(LINE_PX + 4).my(-2).px(4).mx(-4).flex_none().items_center().rounded(lookOf(t).corner).cursor_pointer().text_color(t.muted).map(tipOn(t, id, tip))
      .map(lights(t, id, { color: t.selected })).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); this.leave(cx, () => go(cx)); })
      .child(svg("mods/tc-docs/file-text.svg").size(ICON));
  }

  // What was picked the last time this was asked, for one that's back with no answer, so it doesn't look like one that never went.
  before(ask) {
    return this.answered.find((one) => one.pick && ask.id && isAsk(one, ask)) ?? null;
  }

  // What was said to the round before this one, which went, so it's no answer to this one.
  lastNote(ask, answer) { const told = !answer.sent && this.answering.told(ask); return told ? `Your last note, sent ${day(told.at, { within: true })}: ${told.text}` : null; }

  // What the Docs page calls it, or its folder and file for one it hasn't told us of.
  titleOf(path) { return path ? [...(shared(DOC_QUESTIONS) ?? []), ...(shared(NEEDS_DOCS) ?? [])].find((doc) => doc.path === path)?.title : null; }
  docTitle(path) { return this.titleOf(path) ?? path?.split("/").slice(-2).join("/") ?? ""; }

  // One of an open question's choices, saying what its card says (inbox-cards.js), and nothing in it cut, since this is
  // where you choose. The recommended one has the fill until you pick, and your pick is outlined too, as Docs outlines it.
  // `inCard` is for one in the card over its row, { column, name }, whose words start `column` in.
  choice(t, group, ask, option, name, picked, room, answer, gone, inCard = null) {
    // As it was sent while it closes, since the check is on the question's number by then.
    const { corner } = lookOf(t), sent = Boolean(answer.sent) && this.answering.opened === idOf(group, ask), locked = gone || this.answering.sending(group), id = `choice-${name}-${option.letter}`;
    const counts = picked || Boolean(option.recommended && !answer.pick && !answer.words && !sent);
    return h_flex().id(id).px(7).py(4).gap(GAP).items_start().rounded(corner).border_1().border_color(`${t.foreground}00`)
      .when(!locked, (el) => el.map(lights(t, id, { radius: corner - 1, color: counts ? NO_FILL : t.hover })))
      .relative().child(div().id(`${id}-counts`).absolute().inset_0().rounded(corner - 1).bg(t.selected).opacity(counts ? 1 : 0).transition("opacity", PICK))
      .child(div().id(`${id}-picked`).absolute().top(-1).left(-1).right(-1).bottom(-1).rounded(corner).border_1().border_color(`${t.foreground}90`).opacity(picked ? 1 : 0).transition("opacity", PICK))
      .when(Boolean(option.more), (el) => el.map(tipOn(t, `${id}-picked`, option.more)))
      .when(!locked, (el) => el.cursor_pointer().on_click((_e, cx) => { if (inCard) this.takes(idOf(group, ask), inCard.name, cx); this.answering.pick(group, ask, option.letter); cx.notify(); }))
      // A pixel past its column on both sides, so the words still start where a row's do, or its card's title does.
      .child(letterAt(LINE_PX, letterBox(t, id, option.letter, picked, SMALL_LETTER)).map((el) => (inCard ? el.w(inCard.column - GAP) : el.mx((LETTER_PX - SMALL_LETTER.box) / 2))))
      .child(choiceWords(t, option, { on: counts, picked, sent, note: sent || inCard ? answer.note : "", room, high: LINE_PX }).id(`${id}-words`).line_height(`${LINE_PX}px`));
  }

  // What the button under a group's questions says, the longest of these its line has room for, and all of it for resting on it.
  // `open` counts as answered, with its widest letter, or with `without` as not, for what a pick there can't change.
  sendWords(group, room, open = null, without = false) {
    const { answering } = this, answered = answering.waiting(group), waiting = open ? group.asks.filter((ask) => (ask === open ? !without : answered.includes(ask))) : answered, to = ` to ${group.to.name}`;
    const letter = (ask) => (ask === open ? ask.options.map((o) => shownLetter(o.letter)).reduce((a, b) => (textPx(b, TEXT) > textPx(a, TEXT) ? b : a)) : shownLetter(answering.answer(ask).pick)), ids = waiting.map((ask) => `${ask.id ?? ""}${letter(ask)}`).join(" ");
    const named = waiting.length && waiting.every((ask) => ask.id) ? [`Send ${ids}${to}`, `Send ${ids}`] : [], counted = `Send ${waiting.length === 1 ? "answer" : `${waiting.length} answers`}`;
    // The bar is as wide as a row with no icon.
    return { words: [...named, `${counted}${to}`].find((words) => !twoLines(words, TEXT, room + INDENT_PX - BUTTON_PX).rest) ?? counted, whole: named[0] ?? `${counted}${to}` };
  }
  // The words of the link under the last question's choices when it goes beside the button that sends
  // them, or null where even the short ones don't fit and it keeps a line of its own.
  besideSend(group, ask, room) {
    if (ask !== group.asks.at(-1) || !ask.path) return null;
    const id = idOf(group, ask);
    // It stays where it was while the two close up.
    if (this.openIn(group) !== ask) return this.link?.id === id && this.motion?.folds.has(`choices-question-${nameOfAsk(group, ask)}`) ? this.link.words : null;
    // The bar starts 8 further left than the link does. Room for the widest its other side gets while this one is open.
    const others = this.answering.waiting(group).some((one) => one !== ask), widest = Math.max(...(others ? [false, true] : [false]).map((without) => BUTTON_PX + textPx(this.sendWords(group, room, ask, without).words, TEXT)), ...NOT_YET.map((words) => textPx(words, TEXT))), left = room - (this.lead - ICON - 2) + 8 - widest - GAP - LINK_SIDES;
    this.link = { id, words: OWN_WORDS.find((words) => textPx(words, TEXT) <= left) ?? null };
    return this.link.words;
  }

  // What a press of a group's Send sends and to whom, with the words of each pick, since a doc can put others by a letter.
  goes(group) { return JSON.stringify([group.to.address, ...this.answering.waiting(group).map((ask) => { const { pick, note } = this.answering.answer(ask); return [idOf(group, ask), pick ?? null, wordsBy(ask.options, pick), note?.trim() ?? ""]; })]); }
  // Only what's on screen goes. Anything that changed since the last draw, like an answer picked in another window, is shown
  // first, and the next press sends it. `card` is the question whose card it was pressed in, as `takes` has it.
  async send({ id }, cx, card = null) {
    const group = this.answers().groups.find((one) => one.id === id);
    if (!group || this.goes(group) !== this.saysIt.get(id)) { cx.notify(); return; }
    if (card) this.takes(...card, cx);
    await this.answering.send(group, cx);
  }
  sendButton(t, group, { words, whole }, { as = "", sending = false, went = false, card = null, hides = false } = {}) {
    const { corner, solidOver, solidPress } = lookOf(t), lit = `send-${group.id}${as}`;
    if (!went) this.saysIt.set(group.id, this.goes(group.whole ?? group));
    return h_flex().id(card ? lit : `send-${group.id}`).h(ROW).px(11).max_w_full().items_center().rounded(corner).font_medium().bg(t.solid).text_color(t.solid_foreground)
      .when(sending || hides, (b) => b.opacity(hides ? 0 : 0.6)).when(!sending && !went && !hides, (b) => b.cursor_pointer().map(tipOn(t, lit, whole)).map(lights(t, lit, { color: solidOver, press: solidPress })).on_click((_e, cx) => { cx.spawn((cx) => this.send(group, cx, card)); }))
      .child(div().min_w(0).truncate().child(sending ? "Sending…" : went ? "Sent" : words));
  }
  notYet(t, id, words) { return div().id(id).flex_none().text_color(lookOf(t).faint).child(words); }
  failure(t, group, as = "") {
    const { failed } = this.answering;
    return failed?.group === group.id ? [div().id(`send-failed-${group.id}${as}`).text_color(t.error_words).line_height(`${LINE_PX}px`).child(failed.text)] : [];
  }

  // Under a group's questions while one is open or something is picked: one button, with what goes out and to whom,
  // or until there is something, a quiet line as tall that says to pick.
  // `alone` is for the one kept at the bottom edge, away from the questions.
  // `went` is for one closing up behind what it sent. While you answer in a card this only keeps its room, so there's one Send
  // to press and nothing moves as the card goes.
  sendBar(t, group, room, alone = false, went = false) {
    const { answering } = this, waiting = answering.waiting(group), sending = answering.sending(group), hides = Boolean(answering.carded?.startsWith(`${group.id}|`));
    if (!went && !this.sends(group)) return null;
    const asked = this.openIn(group), said = waiting.length || sending || !asked ? this.sendWords(group, room) : null, last = group.asks.at(-1), link = !alone && last ? this.besideSend(group, last, room) : null;
    return v_flex().id(`send-bar-${group.id}`).flex_none().px(8).pt(4).pb(8).gap(6)
      .when(waiting.length > 0 || sending || Boolean(asked) || went, (bar) => bar.child(h_flex().h(ROW).gap(GAP).items_center().justify_end().when(Boolean(link), (el) => el.child(this.docLink(t, nameOfAsk(group, last), last, link).ml(this.lead + 6 - 8).flex_1().min_w(0)))
        .child(!waiting.length && !sending && !went ? this.notYet(t, `send-none-${group.id}`, NOT_YET[answering.answer(asked).sent ? 1 : 0])
        : this.sendButton(t, group, said ?? this.sendWords(group, room), { as: alone ? "-kept" : "", sending, went, hides }).when(Boolean(link), (b) => b.flex_none()))))
      .children(hides ? [] : this.failure(t, group));
  }

  doc(t, doc, now, apart, room, done = false) {
    // One sent back and asked again says so, since the doc's own line is from before the answers.
    const asked = (shared(DOC_QUESTIONS) ?? []).find((one) => one.path === doc.path), asker = asked?.to, owner = this.owner(doc.path, asker?.name, asker?.address);
    const ids = idsOf(doc);
    const back = asked ? asked.questions.filter((q) => q.id && answersTo(asked).said[q.key]?.returned).map((q) => q.id) : [];
    const ask = back.length ? `Stopped with the same choices for ${back.join(" and ")}` : doc.ask.replaceAll("`", "").slice(ids.length === 1 && doc.ask.startsWith(`${ids[0]}. `) ? ids[0].length + 2 : 0);
    // Its first question's number leads it, as a question's own does, so it can be found from the number HQ said. All of
    // them go in the line under the title, or this title would start further in than the others, except where its own words have them.
    const words = ids.length > 1 && !back.length && !doc.ask.startsWith(`${ids[0]}. `) ? `${numbersOf(ids)}: ${ask}` : ask;
    const row = h_flex().id(`needs-${doc.path}`).px(8).py(6).gap(6).flex_none().items_start().rounded(lookOf(t).corner).cursor_pointer()
      .map(lights(t, `needs-${doc.path}`)).when(this.card.open, (el) => el.map(tipOn(t, `needs-${doc.path}`, `${owner.name ? `${owner.name}: ` : ""}${doc.title}. ${ask}`))).on_click((_e, cx) => this.leave(cx, () => openDoc(doc.path)))
      .child(this.start(t, doc.path, ids.length ? number(t, ids[0]) : docMark(t), done))
      .child(v_flex().flex_1().min_w(0).when(done, (el) => el.text_color(t.muted))
        .child(h_flex().gap(GAP).child(line(doc.title).flex_1().min_w(0)).child(line(day(doc.at, { now })).id(`saved-${doc.path}`).when(this.card.open, (el) => el.map(tipOn(t, `saved-${doc.path}`, `Updated ${moment(doc.at)}`))).flex_none().text_color(lookOf(t).faint)).child(this.docButton(t, `needs-open-${doc.path}`, "Open it", () => openDoc(doc.path))))
        .child(this.says(t, doc.path, owner, words, room)));
    const el = this.card.open ? row : this.cards.card(`needs-${doc.path}`, t, row, () => docCard(t, { title: doc.title, owner, task: owner.goal, when: `Updated ${day(doc.at, { now, within: true, time: true })}`, why: doc.why, ask, questions: stillAsked(asked), points: doc.points }), { beside: true });
    return el.when(apart, (el) => el.mt(APART));
  }

  // Docs that asked before yesterday, in one quiet line the red count leaves out: a reminder, and
  // the way to them.
  older(t, count) { return this.quietRow(t, "older-docs", `${count} older waiting`, "Docs that asked you something before yesterday", () => openList()); }
  // A way on under the rows, its words in line with theirs.
  quietRow(t, id, words, tip, go) {
    return h_flex().id(id).h(ROW).px(8).gap(6).flex_none().items_center().rounded(lookOf(t).corner).cursor_pointer().text_color(lookOf(t).faint)
      .map(lights(t, id)).map(tipOn(t, id, tip)).on_click((_e, cx) => this.leave(cx, go))
      .child(div().w(this.lead).flex_none()).child(words);
  }
}

// Which tab you're in, wherever in it the keyboard is.
const tabNow = () => { const { space, tab } = focused() ?? {}; return JSON.stringify([space, tab]); };
// Where you are, to tell once you've gone elsewhere.
const place = () => { const { space, tab, pane, terminal } = focused() ?? {}; return JSON.stringify([space, tab, pane, terminal]); };

// What HQ says in its `holding` file while it starts nothing new, like "until 3:40pm". Null without one.
export const heldFor = (file) => file?.split("\n")[0].trim().slice(0, 80) || null;
// Opens the folded sidebar with the Inbox open.
const unfold = () => { localStorage.setItem(FOLDED, "false"); toggleSidebar(); };
// Whether it has rows to fold.
const listed = ({ stopped, shown, docs, older }) => stopped.length + shown.length + docs.length + older > 0;
// The mark on a doc to read, which is quiet, since the heading's red dot says these need you, and its button says it's a doc.
const docMark = (t) => h_flex().w(ICON).justify_center().child(div().size(6).rounded(3).bg(t.muted));
// Whether an answer in the log is to a question here. Numbers are used again, by HQ each session and by a doc in its next
// round, so it takes the same words too. One on HQ's board can say a doc's question another way, so there the number is
// enough until the doc's own words are known. `gone` is the doc of one whose file isn't there anymore. The words come last,
// since they cost the most and this runs for every answer of the week on every draw.
const isAsk = (one, ask) => {
  if (one.id ? String(ask.id) !== String(one.id) : ask.key !== one.key) return false;
  const path = one.doc ? slash(one.doc) : one.gone;
  if (path && ask.path) {
    if (path !== ask.path) return false;
    if (ask.boardKey && !ask.inDoc && !ask.apart) return true;
  }
  return [ask.title, ask.inDoc].some((title) => sameQuestion(one.title, title));
};
// The numbers of the questions a doc still asks.
const idsOf = (doc) => stillAsked((shared(DOC_QUESTIONS) ?? []).find((one) => one.path === doc.path)).map(({ id }) => id).filter(Boolean);
// Them as they're said, like "84 to 91" or "84, 86". Past two of those the rest are a count, so the title keeps its room.
export function numbersOf(ids) {
  const runs = [];
  for (const id of ids) { const run = runs.at(-1); if (run && Number(id) === Number(run.at(-1)) + 1) run.push(id); else runs.push([id]); }
  const said = runs.flatMap((run) => (run.length > 2 ? [{ says: `${run[0]}–${run.at(-1)}`, of: run.length }] : run.map((id) => ({ says: String(id), of: 1 })))), rest = said.slice(2).reduce((sum, { of }) => sum + of, 0);
  return said.slice(0, 2).map(({ says }) => says).join(", ") + (rest ? ` +${rest}` : "");
}
// What its rows move with, which a test's bare theme has none of.
const motionOf = (t) => (t.motion instanceof Motion ? t.motion : null);
// Its row in the list, named as the row's element is, which its words aren't in.
const homeId = (ask) => `question ${ask.boardKey ?? `${ask.path}#${ask.key}`}`;
const rowOf = (group, ask) => `question ${nameOfAsk(group, ask)}`;
// A question's number, or how many wait. On a question it takes an icon's place, where two digits
// fit, so every question's words start on one column; a third widens it. The widest two run a
// pixel over, into the gap, so they're kept on one line.
const number = (t, n, color = t.muted) => div().flex_none().whitespace_nowrap().h(LINE_PX).line_height(`${LINE_PX}px`).font_semibold().text_color(color).child(String(n));
// The Docs sidebar row opens it, where the person has the page set to open.
// At one question, for a row that has one.
const openDoc = (path, ask = null) => run(`tc-docs.read=${path}${ask ? `#${ask.id ?? ask.key}` : ""}`);
