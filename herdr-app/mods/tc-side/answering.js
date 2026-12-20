// Answering in the sidebar: the open questions with their choices, what was picked, and the
// message that sends it. HQ's come from its board and go to HQ; a doc's come from the Docs
// page's row and go to the session that asked. A doc question's answer is kept where Docs keeps
// it, so either place shows what the other picked. inbox.js draws them.

import { hc, run, setShared, shared } from "herdr";
import { answerText, isAnswered } from "./shared/answer-text.js";
import { answersTo, isChanged, keepAnswers, say, sendUnderWay, unchanged, SEND_LIMIT } from "./shared/doc-answers.js";
import { asksNow, DOC_QUESTIONS } from "./shared/docs-page.js";
import { logDecision } from "./shared/decided.js";
import { sendFailure } from "./shared/send.js";

// More than this is a form, and a page has the room for one: four closed questions are about as
// tall as three agents.
const MOST = 4;
// How long a doc's answered questions stay to say they went, once the doc has stopped asking.
const SENT_SHOWN_MS = 60000;

// For HQ's questions: the answers to those no doc asks, and for the others which doc question
// each one is, so its answer, which Docs keeps, is still found once the session has taken the
// question out of the doc: { said: { [board key]: { pick, note, sent, was } }, links: { [board key]:
// { doc, key, options } }, sending: { [group]: when it began } }.
const OWN = "tc.side.answers";
const own = () => ({ said: {}, links: {}, sending: {}, ...shared(OWN) });
const keepOwn = (change) => setShared(OWN, { ...own(), ...change });
const without = (all, key) => { const { [key]: _gone, ...rest } = all; return rest; };

