// Answering in the sidebar: the open questions with their choices, what was picked, and the
// message that sends it. HQ's come from its board and go to HQ; a doc's come from the Docs
// page's row and go to the session that asked. A doc question's answer is kept where Docs keeps
// it, so either place shows what the other picked. inbox.js draws them.

import { hc, run, setShared, shared } from "herdr";
import { answerText, inDoc, isAnswered, sameChoice, says } from "./shared/answer-text.js";
import { BOARD_ANSWERS as OWN, answersTo, isChanged, keepAnswers, leaveEarly, merged, say, sendUnderWay, sentAs, unchanged, SEND_LIMIT } from "./shared/doc-answers.js";
import { asksNow, DOC_QUESTIONS } from "./shared/docs-page.js";
import { keyOf, slash } from "./shared/docs-open.js";
import { logDecision } from "./shared/decided.js";
import { cameBack, hasBegun, hasStopped, isOut, isReworded, reworking, lastSaidOf, went as sentNow } from "./shared/sent-back.js";
import { sendFailure } from "./shared/send.js";

// When the newest answer typed in chat that was taken here was given, so none is taken twice.
const HEARD = "tc.side.heard";

// More than this is a form, and a page has the room for one: four closed questions are about as
// tall as three agents.
const MOST = 4;
// How long a doc's answered questions stay to say they went, once the doc has stopped asking.
const SENT_SHOWN_MS = 60000;

// For HQ's questions: the answers to those no doc asks, and for the others which doc question
// each one is, so its answer, which Docs keeps, is still found once the session has taken the
// question out of the doc: { said: { [board key]: { pick, note, sent, was } }, links: { [board key]:
// { doc, key, options } }, sending: { [group]: when it began } }.
const own = () => ({ said: {}, links: {}, sending: {}, ...shared(OWN) });
const keepOwn = (change) => setShared(OWN, { ...own(), ...change });
const without = (all, key) => { const { [key]: _gone, ...rest } = all; return rest; };

// The choices' words are in it, so a pick never moves to a choice that now says something else.
const boardKeyOf = (q) => [q.number, q.text, ...q.options.map((o) => o.letter + o.label)].join("|");
const asBoard = (q) => ({ id: q.number, title: q.text, options: q.options });
// What each session is on another round of, by its address or its name.
export const beingRedone = () => reworking(own().said);
const recommended = (ask) => ask.options.find((o) => o.recommended);

export class Answering {
  constructor() { this.outgoing = new Map(); this.failed = null; this.opened = null; }

  // The groups of questions, each sent as one message: { id, to, title, asks }, and the paths of
  // the docs drawn this way. `questions` are the board's, and `hq` is { address, name }.
  groups(questions, hq) {
    const docs = shared(DOC_QUESTIONS) ?? [], { links } = own(), now = Date.now(), named = new Set(questions.map((q) => q.doc).filter(Boolean));
    const board = questions.map((q) => {
      const doc = q.doc && docs.find((d) => d.path === q.doc), found = doc && doc.questions.find((d) => d.id === q.number);
      const boardKey = boardKeyOf(q), link = links[boardKey], went = link && answersTo({ key: link.doc }).said[link.key];
      // Once its answer went, it stays the question that was answered, however the doc words it since.
      const use = found && !(went?.sent || isChanged(went)) ? { doc: doc.key, key: found.key } : link;
      return { id: q.number, who: q.who, title: q.text, options: (found && found.key === use.key ? found.options : use === link && link?.options) || q.options, board: q.options, doc: use ? { key: use.doc } : null, path: q.doc, key: use?.key ?? boardKey, boardKey };
    });
    const others = docs.filter((doc) => !named.has(doc.path) && doc.whole && doc.to.address && !doc.to.guessed && doc.questions.length <= MOST
      // One with nothing left to answer asks for something else, which its own row says.
      && ((doc.needs && asksNow(doc.at) && doc.questions.some((q) => !answersTo(doc).said[q.key]?.sent)) || doc.questions.map((q) => answersTo(doc).said[q.key]).some((a) => now - a?.sent < SENT_SHOWN_MS || isChanged(a))));
    return [
      ...(board.length ? [{ id: "hq", to: hq, title: null, asks: board }] : []),
      ...others.map((doc) => ({ id: doc.path, to: doc.to, title: doc.title, asks: doc.questions.map((q) => ({ ...q, who: doc.to.name, doc, path: doc.path })) })),
    ];
  }

