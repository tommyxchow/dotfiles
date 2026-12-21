// The sidebar's Inbox, under the Docs row: the questions waiting on the person, each answered in
// place, and the docs that need them otherwise. It's always there, and says when nothing needs you.
// Then its heading also opens the last few questions you answered, to read again.
// HQ isn't needed: with none running the questions are those in the docs live sessions wrote, and
// older docs are left to the Docs page.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Popover, ScrollHandle } from "gpui-base";
import { machines, readTextFile, run, setShared, settings, shared, terminals, watchFolder } from "herdr";
import { questionsOn, unreadable } from "./asks.js";
import { Answering } from "./answering.js";
import { listedAgents, needingYou } from "./agents.js";
import { CARD_AS, CARD_PAD, CHROME, GAP, HEADING_BOTTOM, HEADING_TOP, HOLDING, INDENT_PX, LINE_PX, LIST_FADE, RAIL_H, RETRY_MS, SIDES_PX, TICK_MS, besideCard, CardRows, firstFew, goTo, heading, hqDir, isHq, line, loading, nameOf, railCell, sayOf, userHome } from "./parts.js";
import { cardRoom } from "./rail.js";
import { splitPx, tellNeed, toggleSidebar } from "./sidebar.js";
import { openList, slash } from "./shared/docs-open.js";
import { HoverCards } from "./shared/hover-card.js";
import { asksNow, taskOf, DOC_QUESTIONS, NEEDS_DOCS } from "./shared/docs-page.js";
import { LogReader, NAME_GAP } from "./shared/activity-view.js";
import { answersOf } from "./shared/activity.js";
import { count, day, moment } from "./shared/format.js";
import { harnessIcon } from "./shared/app-icon.js";
import { answered } from "./shared/decision.js";
import { checkMark, choiceRow, choicesOf, idPx, letterPx, lostRow } from "./shared/decided-view.js";
import { answersTo } from "./shared/doc-answers.js";
import { afterScroll, fadeEdges, fades } from "./shared/fade.js";
import { figures } from "./shared/figures.js";
import { appsIn } from "./shared/harness.js";
import { textPx, twoLines } from "./shared/lines.js";
import { PLAN_LABEL, labelPath } from "./shared/plan-file.js";
import { TEXT, ROW, ICON, lookOf } from "./shared/look.js";
import { NEXT, NO_FILL, PICK, lights, pop } from "./shared/motion.js";
import { tipOn } from "./shared/tip.js";
import { needsHue, wash } from "./shared/wash.js";
import { stateMark } from "./shared/work-states.js";

const TITLE = "Inbox", FOLDED = "answer.folded";
// What you answered lately, as Activity calls it: whether it's open, how many it lists, from how
// many days, as Activity's page looks back, and the room its button takes in the heading.
const DECIDED = "Decided", LOOKING = "answer.decided", LATELY = 7, LATELY_DAYS = 7, DECIDED_PX = GAP + textPx(DECIDED, TEXT) + 4 + ICON;
// What a harness's icon takes of a line, before the name.
const APP_PX = ICON + NAME_GAP;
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
// ends with the heading, where the list's own fade would cut it off.
const TINT = HEAD_PX + END_PX;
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
const CARD_LINE = 19; // One line of a hover card's words.
const MEDIUM = 0.96; // Medium weight runs a little wider than the regular one a line is measured in.
const LETTER_PX = ICON, TAG_PX = textPx("Recommended", TEXT) + GAP, LINK_SIDES = 16 + LETTER_PX + GAP;
// Over the first doc under the questions, and over what you answered at another time than the one above. A row's measured height leaves it out.
const APART = 6, SENT_APART = 18;

const isRemote = (k) => k.address.includes("/");
const hqTerminal = () => terminals().find((k) => isHq(k) && !isRemote(k));