// The choices' words are in it, so a pick never moves to a choice that now says something else.
const boardKeyOf = (q) => [q.number, q.text, ...q.options.map((o) => o.letter + o.label)].join("|");
// Whether a letter picked from one list of choices names the same one in another, which the board and
// the doc each word for themselves: the choice there with the most of its words has that letter.
const wordsOf = (o) => new Set(o.label.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu));
function sameChoice(letter, from, to) {
  const words = wordsOf(from.find((o) => o.letter === letter) ?? { label: "" }), shares = to.map((o) => [...wordsOf(o)].filter((word) => words.has(word)).length), most = Math.max(0, ...shares);
  return most > 0 && shares.filter((n) => n === most).length === 1 && to[shares.indexOf(most)].letter === letter;
}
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
    const others = docs.filter((doc) => !named.has(doc.path) && doc.whole && doc.to.address && doc.questions.length <= MOST
      && ((doc.needs && asksNow(doc.at)) || doc.questions.map((q) => answersTo(doc).said[q.key]).some((a) => now - a?.sent < SENT_SHOWN_MS || isChanged(a))));
    return [
      ...(board.length ? [{ id: "hq", to: hq, title: null, asks: board }] : []),
      ...others.map((doc) => ({ id: doc.path, to: doc.to, title: doc.title, asks: doc.questions.map((q) => ({ ...q, who: doc.to.name, doc, path: doc.path })) })),
    ];
  }

  // Whether the doc at `path` asks something, not answered yet, that none of these groups does.
  // One the board names with no question of the same number is taken to ask what the board does.
  asksMore(path, groups) {
    const doc = (shared(DOC_QUESTIONS) ?? []).find((d) => d.path === path), asks = groups.flatMap((group) => group.asks).filter((ask) => ask.path === path), shown = (q) => asks.some((ask) => ask.key === q.key || (ask.boardKey && ask.id === q.id));
    return Boolean(doc?.needs) && doc.questions.some(shown) && doc.questions.some((q) => !shown(q) && !answersTo(doc).said[q.key]?.sent);
  }

  answer(ask) { return (ask.doc ? answersTo(ask.doc) : own()).said[ask.key] ?? {}; }
  keep(ask, value) {
    if (ask.doc) say(ask.doc, ask, value);
    else keepOwn({ said: { ...own().said, [ask.key]: value } });
  }
  // Notes which doc question each of the board's is, with the choices its letters were picked from. One
  // answered before Docs had read its doc moves there, less a pick whose letter is another choice there.
  link(groups) {
    // Not during a send, which looks for each answer where it was.
    for (const ask of groups.filter((group) => !this.sending(group)).flatMap((group) => group.asks)) {
      if (!ask.boardKey || !ask.doc) continue;
      const { said, links } = own(), link = links[ask.boardKey], early = said[ask.boardKey];
      if (early && !isAnswered(this.answer(ask))) this.keep(ask, early.sent || !early.pick || sameChoice(early.pick, ask.board, ask.options) ? early : { ...early, pick: null });
      if (early || link?.doc !== ask.doc.key || link.key !== ask.key) keepOwn({ said: without(said, ask.boardKey), links: { ...links, [ask.boardKey]: { doc: ask.doc.key, key: ask.key, options: ask.options } } });
    }
  }
  // What is kept for the board, without the questions it no longer asks.
  forget(questions) {
    const asked = new Set(questions.map(boardKeyOf)), { said, links } = own(), left = (all) => Object.fromEntries(Object.entries(all).filter(([key]) => asked.has(key)));
    if ([said, links].some((all) => Object.keys(all).some((key) => !asked.has(key)))) keepOwn({ said: left(said), links: left(links) });
  }

  sending(group) {
    return this.outgoing.has(group.id) || Date.now() - (own().sending[group.id] ?? 0) < SEND_LIMIT || group.asks.some((ask) => ask.doc && sendUnderWay(ask.doc));
  }
  // Says a send is still under way, or over, to Docs and to another window's sidebar.
  markSending(group, at) {
    keepOwn({ sending: { ...own().sending, [group.id]: at } });
    for (const doc of docsOf(group)) keepAnswers(doc, { sending: at });
  }
  renew() { for (const group of this.outgoing.values()) this.markSending(group, Date.now()); }

  waiting(group) { return group.asks.filter((ask) => { const a = this.answer(ask); return isAnswered(a) && !a.sent; }); }
  // A question already sent can be answered again: a new pick waits to be sent like the first,
  // and taking it back, or picking what was sent, leaves the answer that went.
  pick(group, ask, letter) {
    if (this.sending(group)) return;
    const { pick, note, sent, was: before } = this.answer(ask), was = sent ? { pick, note, sent } : before ?? null;
    if (sent && pick === letter) return;
    this.failed = null;
    const back = was && (pick === letter || was.pick === letter), words = (n) => (n ?? "").trim();
    // A note written since still has to go.
    this.keep(ask, back && words(note) === words(was.note) ? { ...was, copied: null, was: null } : { pick: back ? was.pick : pick === letter ? null : letter, note, sent: null, copied: null, was });
  }
  // HQ reads a letter by its board, so where the doc's is another choice the answer says which.
  spelled(ask, { pick }) { return ask.board && ask.doc && pick && !sameChoice(pick, ask.board, ask.options) ? { ...ask, says: ask.options.find((o) => o.letter === pick)?.label } : ask; }
  leftToRecommend(group) { return group.asks.filter((ask) => !isAnswered(this.answer(ask)) && recommended(ask)); }
  recommend(group) { for (const ask of this.leftToRecommend(group)) this.pick(group, ask, recommended(ask).letter); }

  async send(group, cx) {
    const list = this.waiting(group);
    if (!list.length || this.sending(group)) return;
    const now = () => Object.fromEntries(list.map((ask) => [ask.key, this.answer(ask)])), went = now();
    this.failed = null;
    this.link([group]); // The session may take a question out of its doc as soon as it has the answer.
    this.outgoing.set(group.id, group);
    this.markSending(group, Date.now());
    cx.notify();
    try {
      const result = await hc(["send", group.to.address, answerText(group.title, list.map((ask) => this.spelled(ask, went[ask.key])), went, "in the sidebar")]);
      if (result.code !== 0) throw new Error(sendFailure(result));
      const at = Date.now();
      for (const ask of list.filter(unchanged(went, now()))) this.keep(ask, { pick: went[ask.key].pick, note: went[ask.key].note, sent: at, copied: null, was: null });
      if (this.opened?.startsWith(`${group.id}|`)) this.opened = null;
      const paths = new Set(list.map((ask) => ask.path).filter(Boolean));
      cx.spawn(() => logDecision(list, went, { by: list.every((ask) => ask.who === list[0].who) ? list[0].who : group.to.name, path: paths.size === 1 ? [...paths][0] : null }));
      // Docs decides whether the doc still asks for anything.
      for (const path of new Set(group.asks.filter((ask) => ask.doc).map((ask) => ask.path))) run(`tc-docs.answered=${path}`);
    } catch (e) {
      this.failed = { group: group.id, text: `Couldn't send to ${group.to.name}: ${e?.message ?? e}. Your answers are still here.` };
    }
    this.outgoing.delete(group.id);
    this.markSending(group, null);
    cx.notify();
  }
}

const docsOf = (group) => [...new Map(group.asks.filter((ask) => ask.doc).map((ask) => [ask.doc.key, ask.doc])).values()];