  // Whether the doc at `path` asks something, not answered yet, that none of these groups does.
  // One the board names with no question of the same number is taken to ask what the board does.
  // One with questions Docs couldn't read may ask any of them, so it keeps its row while it asks.
  asksMore(path, groups) {
    const doc = (shared(DOC_QUESTIONS) ?? []).find((d) => d.path === path), asks = groups.flatMap((group) => group.asks).filter((ask) => ask.path === path), shown = (q) => asks.some((ask) => ask.key === q.key || (ask.boardKey && ask.id === q.id));
    return Boolean(doc?.needs) && (!doc.whole || (doc.questions.some(shown) && doc.questions.some((q) => !shown(q) && !answersTo(doc).said[q.key]?.sent)));
  }

  // An answer from before Docs had read its doc, with what the doc has for it, until link moves it there.
  early(ask) {
    const early = ask.doc && ask.boardKey && own().said[ask.boardKey];
    return early ? merged(answersTo(ask.doc).said[ask.key], inDoc(early, ask.board, ask.options)) : null;
  }
  answer(ask) {
    const answer = this.early(ask) ?? (ask.doc ? answersTo(ask.doc) : own()).said[ask.key] ?? {};
    // A copy went wherever it was pasted, never to HQ, which still waits for the answer.
    return ask.boardKey && answer.sent && answer.copied ? { ...answer, sent: null, copied: null } : answer;
  }
  told(ask) { return lastSaidOf((ask.doc ? answersTo(ask.doc) : own()).said, ask.key, ask.id); }
  keep(ask, value) {
    if (ask.doc) say(ask.doc, ask, value);
    else keepOwn({ said: { ...own().said, [ask.key]: value } });
  }
  // Notes which doc question each of the board's is, with the choices its letters were picked from. One
  // answered before Docs had read its doc moves there. Where its letter is another choice there, a pick
  // is asked again, and one that already went stays as the words it was, never as that other choice.
  link(groups) {
    // Not during a send, which looks for each answer where it was.
    for (const ask of groups.filter((group) => !this.sending(group)).flatMap((group) => group.asks)) {
      if (!ask.boardKey || !ask.doc) continue;
      const { said, links } = own(), link = links[ask.boardKey], early = this.early(ask);
      if (early) {
        this.keep(ask, early);
        if ((early.sent || isChanged(early)) && ask.path) tellDocs(`changed=${ask.path}`);
      }
      if (said[ask.boardKey] || link?.doc !== ask.doc.key || link.key !== ask.key) keepOwn({ said: without(said, ask.boardKey), links: { ...links, [ask.boardKey]: { doc: ask.doc.key, key: ask.key, options: ask.options } } });
    }
  }
  // What is kept for the board, without the questions it no longer asks.
  forget(questions) {
    this.reword(questions);
    const asked = new Set(questions.map(boardKeyOf)), { said, links } = own(), left = (all) => Object.fromEntries(Object.entries(all).filter(([key]) => asked.has(key)));
    // One asked again under its number, with other choices, has no answer now, which a doc that asks for it has to hear.
    const again = questions.filter((q) => !said[boardKeyOf(q)] && !links[boardKeyOf(q)] && Object.entries(said).some(([key, one]) => !asked.has(key) && (one.sent || one.told) && String(one.asked?.id) === String(q.number)));
    if ([said, links].some((all) => Object.keys(all).some((key) => !asked.has(key)))) keepOwn({ said: { ...left(said), ...Object.fromEntries(again.map((q) => [boardKeyOf(q), { pick: null, note: null, sent: null, asked: { id: q.number }, told: lastSaidOf(said, boardKeyOf(q), q.number) }])) }, links: left(links) });
  }