export class Inbox {
  constructor(cx, persist) {
    this.persist = persist;
    this.cards = new HoverCards();
    this.questions = [];
    this.lately = []; // The last few answered (shared/decision.js).
    this.apps = appsIn([]);
    this.said = JSON.stringify([[], []]);
    this.laid = []; // What the last draw put in the list, in order: { id, margin, group }.
    this.heights = this.sizes = new Map(); // A row's id -> how tall it was laid out.
    this.scroll = ScrollHandle.new();
    this.fadesDrawn = "";
    this.answering = new Answering();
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
      const lines = await log.lines(), from = log.from(), lately = answered(lines.filter((one) => !from || one.at >= from)).slice(0, LATELY);
      // A doc that's gone since leaves the entry in Activity to open.
      for (const one of lately) if (one.doc && !(await this.onDocsPage(slash(one.doc)))) one.doc = null;
      const apps = appsIn(lines), said = JSON.stringify([lately, [...apps.names]]);
      if (said === this.said) return;
      Object.assign(this, { apps, lately, said });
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
    if (holding !== (shared(HOLDING) ?? null)) setShared(HOLDING, holding); // HQ's card says it (agents.js).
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
  // still wait, and `older` how many more docs do that were last saved before yesterday. `only` is the
  // one agent when nothing else is open, which the heading has room for.
  answers() {
    const hq = hqTerminal(), questions = hq ? this.questions : [];
    const groups = this.answering.groups(questions, hq && { address: hq.address, name: nameOf(hq) });
    const asked = new Set(groups.flatMap((group) => group.asks.map((ask) => ask.path)));
    const needs = shared(NEEDS_DOCS) ?? [], docs = needs.filter((doc) => asksNow(doc.at) && (!asked.has(doc.path) || this.answering.asksMore(doc.path, groups)));
    const older = needs.filter((doc) => !asksNow(doc.at) && (!asked.has(doc.path) || this.answering.asksMore(doc.path, groups))).length;
    const waiting = groups.flatMap((group) => group.asks).filter((ask) => !this.answering.answer(ask).sent);
    const all = loading() ? [] : terminals(), needing = new Set(needingYou(listedAgents(all), all));
    const stopped = all.filter((k) => needing.has(k.address)).map((k) => ({ address: k.address, app: k.program, name: nameOf(k) || "An agent", says: sayOf(k)?.replace(/\s+/g, " ") }));
    const open = stopped.length + waiting.length + docs.length, only = open === 1 ? stopped[0] : undefined;
    return { stopped: only ? [] : stopped, only, groups, docs, older, waiting, open };
  }

  // Its doc can have gone since the log was read.
  revisit(one, cx) {
    cx.spawn(async () => (one.doc && await this.onDocsPage(slash(one.doc)) ? openDoc(slash(one.doc), one) : run(`tc-docs.activity=${one.entry}`)));
  }

  // The questions you answered lately, once nothing waits on you: before that, what does has the room. One that's
  // still in the list, saying what was sent, isn't in it twice.
  decided(answers) {
    const { open, groups } = answers;
    // Nor while an agent has stopped on you, or HQ's questions can't be read, since some may be open.
    if (open > 0 || loading() || this.board === undefined || ["agent", "unknown"].includes(this.quiet(answers)?.kind)) return [];
    const asks = groups.flatMap((group) => group.asks);
    return this.lately.filter((one) => !asks.some((ask) => (one.id ? ask.id === one.id : ask.key === one.key) && (!one.doc || ask.path === slash(one.doc))));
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
    if (!this.board || this.board.unreadable || (hq && !this.board.found) || all.some((k) => isHq(k) && k.address !== hq?.address)) return { kind: "unknown", says: "Can't read HQ's questions" };
    return { kind: "clear", says: CLEAR, or: ["All clear"] };
  }

  // The same for the Home page (shared/home-data.js), which has a card for each. Null until HQ's board was read.
  forHome() {
    if (loading() || this.board === undefined) return null;
    this.sessions = this.agents(); // Home can ask before this has drawn.
    const answers = this.answers(), { stopped, only, waiting, docs, open, older } = answers, titles = new Map([...(shared(DOC_QUESTIONS) ?? []), ...(shared(NEEDS_DOCS) ?? [])].map((doc) => [doc.path, doc.title]));
    const quiet = this.quiet(answers);
    return {
      open, older, quiet: quiet && quiet.kind !== "agent" ? { kind: quiet.kind, says: quiet.says } : null,
      items: [
        ...[only, ...stopped].filter(Boolean).map(({ address, name, says, app }) => ({ id: `agent ${address}`, kind: "agent", title: says || `${name} needs you`, from: name, address, ...this.ran({ app, address }) })),
        ...waiting.map((ask) => ({ id: `question ${ask.boardKey ?? `${ask.path}#${ask.key}`}`, kind: "question", number: ask.id ?? null, title: ask.title, from: ask.who || null, ...this.ran(this.owner(ask.path, ask.who)), doc: titles.get(ask.path) ?? null, path: ask.path ?? null, question: ask.path ? String(ask.id ?? ask.key) : null, address: hqTerminal()?.address ?? null })),
        ...docs.map((doc) => ({ id: `doc ${doc.path}`, kind: "doc", title: doc.ask.replaceAll("`", ""), from: null, doc: doc.title, at: doc.at, path: doc.path })),
      ],
    };
  }

  // The harness a session runs in, as another mod can draw its icon.
  ran({ app, address }) { return { app: app?.icon ? { name: app.name, icon: app.icon, tint: Boolean(app.tint) } : null, runs: Boolean(address) }; }

  // ---- how tall it is

  // What its rows need, up to half of what it and the agents list share, so neither ever pushes the
  // other out: past that its rows scroll, and the Send button stays in sight under them.
  heightNow() {
    if (this.narrow) return RAIL_PX;
    const need = this.need();
    // Until the Agents part has said what there is to split, only the heading is sure to fit.
    const most = Math.floor((splitPx() ?? 0) / 2);
    this.capped = need > most;
    return Math.max(TINT, Math.min(need, most));
  }
  need() { return this.narrow ? RAIL_PX : Math.ceil(HEAD_PX + this.tall() + END_PX); }
  // Asks Herdr for that height, once for each one: from the part's timer, or after rows changed size,
  // once for all that did in one draw.
  fit() {
    if (!this.persist || this.narrow === undefined) return;
    tellNeed(this.need());
    const px = this.heightNow();
    if (px === this.asked) return;
    this.asked = px;
    run("layout.resize", { id: "inbox", px });
  }
  fitSoon(cx) {
    if (this.fitting) return;
    this.fitting = true;
    cx.timer.after(0, () => { this.fitting = false; this.fit(); });
  }
  // Each row is drawn through here, which notes what it is and how tall it comes out. Herdr says a size
  // only when it changes, by the element's own id, so `id` has to change exactly when that one does: a
  // question HQ reworded, noted under its words, had no height and was cut off after its first line.
  lay(id, el, { margin = 0, group = null } = {}) {
    this.laid.push({ id, margin, group });
    const { heights } = this;
    return el.on_size_change((size, cx) => { heights.set(id, size.height / (settings().zoom ?? 1)); this.fitSoon(cx); this.moved(cx); });
  }

  // Whether a group has its Send line: from when one of its questions is opened, so a pick moves nothing.
  sends(group) {
    const { answering } = this;
    return Boolean(this.openIn(group)) || answering.waiting(group).length > 0 || answering.sending(group) || answering.failed?.group === group.id;
  }
  openIn(group) { return group.asks.find((ask) => ask.options.length && this.answering.opened === idOf(group, ask)); }

  // The group whose Send line is past the edge. With picks for two sessions, the one whose question is open.
  below({ capped, room, scroll } = this) {
    if (!capped || !room) return null;
    const { answering } = this, waits = (group) => this.sends(group);
    // A pixel of give, since sizes come back rounded at a zoom like 110%. While more sits under it,
    // the list's last stretch is faded, and a faded button looks off.
    const end = scroll.offset().y + room + 1;
    let at = 0;
    const placed = this.laid.map((row) => ({ ...row, end: (at += (this.heights.get(row.id) ?? ROW) + row.margin) }));
    const bars = placed.filter((row) => row.group && waits(row.group) && row.end > end - (at > end ? LIST_FADE : 0));
    return (bars.find(({ group }) => answering.opened?.startsWith(`${group.id}|`)) ?? bars[0])?.group ?? null;
  }
  edges() { return this.capped ? fadeEdges(this.scroll) : ""; }
  // Redraws only when an edge's fade or what is kept there changes, not on every wheel step.
  // Folded, only its card has either.
  moved(cx) { if (this.narrow ? this.card.open && (this.card.rows.stale() || this.below(this.sized())?.id !== this.kept) : (this.edges() !== this.fadesDrawn || this.below()?.id !== this.kept)) cx.notify(); }

  // The card, with whether its rows are past its room by how tall they are now.
  sized() { return Object.assign(this.card, { capped: this.tall() > this.card.room }); }
  tall() { return this.laid.reduce((sum, row) => sum + row.margin + (this.heights.get(row.id) ?? ROW), 0); }

  // Scrolls to the question just opened: to its end and then back to its start, so one taller than
  // the list starts at its top.
  scrollTo(cx, scroll = this.scroll) {
    const at = this.laid.findIndex((row) => row.id === this.reveal);
    this.reveal = null;
    if (at < 0) return;
    // With the next row in sight too, its last choice is clear of the fade at the edge.
    scroll.scroll_to_item(Math.min(at + 1, this.laid.length - 1));
    // A request runs after layout, and only the last one made before it.
    cx.timer.after(50, (cx) => { scroll.scroll_to_item(at); cx.notify(); });
  }

  // ---- drawing

  render(t, narrow, width, cx) {
    this.narrow = narrow;
    const part = v_flex().id("sheet-inbox-part").size_full().min_h(0).text_size(TEXT);
    if (narrow) return part.border_b(1).border_color(t.border).child(this.rail(t, cx));
    if (this.card.open) this.shut();
    const rows = this.rows(t, width);
    if (this.reveal) this.scrollTo(cx);
    const group = this.below();
    this.kept = group?.id;
    return part.border_b(1).border_color(t.border).child(this.rule(t)).child(this.heading(t, width))
      .child(v_flex().id("inbox-room").flex_1().min_h(0).on_size_change((size, cx) => { this.room = size.height / (settings().zoom ?? 1); this.moved(cx); })
        .child(div().relative().flex_1().min_h(0)
          .child(v_flex().id("inbox-list").size_full().px(8).overflow_y_scrollbar().mode("hover").track_scroll(this.scroll).on_scroll_wheel((_e, cx) => afterScroll(cx, (cx) => this.moved(cx))).children(rows))
          .children(fades(t.chrome, this.fadesDrawn = this.edges(), LIST_FADE)))
        .when(Boolean(group), (el) => el.child(this.sendBar(t, group, width - SIDES_PX - INDENT_PX, true).px(16).pt(6).border_t(1).border_color(t.border))));
  }

  // The folded sidebar's: how many wait on you, which opens them beside it to answer there, or a check once nothing
  // does, which opens what you decided lately, or with none of that unfolds the sidebar.
  rail(t, cx) {
    const answers = this.answers(), names = [...[answers.only, ...answers.stopped].filter(Boolean).map((k) => `${k.name} needs you`), ...answers.waiting.map((ask) => ask.title), ...answers.docs.map((doc) => doc.title)];
    const { card } = this, clear = this.quiet(answers)?.kind === "clear", lately = this.decided(answers).length > 0, big = (n) => div().text_size(16).font_semibold().text_color(t.ansi9).child(figures(n, 16));
    if (card.open && !names.length && !lately && !this.sentNow(answers)) this.shut();
    if (!card.open) this.reveal = null;
    const cell = names.length ? railCell(t, "answer-count", card.open ? "" : `${TITLE}: ${firstFew(names)}`, big(names.length)).when(card.open, (el) => el.bg(`${needsHue(t, true)}33`))
      : clear || card.open ? railCell(t, "answer-clear", card.open ? "" : "Inbox: nothing needs you", svg(CHECK).size(16).text_color(t.ansi2)).when(!card.open && !lately, (el) => el.on_click(() => unfold())) : null;
    return v_flex().items_center().child(this.rule(t, RAIL_ROOM).w_full()).child(h_flex().h(RAIL_ROOM).items_center().children(!cell ? [] : names.length || lately || card.open
      ? [Popover.new("answer-card").anchor("top_left").open(card.open).track_focus(card.handle).on_open_change((open, cx) => this.showCard(open, cx)).trigger(cell).when(card.open, (el) => el.content(this.answerCard(t, cx)))]
      : [cell]));
  }
  // Answers that went a moment ago, which the card still says so of.
  sentNow({ groups }) { return this.card.open && groups.some((group) => group.asks.length > 0); }

  showCard(open, cx) {
    const { card, answering } = this;
    if (!open) this.shut();
    else {
      Object.assign(card, { open, up: false, held: false });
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
    const { card } = this;
    if (!card.open) return;
    if (card.handle.is_focused()) card.held = true;
    else if (card.held) this.showCard(false, cx);
  }
  // Goes to what a row is about, which the card would cover.
  leave(cx, go) { go(); if (this.card.open) this.showCard(false, cx); }

  answerCard(t, cx) {
    const { card } = this, rows = this.rows(t, CARD_AS, true), most = cardRoom() - ROW - 2 * CARD_PAD;
    Object.assign(card, { room: most, scroll: card.rows.scroll });
    if (this.reveal) this.scrollTo(cx, card.scroll);
    // Under a long list, as the open sidebar keeps it.
    const group = this.below(this.sized());
    this.kept = group?.id;
    return besideCard(t, pop(v_flex(), card.up, { left: -6 }).id("answer-card-inside").track_focus(card.handle), RAIL_H)
      .child(this.heading(t, CARD_AS, true)).child(card.rows.draw(t, "answer-card-list", most - (group ? KEPT_PX : 0), rows, (cx) => this.moved(cx)))
      .when(Boolean(group), (el) => el.child(this.sendBar(t, group, CARD_AS - SIDES_PX - INDENT_PX, true).pt(6).border_t(1).border_color(t.border)));
  }

  folded() { return listed(this.answers()) && localStorage.getItem(FOLDED) === "true"; }

  // `all` is for the card, which has no folding.
  rows(t, width, all = false) {
    this.laid = [];
    this.heights = all ? this.card.heights : this.sizes; // The card's rows wrap at its own width.
    // This computer's first, then the newest, so a name two sessions share goes to the likelier one.
    this.sessions = this.agents();
    if (!all && this.folded()) return [];
    const answers = this.answers(), { stopped: many, only, groups, docs, older } = answers, lately = all || this.looking() ? this.decided(answers) : [], stopped = all && only ? [only] : many; // The card's heading has no words of its own to press.
    // The widest number sets where every row's words start.
    this.lead = Math.max(ICON + 2, ...groups.flatMap((group) => group.asks.map((ask) => idPx(ask.id))), ...lately.map((one) => idPx(one.id)));
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX, row = (id, el, more) => el && this.lay(id, el, more);
    return [
      ...stopped.map((agent) => row(`stopped ${agent.address}`, this.stoppedRow(t, agent))),
      ...groups.flatMap((group) => [...group.asks.map((ask) => row(rowOf(group, ask), this.question(t, group, ask, room))), row(`send ${group.id}`, this.sendBar(t, group, room), { group })]).filter(Boolean),
      ...docs.map((doc, i) => { const apart = i === 0 && groups.length + stopped.length > 0; return row(`doc ${doc.path}`, this.doc(t, doc, now, apart, room - this.lead + ICON + 2), { margin: apart ? APART : 0 }); }),
      ...(older ? [row("older", this.older(t, older))] : []),
      // The open sidebar says so on its button.
      ...(all && lately.length ? [row("decided-title", h_flex().id("decided-title").h(ROW).px(8).flex_none().items_center().font_medium().text_color(lookOf(t).faint).child(DECIDED))] : []),
      ...lately.map((one, i) => { const above = lately[i - 1], along = Boolean(above) && one.entry === above.entry && one.doc === above.doc, apart = Boolean(above) && !along ? SENT_APART : 0; return row(`decided ${one.row}`, this.decision(t, one, now, room - (this.lead - ICON - 2), along).mt(apart), { margin: apart }); }),
      ...(lately.length ? [row("decided-all", this.quietRow(t, "decided-all", "See all", null, () => run("tc-docs.activity=decided")))] : []),
    ];
  }
  looking() { return localStorage.getItem(LOOKING) === "true"; }

  // The line over it carries a tint down behind its heading, as the Docs homepage has behind its
  // own: red while something needs you, green when all is clear, and none while neither is known. `under` is how far down.
  rule(t, under = this.laid.length ? HEAD_PX : TINT) {
    const answers = this.answers(), kind = this.quiet(answers)?.kind, needs = answers.open > 0;
    const line = div().id("rule-answer").flex_none().h(1).bg(t.border);
    return needs || kind === "clear" ? line.relative().child(wash(needsHue(t, needs), under, TINT_STRENGTH)) : line;
  }

  // In the card it only names it, with no fold.
  heading(t, width, inCard = false) {
    const answers = this.answers(), { groups, open } = answers, quiet = inCard && answers.only ? null : this.quiet(answers), closed = !inCard && this.folded();
    const lately = inCard || closed ? [] : this.decided(answers), look = (cx) => { localStorage.setItem(LOOKING, String(!this.looking())); cx.notify(); }, rows = listed(answers), room = width - SIDES_PX;
    const fold = rows ? (cx) => { localStorage.setItem(FOLDED, String(!closed)); cx.notify(); } : null;
    // A step darker than the others, since its tint takes the quiet gray under 4.5:1 in light.
    const el = heading(t, "answer", TITLE, { label: t.muted, count: quiet ? 0 : open, color: t.ansi9, closed, onClick: inCard ? null : fold ?? (quiet?.go ? () => goTo(quiet.go) : lately.length ? look : null), extra: quiet && this.quietLine(t, quiet, lately.length ? room - DECIDED_PX : room), end: [closed ? null : this.recommendAll(t, groups, open, room), lately.length ? this.decidedButton(t, quiet, room, rows ? look : null) : null] });
    return inCard ? el : el.mx(8).mt(HEADING_TOP).mb(HEADING_BOTTOM);
  }

  // In the count's place, shorter on a narrow sidebar.
  quietLine(t, { kind, says, or = [], go, app }, wide) {
    const clear = kind === "clear", room = wide - GAP - (clear ? ICON + 4 : app?.icon ? APP_PX : 0);
    const words = [says, ...or].find((some) => !twoLines(`${TITLE} ${some}`, TEXT, room).rest) ?? or.at(-1) ?? says, fits = words === says;
    return h_flex().id("inbox-quiet").min_w(0).gap(4).items_center().font_normal().when(!fits, (el) => el.map(tipOn(t, "inbox-quiet", says)))
      // It goes to the agent even where a click on the rest of the heading folds the rows.
      .when(Boolean(go), (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); goTo(go); }))
      .when(clear, (el) => el.child(svg(CHECK).size(ICON).flex_none().text_color(t.ansi2)))
      .children(harnessIcon(t, "inbox-quiet", app, true))
      .child(div().min_w(0).truncate().text_color(clear ? t.muted : kind === "agent" ? t.ansi9 : t.dim).child(words));
  }

  // At the heading's end: what a press on it opens under it, which the heading does too while it has nothing else to
  // fold. On a sidebar with no room for the word, its chevron alone.
  decidedButton(t, quiet, room, onClick) {
    const words = [TITLE, ...(quiet ? [quiet.or?.at(-1) ?? quiet.says] : [])].join(" "), fits = textPx(words, TEXT) + GAP + (quiet?.kind === "clear" ? ICON + 4 : 0) + DECIDED_PX <= room, open = this.looking();
    return h_flex().id("inbox-decided").h(ROW - 4).flex_none().gap(4).items_center().font_normal().text_color(t.muted).map(tipOn(t, "inbox-decided", open ? "Hide what you decided" : "The last questions you answered"))
      .when(Boolean(onClick), (el) => el.px(6).mx(-6).rounded(lookOf(t).corner).cursor_pointer().map(lights(t, "inbox-decided", { color: t.selected })).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }))
      .children(fits ? [DECIDED] : []).child(svg(`${CHROME}/chevron-${open ? "down" : "right"}.svg`).size(ICON));
  }

  // One you answered: its question, what you picked behind a check, and what that beat on one line under it. A click opens its doc at that
  // question, or its entry in Activity when it was asked in no doc, and the icon at its end says which. Resting on it shows all of it.
  // `along` is one sent together with the one above, which has said when and from where for both.
  decision(t, one, now, room, along) {
    const { row: key, id, title, pick, note, doc } = one, timed = room >= TIME_FROM && !along, time = day(one.at, { now }), icon = doc ? "file-text" : "history", faint = lookOf(t).faint, choices = choicesOf(one), won = choices.find((o) => o.won), lost = choices.filter((o) => !o.won), at = { wide: this.lead, high: LINE_PX, gap: 6 };
    const { first, rest } = twoLines(title, TEXT, room - (along ? 0 : ICON + GAP) - (timed ? textPx(time, TEXT) + GAP : 0));
    const row = v_flex().id(`decided-${key}`).px(8).py(6).rounded(lookOf(t).corner).cursor_pointer().map(lights(t, `decided-${key}`)).on_click((_e, cx) => this.leave(cx, () => this.revisit(one, cx)))
      .child(h_flex().mb(2).gap(6).items_start().child(number(t, id ?? "", faint).w(this.lead))
        .child(v_flex().flex_1().min_w(0).text_color(t.muted).child(line(first)).when(Boolean(rest), (el) => el.child(line(rest))))
        .when(!along, (el) => el.child(h_flex().h(LINE_PX).ml(2).gap(GAP).flex_none().items_center().text_color(faint).children(timed ? [line(time)] : []).child(svg(`mods/tc-docs/${icon}.svg`).size(ICON)))))
      .when(Boolean(won), (el) => el.child(choiceRow(t, won, at, (words) => { const two = twoLines(words, TEXT, (room - (won.letter ? letterPx() + 6 : 0)) * MEDIUM); return v_flex().child(line(two.first)).when(Boolean(two.rest), (el) => el.child(line(two.rest))); })))
      .when(lost.length > 0, (el) => el.child(lostRow(t, lost, at, room, line)));
    const options = choices.filter((o) => o.letter).map(({ letter, words }) => ({ letter, label: words, why: "" })), owner = this.owner(doc && slash(doc), one.by, null);
    return div().id(`decided-row-${key}`).flex_none().child(this.card.open ? row : this.cards.card(`decided-${key}`, t, row, () => this.choicesCard(t, { id, title, options, who: owner.name }, { pick, note, sent: one.at, own: won?.letter ? null : won }, owner, `Answered ${day(one.at, { now, within: true })}`), { beside: true }));
  }

  // What "g" is in chat: it picks the recommended choice wherever there's no answer yet, and each
  // group's button then names what goes out. In the heading, whose right side is free.
  recommendAll(t, groups, open, room) {
    const left = groups.filter((group) => !this.answering.sending(group)).map((group) => [group, this.answering.leftToRecommend(group)]).filter(([, asks]) => asks.length), asks = left.flatMap(([, some]) => some);
    if (!asks.length) return null;
    const fits = (label) => !twoLines(`${TITLE} ${open} ${label}`, TEXT, room - 2 * GAP).rest;
    const label = (asks.length > 1 ? ["Use all recommended", "Use recommended"] : ["Use recommended"]).find(fits) ?? (asks.length > 1 ? "Use all" : "Use pick");
    const picks = asks.map((ask) => `${ask.id ?? ""}${ask.options.find((o) => o.recommended).letter}`).join(" ");
    return h_flex().id("recommend-all").h(ROW - 4).px(6).mx(-6).flex_none().items_center().rounded(lookOf(t).corner).cursor_pointer().font_normal().text_color(t.muted)
      .map(lights(t, "recommend-all", { color: t.selected })).hover((s) => s.text_color(t.foreground)).map(tipOn(t, "recommend-all", `Pick ${picks}. Nothing goes out until you press Send.`))
      .on_click((_e, cx) => { cx.stop_propagation(); for (const [group] of left) this.answering.recommend(group); cx.notify(); }).child(label);
  }

  // Opens in place to its choices, one question at a time. One whose choices can't be read opens
  // its doc, or goes to HQ, where the answer is typed.
  // An icon where a question's number would be, in the column of every other icon.
  mark(icon) { return div().flex_none().mt(2).mr(this.lead - ICON).child(icon); }
  // An agent stopped on a prompt, with what it asks. Its answer goes in its own terminal.
  stoppedRow(t, { address, name, says, app }) {
    return h_flex().id(`stopped-${address}`).px(8).py(6).gap(6).flex_none().items_start().rounded(lookOf(t).corner).cursor_pointer()
      .map(lights(t, `stopped-${address}`)).map(tipOn(t, `stopped-${address}`, `${says ? `${says} ` : ""}Go to ${name}`)).on_click((_e, cx) => this.leave(cx, () => goTo(address)))
      .child(h_flex().w(ICON).h(LINE_PX).mr(this.lead - ICON).flex_none().items_center().justify_center().child(stateMark(t, "blocked")))
      .child(v_flex().flex_1().min_w(0).child(h_flex().gap(NAME_GAP).items_center().children(harnessIcon(t, `stopped-${address}`, app, true)).child(line(name).min_w(0))).child(line(says ?? "Needs you").mt(2).text_color(t.ansi9)));
  }

  agents() { return terminals().filter((k) => k.state === "live" && k.program?.agent).sort((a, b) => isRemote(a) - isRemote(b) || (b.created_ms ?? 0) - (a.created_ms ?? 0)); }
  // Whose a row is, as { name, address, app }, so it carries the name that chat and the agents list use: the
  // session that asked, else a live one that calls the doc its plan, else the doc's own task folder.
  // Only a live session has an address to go to, and `app` is its harness, which the activity log knows of a closed one.
  owner(path, who, address) {
    const live = this.sessions, same = (label) => path && label?.replaceAll("\\", "/").toLowerCase() === path.toLowerCase();
    const said = address && live.find((k) => k.address === address);
    const plan = !who && live.find((k) => !isRemote(k) && same(labelPath(k.labels?.[PLAN_LABEL], userHome())));
    const name = who || (plan ? nameOf(plan) : "") || (path ? taskOf(path, userHome()) : "") || "", its = said || plan || live.find((k) => name && nameOf(k) === name);
    return { name, address: its?.address ?? null, app: its?.program ?? this.apps.names.get(name.toLowerCase()) ?? null };
  }

  // A row's second line: whose it is, then what it says, on `most` lines. A click on the name goes to the
  // session. `color` is the words', and the name is always quieter or the same.
  says(t, id, { name, address, app }, words, room, { most = 2, color = t.muted } = {}) {
    const icon = name ? harnessIcon(t, `owner-${id}`, app, Boolean(address)) : [], lead = words && name ? `${name} · ` : name, split = twoLines(`${lead}${words}`, TEXT, room, icon.length && APP_PX);
    // A name too long to share the first line has it to itself.
    const [first, rest] = split.first.startsWith(lead.trim()) ? [split.first.slice(lead.length), split.rest] : ["", words];
    const label = name && div().id(`owner-${id}`).min_w(0).truncate().text_color(lookOf(t).faint).child(name).map(tipOn(t, `owner-${id}`, address ? `Go to ${name}` : name))
      .when(Boolean(address), (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); this.leave(cx, () => goTo(address)); }));
    return v_flex().id(`says-${id}`).mt(2).text_color(color)
      .child(h_flex().h(LINE_PX).line_height(`${LINE_PX}px`).children(icon.map((el) => el.mr(NAME_GAP))).when(Boolean(label), (el) => el.child(label))
        .when(Boolean(label && words && (first || most === 1)), (el) => el.child(div().flex_none().whitespace_nowrap().text_color(lookOf(t).faint).child("\u00a0· ")))
        .when(Boolean(first || (most === 1 && words)), (el) => el.child(div().flex_1().min_w(0).truncate().child(most === 1 ? words : first))))
      .when(most > 1 && Boolean(rest), (el) => el.child(line(rest)));
  }

  question(t, group, ask, wide) {
    const room = wide - (this.lead - ICON - 2); // What a third digit leaves its words.
    const { answering } = this, id = idOf(group, ask), name = nameOfAsk(group, ask), answer = answering.answer(ask), can = ask.options.length > 0, open = can && answering.opened === id;
    const { first, rest, cut } = twoLines(ask.title, TEXT, ask.path ? room - ICON - GAP : room), chosen = answer.pick ?? ask.options.find((o) => o.recommended)?.letter, option = ask.options.find((o) => o.letter === chosen);
    const owner = this.owner(ask.path, ask.who, ask.boardKey ? null : group.to.address);
    const tag = `${ask.id ?? ""}${chosen}`, named = option?.label ? `${tag}: ${option.label}` : tag, note = answer.note?.trim();
    const why = !option?.why ? "" : option.label ? `${/[.!?]$/.test(option.label) ? "" : "."} ${option.why}` : `: ${option.why}`;
    const words = answer.pick ? named : answer.words || note, done = Boolean(words) && !answer.sent && !answer.returned;
    // Its choices say the rest while they show.
    // Shorter on a sidebar where the lead would leave the choice no room on its line.
    const [picked, advised] = twoLines(`Recommended ${tag}: abcdef`, TEXT, room).rest ? ["Pick", "Rec"] : ["Your pick", "Recommended"];
    const says = answer.sent ? (open ? `Sent ${day(answer.sent, { within: true })}${!answer.pick && answer.words ? `: ${answer.words}` : ""}` : `Sent ${answer.pick || answer.words ? `${words}${note ? `. ${note}` : ""}` : `your note: ${note}`}`) : open ? "" : answer.returned ? "Stopped with the same choices" : answer.pick ? `${picked} ${named}${note ? `. ${note}` : ""}` : note ? `Your note: ${note}` : chosen ? `${advised} ${named}${why}` : "";
    const under = twoLines(owner.name && says ? `${owner.name} · ${says}` : says, TEXT, room, owner.name && owner.app?.icon ? APP_PX : 0);
    const click = (cx) => {
      if (can) { answering.opened = open ? null : id; this.cards.reset(); if (!open) this.reveal = rowOf(group, ask); cx.notify(); return; }
      this.leave(cx, () => (ask.path ? openDoc(ask.path, ask) : goTo(group.to.address)));
    };
    const row = h_flex().id(`question-row-${name}`).px(8).pt(6).pb(open ? 4 : 6).gap(6).items_start().rounded(lookOf(t).corner).cursor_pointer().map(lights(t, `question-row-${name}`))
        .when(open || !can, (el) => el.map(tipOn(t, `question-row-${name}`, open ? `${cut ? `${ask.title}. ` : ""}Hide the choices` : `${cut ? `${ask.title}. ` : ""}${under.cut ? `${says} ` : ""}${ask.path ? "Open its doc" : "Go to HQ"}`)))
        .on_click((_e, cx) => click(cx))
        .child(answer.sent ? this.mark(svg(`${CHROME}/check.svg`).size(ICON).text_color(t.ansi2)) : ask.id ? number(t, ask.id, done ? lookOf(t).faint : t.ansi9).w(this.lead) : this.mark(svg("mods/tc-docs/file-text.svg").size(ICON).text_color(done ? lookOf(t).faint : t.ansi9)))
        // Once answered its question is quiet, so what's left to answer stands out.
        .child(v_flex().flex_1().min_w(0).when(Boolean(answer.sent) || (done && !open), (el) => el.text_color(t.muted))
          .child(h_flex().items_start().gap(GAP).child(v_flex().flex_1().min_w(0).child(line(first)).when(Boolean(rest), (el) => el.child(line(rest)))).when(Boolean(ask.path), (el) => el.child(this.docButton(t, name, ask))))
          .child(this.says(t, name, owner, says, room, { color: done || answer.sent ? t.foreground : t.muted })));
    const last = this.lastNote(ask, answer);
    return v_flex().id(`question-${name}`).flex_none().child(open || !can || this.card.open ? row : this.cards.card(`question-${name}`, t, row, this.choicesCard(t, ask, answer, owner), { beside: true }))
      .when(open, (el) => el.child(v_flex().pl(this.lead + 6).pb(6).gap(2)
        .children(ask.options.map((option) => this.choice(t, group, ask, option, name, answer.pick === option.letter, room - LETTER_PX - GAP - 8, answer)))
        .when(Boolean(answer.note?.trim()) && !(answer.sent && answer.pick), (box) => box.child(div().id(`note-${name}`).px(8).pt(2).line_height(`${LINE_PX}px`).text_color(t.muted).child(`Your note: ${answer.note.trim()}`)))
        .when(Boolean(last), (box) => box.child(div().id(`told-${name}`).px(8).pt(2).line_height(`${LINE_PX}px`).text_color(t.muted).child(last)))
        // Its doc has the whole reasons, and a box for an answer that isn't one of these.
        .when(Boolean(ask.path) && !this.besideSend(group, ask, wide), (box) => box.child(this.docLink(t, name, ask, OWN_WORDS[0])))));
  }

  docLink(t, name, ask, words) {
    return h_flex().id(`question-doc-${name}`).px(8).py(5).rounded(lookOf(t).corner).cursor_pointer().text_color(t.accent)
      .map(lights(t, `question-doc-${name}`)).map(tipOn(t, `question-doc-${name}`, "Open its doc, with the full reasons and a box for your own words")).on_click((_e, cx) => this.leave(cx, () => openDoc(ask.path, ask)))
      .child(div().w(LETTER_PX + GAP).flex_none()).child(line(words).flex_1().min_w(0));
  }

  // In sight whether or not its choices are, since a click on the row only shows those.
  docButton(t, name, ask) {
    return h_flex().id(`question-open-${name}`).h(LINE_PX + 4).my(-2).px(4).mx(-4).flex_none().items_center().rounded(lookOf(t).corner).cursor_pointer().text_color(t.muted).map(tipOn(t, `question-open-${name}`, "Open its doc at this question"))
      .map(lights(t, `question-open-${name}`, { color: t.selected })).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); this.leave(cx, () => openDoc(ask.path, ask)); })
      .child(svg("mods/tc-docs/file-text.svg").size(ICON));
  }

  // What was said to the round before this one, which went, so it's no answer to this one.
  lastNote(ask, answer) { const told = !answer.sent && this.answering.told(ask); return told ? `Your last note, sent ${day(told.at, { within: true })}: ${told.text}` : null; }

  // What resting on a closed question shows: all of it, with each choice's whole reason. `when` is for one that was answered.
  choicesCard(t, ask, answer, { address, app } = {}, when = "") {
    const last = this.lastNote(ask, answer), went = (option) => Boolean(answer.sent) && answer.pick === option.letter, lost = (option) => Boolean(answer.sent && answer.pick) && answer.pick !== option.letter;
    return v_flex().gap(10).child(v_flex().child(div().font_semibold().child(ask.id ? `${ask.id}. ${ask.title}` : ask.title)).when(Boolean(ask.who || when), (el) => el.child(h_flex().items_center().text_color(lookOf(t).faint).children(ask.who ? [div().flex_none().child("Asked by\u00a0"), ...harnessIcon(t, "asked-by", app, Boolean(address)).map((el) => el.mr(NAME_GAP)), div().min_w(0).truncate().child(ask.who)] : []).children(when ? [div().flex_none().child(ask.who ? `\u00a0\u00b7 ${when}` : when)] : []))))
      .children(ask.options.map((option) => h_flex().gap(GAP).items_start()
        .when(ask.options.some(went), (el) => el.child(checkMark(t, went(option), ICON, CARD_LINE)))
        .child(div().w(LETTER_PX).flex_none().text_color(lookOf(t).faint).child(option.letter))
        .child(v_flex().flex_1().min_w(0)
          .child(h_flex().gap(GAP).items_start().child(div().flex_1().min_w(0).when(Boolean(option.label) && !lost(option), (el) => el.font_medium()).when(lost(option), (el) => el.text_color(t.muted)).child(option.label || whole(option)))
            .when((option.recommended || answer.pick === option.letter) && !went(option), (el) => el.child(div().flex_none().text_color(lookOf(t).faint).child(answer.pick === option.letter ? "Your pick" : "Recommended"))))
          .when(Boolean(option.label && option.why), (el) => el.child(div().text_color(t.muted).child(whole(option))))
          // With what it came with, once that went.
          .when(went(option) && Boolean(answer.note?.trim()), (el) => el.child(div().text_color(t.muted).child(`Your note: ${answer.note.trim()}`))))))
      // An answer in your own words, as its row has it.
      .when(Boolean(answer.own), (el) => el.child(choiceRow(t, answer.own, { wide: ICON, high: CARD_LINE, gap: GAP }, (words) => div().child(words))))
      .when(Boolean(answer.note?.trim()) && !answer.own && !ask.options.some(went), (el) => el.child(div().text_color(t.muted).child(`Your note: ${answer.note.trim()}`)))
      .when(Boolean(last), (el) => el.child(div().text_color(t.muted).child(last)));
  }

  choice(t, group, ask, option, name, on, room, { sent, note }) {
    const only = option.label || option.why, locked = this.answering.sending(group), picked = Boolean(sent) && on, beside = option.recommended && !picked && !twoLines(only, TEXT, room - TAG_PX).rest, first = option.why || only;
    // Shortened where the whole word would be left on a line by itself.
    const lead = !option.recommended || beside || picked ? "" : twoLines(`Recommended: ${first}`, TEXT, room).first.length > "Recommended:".length ? "Recommended: " : "Rec: ";
    // This is where you choose, so nothing here is cut.
    const wrapped = (text) => div().min_w(0).line_height(`${LINE_PX}px`).child(text), why = option.label && option.why ? lead + option.why : "";
    return h_flex().id(`choice-${name}-${option.letter}`).px(7).py(4).gap(GAP).items_start().rounded(lookOf(t).corner)
      // A pick is outlined as Docs outlines it, since the fill alone is what any selected row has.
      .border_1().border_color(`${t.foreground}00`)
      .when(!locked, (el) => el.map(lights(t, `choice-${name}-${option.letter}`, { radius: lookOf(t).corner - 1, color: on ? NO_FILL : t.hover })))
      .relative().child(div().id(`choice-${name}-${option.letter}-picked`).absolute().top(-1).left(-1).right(-1).bottom(-1).rounded(lookOf(t).corner).border_1().border_color(`${t.foreground}90`).bg(t.selected).opacity(on ? 1 : 0).transition("opacity", PICK))
      .when(Boolean(sent) && !on, (el) => el.opacity(0.6)) // As Docs quiets what wasn't picked.
      .when(Boolean(option.more), (el) => el.map(tipOn(t, `choice-${name}-${option.letter}-picked`, option.more)))
      .when(!locked, (el) => el.cursor_pointer().on_click((_e, cx) => { this.answering.pick(group, ask, option.letter); cx.notify(); }))
      // On the line its words start, so it shares their baseline. A ring around it drew soft at this size.
      .child(line(option.letter).w(LETTER_PX).flex_none().text_color(on ? t.foreground : lookOf(t).faint).when(on, (el) => el.font_semibold()))
      .child(v_flex().flex_1().min_w(0)
        // A choice can be a whole sentence with no name, which would be a lot of bold.
        .child(h_flex().gap(GAP).items_start().child(wrapped(why ? only : lead + only).flex_1().when(Boolean(option.label), (el) => el.font_medium())).when(beside, (el) => el.child(line("Recommended").flex_none().text_color(lookOf(t).faint)))
          .when(picked, (el) => el.child(h_flex().h(LINE_PX).flex_none().gap(4).items_center().child(svg(`${CHROME}/check.svg`).size(ICON).text_color(t.ansi2)).child(line("Picked").font_medium()))))
        .when(Boolean(why), (el) => el.child(wrapped(why).text_color(t.muted)))
        .when(picked && Boolean(note?.trim()), (el) => el.child(wrapped(`Your note: ${note.trim()}`).id(`note-${name}`).mt(4))));
  }

  // What the button under a group's questions says, the longest of these its line has room for, and all of it for resting on it.
  // `open` counts as answered, with its widest letter, or with `without` as not, for what a pick there can't change.
  sendWords(group, room, open = null, without = false) {
    const { answering } = this, answered = answering.waiting(group), waiting = open ? group.asks.filter((ask) => (ask === open ? !without : answered.includes(ask))) : answered, to = ` to ${group.to.name}`;
    const letter = (ask) => (ask === open ? ask.options.map((o) => o.letter).reduce((a, b) => (textPx(b, TEXT) > textPx(a, TEXT) ? b : a)) : answering.answer(ask).pick ?? ""), ids = waiting.map((ask) => `${ask.id ?? ""}${letter(ask)}`).join(" ");
    const named = waiting.length && waiting.every((ask) => ask.id) ? [`Send ${ids}${to}`, `Send ${ids}`] : [], counted = `Send ${waiting.length === 1 ? "answer" : `${waiting.length} answers`}`;
    // The bar is as wide as a row with no icon.
    return { words: [...named, `${counted}${to}`].find((words) => !twoLines(words, TEXT, room + INDENT_PX - BUTTON_PX).rest) ?? counted, whole: named[0] ?? `${counted}${to}` };
  }
  // The words of the link under the last question's choices when it goes beside the button that sends
  // them, or null where even the short ones don't fit and it keeps a line of its own.
  besideSend(group, ask, room) {
    if (ask !== group.asks.at(-1) || !ask.path || this.openIn(group) !== ask) return null;
    // The bar starts 8 further left than the link does. Room for the widest its other side gets while this one is open.
    const others = this.answering.waiting(group).some((one) => one !== ask), widest = Math.max(...(others ? [false, true] : [false]).map((without) => BUTTON_PX + textPx(this.sendWords(group, room, ask, without).words, TEXT)), ...NOT_YET.map((words) => textPx(words, TEXT))), left = room - (this.lead - ICON - 2) + 8 - widest - GAP - LINK_SIDES;
    return OWN_WORDS.find((words) => textPx(words, TEXT) <= left) ?? null;
  }

  // Under a group's questions while one is open or something is picked: one button, with what goes out and to whom,
  // or until there is something, a quiet line as tall that says to pick.
  // `alone` is for the one kept at the bottom edge, away from the questions.
  sendBar(t, group, room, alone = false) {
    const { answering } = this, waiting = answering.waiting(group), sending = answering.sending(group), failed = answering.failed?.group === group.id ? answering.failed.text : null;
    if (!this.sends(group)) return null;
    const asked = this.openIn(group), { solidSide, faint, corner } = lookOf(t), { words, whole } = waiting.length || sending || !asked ? this.sendWords(group, room) : { words: NOT_YET[answering.answer(asked).sent ? 1 : 0] }, last = group.asks.at(-1), link = !alone && last ? this.besideSend(group, last, room) : null;
    return v_flex().id(`send-bar-${group.id}`).flex_none().px(8).pt(4).pb(8).gap(6)
      .when(waiting.length > 0 || sending || Boolean(asked), (bar) => bar.child(h_flex().h(ROW).gap(GAP).items_center().justify_end().when(Boolean(link), (el) => el.child(this.docLink(t, nameOfAsk(group, last), last, link).ml(this.lead + 6 - 8).flex_1().min_w(0)))
        .child(!waiting.length && !sending ? div().id(`send-none-${group.id}`).flex_none().text_color(faint).child(words)
        // Its lower edge is what stands it up from the page, and goes as it's pressed.
        : h_flex().id(`send-${group.id}`).h(ROW).px(11).max_w_full().when(Boolean(link), (b) => b.flex_none()).items_center().rounded(corner).font_medium().bg(t.solid).text_color(t.solid_foreground).when(Boolean(solidSide), (b) => b.border_b(2).border_color(solidSide))
        .when(sending, (b) => b.opacity(0.6)).when(!sending, (b) => b.cursor_pointer().map(tipOn(t, `send-${group.id}${alone ? "-kept" : ""}`, whole)).map(lights(t, `send-${group.id}${alone ? "-kept" : ""}`, { color: `${t.background}24`, press: `${t.background}3d` })).active((s) => (solidSide ? s.top(1).border_color(t.solid) : s.top(1))).on_click((_e, cx) => { cx.spawn((cx) => answering.send(group, cx)); }))
        .child(div().min_w(0).truncate().child(sending ? "Sending…" : words)))))
      .when(Boolean(failed), (el) => el.child(div().id(`send-failed-${group.id}`).text_color(t.ansi9).line_height(`${LINE_PX}px`).child(failed)));
  }

  doc(t, doc, now, apart, room) {
    // One sent back and asked again says so, since the doc's own line is from before the answers.
    const asked = (shared(DOC_QUESTIONS) ?? []).find((one) => one.path === doc.path), asker = asked?.to, owner = this.owner(doc.path, asker?.name, asker?.address);
    const back = asked ? asked.questions.filter((q) => q.id && answersTo(asked).said[q.key]?.returned).map((q) => q.id) : [];
    const ask = back.length ? `Stopped with the same choices for ${back.join(" and ")}` : doc.ask.replaceAll("`", "");
    return h_flex().id(`needs-${doc.path}`).px(8).py(6).gap(6).when(apart, (el) => el.mt(APART)).flex_none().items_start().rounded(lookOf(t).corner).cursor_pointer()
      .map(lights(t, `needs-${doc.path}`)).map(tipOn(t, `needs-${doc.path}`, `${owner.name ? `${owner.name}: ` : ""}${doc.title}. ${ask}`)).on_click((_e, cx) => this.leave(cx, () => openDoc(doc.path)))
      .child(this.mark(svg("mods/tc-docs/file-text.svg").size(ICON).text_color(t.ansi9))) // Red as it is in Docs, since blue is for what's new.
      .child(v_flex().flex_1().min_w(0)
        .child(h_flex().gap(GAP).child(line(doc.title).flex_1().min_w(0)).child(line(day(doc.at, { now })).id(`saved-${doc.path}`).map(tipOn(t, `saved-${doc.path}`, `Saved ${moment(doc.at)}`)).flex_none().text_color(lookOf(t).faint)))
        .child(this.says(t, doc.path, owner, ask, room, { most: 1 })));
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

// What HQ says in its `holding` file while it starts nothing new, like "until 3:40pm". Null without one.
export const heldFor = (file) => file?.split("\n")[0].trim().slice(0, 80) || null;
// Opens the folded sidebar with the Inbox open.
const unfold = () => { localStorage.setItem(FOLDED, "false"); toggleSidebar(); };
// Whether it has rows to fold.
const listed = ({ stopped, groups, docs, older }) => stopped.length + groups.length + docs.length + older > 0;
const idOf = (group, ask) => `${group.id}|${ask.boardKey ?? ask.key}`;
// Its row in the list, named as the row's element is, which its words aren't in.
const rowOf = (group, ask) => `question ${nameOfAsk(group, ask)}`;
// A choice's whole reason, where its first sentence isn't all of it.
const whole = (option) => option.more ?? option.why;
// A question's number, or how many wait. On a question it takes an icon's place, where two digits
// fit, so every question's words start on one column; a third widens it. The widest two run a
// pixel over, into the gap, so they're kept on one line.
const number = (t, n, color = t.ansi9) => div().flex_none().whitespace_nowrap().h(LINE_PX).line_height(`${LINE_PX}px`).font_semibold().text_color(color).child(String(n));
// The Docs sidebar row opens it, where the person has the page set to open.
// At one question, for a row that has one.
const openDoc = (path, ask = null) => run(`tc-docs.read=${path}${ask ? `#${ask.id ?? ask.key}` : ""}`);