  // One HQ words another way keeps the answer that went, while its number and its choices are the same.
  reword(questions) {
    const { said } = own(), kept = Object.values(said).filter((answer) => answer.sent && answer.asked?.of);
    const again = questions.filter((q) => !said[boardKeyOf(q)]).map((q) => [boardKeyOf(q), kept.find((answer) => isReworded(answer.asked, asBoard(q)))]).filter(([, answer]) => answer);
    if (again.length) keepOwn({ said: { ...said, ...Object.fromEntries(again) } });
  }
  // One sent back asks again once its session stops with the same choices. A doc's own is up to Docs.
  follow(groups) {
    for (const group of groups) for (const ask of group.asks.filter((one) => !one.doc)) {
      const answer = this.answer(ask);
      if (!isOut(answer)) continue;
      const begun = hasBegun(answer);
      if (begun !== Boolean(answer.asked?.begun)) this.keep(ask, { ...answer, asked: { ...answer.asked, begun } });
      if (hasStopped({ ...answer, asked: { ...answer.asked, begun } })) this.keep(ask, cameBack(answer));
    }
  }

  // Takes the answers typed in chat, which bin/activity.mjs wrote in the log, as if they had gone from here.
  // `answers` are the log's, the oldest first, and `groups` what is asked now.
  hear(answers, groups) {
    const last = shared(HEARD) ?? 0, fresh = answers.filter((one) => one.typed && one.at > last);
    if (!fresh.length) return;
    setShared(HEARD, fresh.at(-1).at);
    const board = groups.find((group) => group.id === "hq")?.asks ?? [], docs = shared(DOC_QUESTIONS) ?? [], told = new Set();
    for (const { id, key, title, pick, note, doc, to, typed, at } of fresh) {
      const path = doc && slash(doc), said = { pick: pick || null, note };
      // HQ's board asked it, or else the doc did, whether or not HQ's board asks it too.
      const ask = key === `board-${id}` ? board.find((one) => one.id === id) : path && { doc: { key: keyOf(path) }, key, path, id: id || null, title, options: docs.find((one) => one.path === path)?.questions.find((q) => q.key === key)?.options ?? [] };
      if (!ask || (this.answer(ask).sent ?? 0) >= at) continue;
      this.keep(ask, sentNow(ask, said, { at, to: to || typed, who: ask.boardKey ? ask.who : null, via: ask.boardKey ? true : Boolean(to) && to !== typed }));
      if (ask.doc && ask.path) told.add(ask.path);
    }
    for (const path of told) tellDocs(`answered=${path}`);
  }

  sending(group) {
    return this.outgoing.has(group.id) || Date.now() - (own().sending[group.id] ?? 0) < SEND_LIMIT || docsOf(group).some(sendUnderWay);
  }
  // Says a send is still under way, or over, to Docs and to another window's sidebar. A board
  // question's doc is held by its path too, since Docs may read the doc for the first time during
  // the send, and could then send the same pick. `id` names the send, so a doc moved during it is found.
  markSending({ group, id }, at) {
    keepOwn({ sending: { ...own().sending, [group.id]: at } });
    for (const doc of docsOf(group)) for (const place of sentAs(doc, id)) keepAnswers(place, { sending: at, sendId: at && id });
  }
  renew() { for (const going of this.outgoing.values()) this.markSending(going, Date.now()); }

  waiting(group) { return group.asks.filter((ask) => { const a = this.answer(ask); return isAnswered(a) && !a.sent; }); }
  // A question already sent can be answered again: a new pick waits to be sent like the first,
  // and taking it back, or picking what was sent, leaves the answer that went.
  pick(group, ask, letter) {
    // `asked` stays on one of the board's, since a doc that asks for its number finds it by that.
    if (this.sending(group)) return;
    const { pick, note, words: went, sent, was: before, asked, told } = this.answer(ask), which = !ask.doc && asked && { asked, ...(told && { told }) }, was = sent ? { pick, note, words: went, sent, ...which } : before ?? null;
    if (sent && pick === letter) return;
    this.failed = null;
    const back = was && (pick === letter || was.pick === letter), words = (n) => (n ?? "").trim();
    // A note written since still has to go.
    this.keep(ask, back && words(note) === words(was.note) ? { ...was, copied: null, was: null } : { pick: back ? was.pick : pick === letter ? null : letter, note, words: null, sent: null, copied: null, was, back: false, returned: false, ...which });
    // Docs marked the doc done once this went, so it asks again there, or is done again once the change is taken back.
    if (was && ask.doc && ask.path) tellDocs(`changed=${ask.path}`);
  }
  // HQ reads a letter by its board, so where the doc's is another choice the answer says which.
  spelled(ask, { pick }) { return ask.board && ask.doc && pick && !sameChoice(pick, ask.board, ask.options) ? { ...ask, says: says(ask.options, pick) } : ask; }
  leftToRecommend(group) { return group.asks.filter((ask) => !isAnswered(this.answer(ask)) && recommended(ask)); }
  recommend(group) { for (const ask of this.leftToRecommend(group)) this.pick(group, ask, recommended(ask).letter); }

  async send(group, cx) {
    const list = this.waiting(group);
    if (!list.length || this.sending(group)) return;
    const went = Object.fromEntries(list.map((ask) => [ask.key, this.answer(ask)])), going = { group, id: `side-${Date.now()}-${Math.random()}` };
    this.failed = null;
    this.link([group]); // The session may take a question out of its doc as soon as it has the answer.
    this.outgoing.set(group.id, going);
    this.markSending(going, Date.now());
    cx.notify();
    try {
      const result = await hc(["send", group.to.address, answerText(group.title, list.map((ask) => this.spelled(ask, went[ask.key])), went, "in the sidebar")]);
      if (result.code !== 0) throw new Error(sendFailure(result));
      const at = Date.now();
      for (const ask of list) for (const doc of ask.doc ? sentAs(ask.doc, going.id) : [null]) {
        const there = doc ? { ...ask, doc } : ask;
        if (unchanged(went, { [ask.key]: this.answer(there) })(ask)) this.keep(there, sentNow(ask, { pick: went[ask.key].pick, note: went[ask.key].note }, { at, ...toldOf(ask, group) }));
      }
      // Docs takes these as it reads their doc, or it could send them again, and the doc would ask on.
      for (const ask of list) if (ask.path && !ask.doc) for (const place of sentAs({ key: keyOf(slash(ask.path)) }, going.id)) {
        leaveEarly(place, ask.id, sentNow(ask, { pick: went[ask.key].pick, note: went[ask.key].note }, { at, ...toldOf(ask, group) }), ask.board);
        tellDocs(`changed=${place.key}`);
      }
      if (this.opened?.startsWith(`${group.id}|`)) this.opened = null;
      const paths = new Set(list.map((ask) => ask.path).filter(Boolean));
      cx.spawn(() => logDecision(list, went, { by: list.every((ask) => ask.who === list[0].who) ? list[0].who : group.to.name, to: group.to.address, path: paths.size === 1 ? [...paths][0] : null }));
      // Docs decides whether the doc still asks for anything.
      for (const path of new Set(group.asks.filter((ask) => ask.doc).flatMap((ask) => sentAs(ask.doc, going.id).map(({ key }) => (key === ask.doc.key ? ask.path : key))))) tellDocs(`answered=${path}`);
    } catch (e) {
      this.failed = { group: group.id, text: `Couldn't send to ${group.to.name}: ${e?.message ?? e}. Your answers are still here.` };
    }
    this.outgoing.delete(group.id);
    this.markSending(going, null);
    cx.notify();
  }
}

// Who an answer went to, and whose question it is where HQ asked it for another session.
const toldOf = (ask, group) => ({ to: group.to.address, who: ask.boardKey ? ask.who : null, via: Boolean(ask.boardKey) });
// What was picked or sent is kept already, so with no Docs row to hear this, nothing here has failed.
function tellDocs(words) { try { run(`tc-docs.${words}`); } catch (e) { console.log(`tc-side: Docs didn't hear ${words}: ${e?.message ?? e}`); } }
// The docs a group's questions are in, by the doc Docs read or else the path the board names.
const docsOf = (group) => [...new Map(group.asks.map((ask) => ask.doc ?? (ask.path && { key: keyOf(slash(ask.path)) })).filter(Boolean).map((doc) => [doc.key, doc])).values()];
