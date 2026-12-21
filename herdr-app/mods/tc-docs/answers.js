// Answering a doc's questions on the doc: its choices as cards to pick from, a note under each
// question, and a bar that sends every answer as one message to the session that asked.
// questions.js finds the questions and store.js keeps what was picked.

import { div } from "gpui-kit";
import { h_flex, v_flex, TextView, Textarea, TextareaState } from "gpui-base";
import { hc, run, shared, setShared, terminals } from "herdr";
import { needsYou, taskName, when } from "./docs.js";
import { questionsIn, missedSome, isAnswered, answerText } from "./questions.js";
import { state, setDone, askAgain } from "./store.js";
import { plain } from "./shared/markdown.js";
import { sessionFinder } from "./shared/doc-session.js";
import { isAgent, sessionName } from "./shared/sessions.js";
import { answersTo, isChanged, keepAnswers, say, sendUnderWay, merged, sentAs, takeEarly, unchanged, SEND_LIMIT } from "./shared/doc-answers.js";
import { inDoc } from "./shared/answer-text.js";
import { DOC_QUESTIONS } from "./shared/docs-page.js";
import { logDecision } from "./shared/decided.js";
import { sendFailure } from "./shared/send.js";
import { figures } from "./shared/figures.js";
import { textPx } from "./shared/lines.js";

// How strong a picked choice's fill is, in hex: under 3%, since its border and its letter already say it.
const PICKED = "07";
const NOTE_ROWS = 8, NOTE_IDLE = 500; // How long typing rests before a note is kept, in ms.
const nameOf = (terminal) => sessionName(terminal, terminal.cwd ?? "") || terminal.address;

// The session asking, as its terminal says it: what a wait command names is remembered, so the
// bar can still say who it was once it has closed. One already closed is remembered too, or its
// answers would go to another session that calls the doc its plan.
export function askedBy(doc, address) {
  const terminal = terminals().find((t) => t.address === address), known = answersTo(doc).from;
  keepAnswers(doc, { from: { address, name: terminal ? nameOf(terminal) : known?.address === address ? known.name : null } });
}

// Who the answers go to: the session that asked, or, when none said so, the one the doc's header
// links to. `address` is null for one that has closed or was never known, and `guessed` is set for
// one found only by its name.
export function asker(doc, sessions = null) {
  const { from } = answersTo(doc);
  if (!from) { const own = (sessions ?? sessionFinder()).of(doc, taskName(doc)); return own?.address ? own : { address: null, name: null }; }
  const found = terminals().find((t) => t.address === from.address && isAgent(t));
  return found ? { address: found.address, name: nameOf(found) } : { address: null, name: from.name };
}

// The sidebar's row marks a doc done after reading it again, in case this page is closed first or can't.
function tellRow(key, what = "answered") { try { run(`tc-docs.${what}=${key}`); } catch (e) { console.log(`tc-docs: no row to hear that answers went: ${e?.message ?? e}`); } }

// Takes the answers HQ got before this doc was read, so they can't be sent again from here.
export function adopt(doc) {
  if (!answersTo(doc).early) return;
  const questions = questionsIn(doc), taken = takeEarly(doc, questions.map((q) => q.id));
  for (const [id, { answer, options }] of taken) {
    const q = questions.find((q) => q.id === id);
    say(doc, q, merged(answersTo(doc).said[q.key], inDoc(answer, options, choices(q))));
  }
  if (taken.length) tellRow(doc.key, "changed");
}

// A doc stops asking once nothing in it is left to answer.
export function settle(doc) {
  if (!doc) return;
  adopt(doc);
  if (missedSome(doc)) return;
  const questions = questionsIn(doc), { said } = answersTo(doc);
  if (questions.length && questions.every((q) => said[q.key]?.sent)) setDone(doc, true);
}

// What the sidebar can answer. One just answered stays a while, so the sidebar can say it went,
// and one with an answer changed since stays until that's sent.
// A choice's reason goes as its first sentence, `why`, which is what a sidebar row has room for, and
// whole as `more` when there is more of it, for the card that resting on a question opens. Every mod
// reads the shared state, so even that has an end.
const JUST_SENT = 5 * 60000, WHY_MAX = 300, MORE_MAX = 1200;
const reason = (words) => {
  const why = (/^.*?[.!?](?=\s|$)/.exec(words)?.[0] ?? words).slice(0, WHY_MAX);
  return why === words ? { why } : { why, more: words.length > MORE_MAX ? `${words.slice(0, MORE_MAX).trimEnd()}…` : words };
};
const flat = (part) => plain(part.text).replace(/\s+/g, " ").trim();
const choices = (q) => q.options.map((o) => ({ letter: o.letter, label: flat(o.label).replace(/\.$/, ""), ...reason(flat(o.body)), recommended: o.recommended }));
export function publishQuestions(docs) {
  const now = Date.now();
  const asking = docs.map((doc) => {
    adopt(doc);
    const questions = questionsIn(doc), needs = needsYou(doc, state());
    if (!questions.length || (!needs && !questions.some((q) => { const answer = answersTo(doc).said[q.key]; return now - answer?.sent < JUST_SENT || isChanged(answer); }))) return null;
    return { key: doc.key, path: doc.path, title: doc.title, at: doc.at, needs, whole: !missedSome(doc), to: asker(doc),
      questions: questions.map(({ key, id, title, options }) => ({ key, id, title: plain(title), options: choices({ options }) })) };
  }).filter(Boolean);
  if (JSON.stringify(asking) !== JSON.stringify(shared(DOC_QUESTIONS) ?? [])) setShared(DOC_QUESTIONS, asking);
}

// What "Use recommended" and "Copy answers" take side by side: their words, their padding and borders, and the gap.
const PAIR = textPx("Use recommended", 13) + 22 + 12 + textPx("Copy answers", 13) + 28;

export class Answers {
  // `latest` reads the doc again and gives it back, or null once it's gone or when it can't be read.
  constructor(latest) { this.latest = latest; this.outgoing = new Map(); this.busy = 0; this.notes = new Map(); this.failed = null; this.told = null; this.unfolded = new Set(); }

  // The questions to draw as cards: all of them while the doc asks, then only the answered ones.
  // One answered in chat instead goes back to the plain list it was written as.
  shown(doc) {
    const questions = questionsIn(doc);
    if (!questions.length || needsYou(doc, state())) return questions;
    const { said } = answersTo(doc);
    return questions.filter((q) => said[q.key]?.sent);
  }

  // Shared, so a second page showing this doc can't send it again or change a pick on its way.
  sending(doc) { return this.outgoing.has(doc.key) || sendUnderWay(doc); }

  renew() { for (const { doc, id } of this.outgoing.values()) for (const at of sentAs(doc, id)) if (Date.now() - (answersTo(at).sending ?? 0) > SEND_LIMIT / 3) keepAnswers(at, { sending: Date.now() }); }

  noteKey(doc, q) { return `${doc.key}|${q.key}`; }

  // What was picked and written, with a note still being typed.
  said(doc) {
    const { said } = answersTo(doc), now = { ...said };
    for (const q of questionsIn(doc)) {
      const note = this.notes.get(this.noteKey(doc, q));
      if (note?.typed) now[q.key] = { ...now[q.key], note: note.input.value() };
    }
    return now;
  }

  // Herdr makes a text box only outside a render, so each is made as its doc opens. One nobody is
  // typing in follows what another page showing this doc wrote.
  ready(doc) {
    if (!needsYou(doc, state())) return;
    const { said } = answersTo(doc);
    for (const q of questionsIn(doc)) {
      const key = this.noteKey(doc, q), kept = said[q.key]?.note ?? "", known = this.notes.get(key);
      if (known) { if (!known.typed && !known.focused && known.input.value() !== kept) known.input.set_value(kept); continue; }
      const input = TextareaState.new({ placeholder: "Add a note, or answer in your own words", value: kept }), note = { input, focused: false, typed: 0 };
      input.set_auto_grow(1, NOTE_ROWS);
      input.on("change", (_e, cx) => {
        if (input.value() === (answersTo(doc).said[q.key]?.note ?? "")) return;
        note.typed = Date.now(); this.failed = null; cx.notify();
      });
      input.on("focus", (_e, cx) => { note.focused = true; cx.notify(); });
      input.on("blur", (_e, cx) => { note.focused = false; this.keepNotes(doc); cx.notify(); });
      this.notes.set(key, note);
    }
  }

  // Every mod draws again when shared state changes, so a note is kept once the typing rests.
  keepNotes(doc, rested = 0) {
    for (const q of questionsIn(doc)) {
      const note = this.notes.get(this.noteKey(doc, q));
      if (!note?.typed || Date.now() - note.typed < rested) continue;
      note.typed = 0;
      const value = note.input.value(), kept = answersTo(doc).said[q.key];
      if (!kept?.sent) say(doc, q, { note: value });
      // The sidebar sent the answer while this was being typed, so the note still has to go.
      else if (value.trim() !== (kept.note ?? "").trim()) { say(doc, q, { note: value, words: null, sent: null }); askAgain(doc); }
    }
  }
  tick(doc) { adopt(doc); this.keepNotes(doc, NOTE_IDLE); this.ready(doc); }

  pick(doc, q, letter) {
    if (this.sending(doc) || answersTo(doc).said[q.key]?.sent) return;
    this.failed = null;
    say(doc, q, { pick: answersTo(doc).said[q.key]?.pick === letter ? null : letter });
  }

  // The recommended choice for each question with no answer yet.
  leftToRecommend(doc) {
    const said = this.said(doc);
    return questionsIn(doc).filter((q) => !isAnswered(said[q.key]) && q.options.some((o) => o.recommended));
  }
  recommend(doc) { for (const q of this.leftToRecommend(doc)) this.pick(doc, q, q.options.find((o) => o.recommended).letter); }

  waiting(doc) { const said = this.said(doc); return questionsIn(doc).filter((q) => isAnswered(said[q.key]) && !said[q.key].sent); }

  // One message with every answer not sent yet, or a copy of it when nobody is there to get it.
  // The doc stops asking once nothing in it is left to answer.
  async send(doc, cx) {
    if (this.sending(doc) || !needsYou(doc, state())) return;
    adopt(doc);
    this.keepNotes(doc);
    const list = this.waiting(doc), to = asker(doc);
    if (!list.length) return;
    const went = this.said(doc), text = answerText(doc.title, list, went), id = `page-${Date.now()}-${Math.random()}`;
    // The doc can be moved during the send, so the send is kept, and ended, wherever it is by then.
    const over = (change) => { this.outgoing.delete(doc.key); for (const at of sentAs(doc, id)) keepAnswers(at, { sending: null, sendId: null, ...change(at) }); };
    this.failed = null; this.outgoing.set(doc.key, { doc, id }); this.busy++;
    keepAnswers(doc, { sending: Date.now(), sendId: id });
    cx.notify();
    try {
      if (to.address) {
        const result = await hc(["send", to.address, text]);
        if (result.code !== 0) throw new Error(sendFailure(result));
      } else cx.write_to_clipboard(text);
    } catch (e) {
      over(() => ({}));
      this.failed = { key: doc.key, text: `Couldn't send to ${to.name}: ${e?.message ?? e}. Your answers are still here.` };
      this.busy--;
      return cx.notify();
    }
    // They have gone, so nothing past here can say they didn't.
    try {
      const at = Date.now(), places = sentAs(doc, id).map(({ key }) => key);
      over(({ key }) => {
        const now = key === doc.key ? this.said(doc) : answersTo({ key }).said;
        return { said: { ...answersTo({ key }).said, ...Object.fromEntries(list.filter(unchanged(went, now)).map((q) => [q.key, { ...went[q.key], sent: at, copied: !to.address, was: null }])) } };
      });
      this.told = { key: doc.key, text: to.address ? `Sent to ${to.name}` : "Copied" };
      // The session may have added a question meanwhile, so only a doc just read is marked done.
      for (const key of places) tellRow(key);
      let now = null;
      for (const key of places) now = (await this.latest(key, cx)) ?? now;
      settle(now);
      await logDecision(list, went, { by: to.name ?? "", to: to.address, path: now?.path ?? doc.path });
    } catch (e) { console.log(`tc-docs: the answers went, but not everything after: ${e?.message ?? e}`); }
    this.busy--;
    cx.notify();
  }
  // An answer already sent, open again to change and send once more.
  change(doc, q) {
    const { pick, note } = answersTo(doc).said[q.key];
    this.unfolded.delete(this.noteKey(doc, q));
    keepAnswers(doc, { said: { ...answersTo(doc).said, [q.key]: { pick, note } } });
  }

  // ---- drawing

  // The question whose choices block `index` is one of, and which choice it is.
  at(doc, index) {
    for (const question of this.shown(doc)) {
      const nth = question.options.findIndex((o) => o.at === index);
      if (nth >= 0) return { question, nth };
    }
    return null;
  }

  // An answered question is one line with what was picked, and a click shows its choices again.
  // Its first choice draws the line, and the others draw nothing.
  folded(doc, q) { return Boolean(answersTo(doc).said[q.key]?.sent) && !this.unfolded.has(this.noteKey(doc, q)); }
  line(t, doc, q) {
    const key = this.noteKey(doc, q), answer = answersTo(doc).said[q.key], open = this.unfolded.has(key), option = q.options.find((o) => o.letter === answer.pick);
    const says = [option && (plain(option.label.text) || plain(option.body.text)), answer.words, answer.note?.trim()].filter(Boolean).join(" ").replace(/\s+/g, " ");
    return h_flex().id(`answered-${q.key}`).w_full().h(44).px(13).gap(12).items_center().rounded(8).border_1().border_color(t.border).cursor_pointer().tooltip(open ? "Hide the choices" : "Show the choices")
      .hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)).on_click((_e, cx) => { if (open) this.unfolded.delete(key); else this.unfolded.add(key); cx.notify(); })
      .when(Boolean(option), (e) => e.child(this.letter(t, option.letter, true)))
      .child(div().flex_1().min_w(0).truncate().font_medium().text_color(t.foreground).child(says))
      .child(div().flex_none().pt(2).text_size(13).font_medium().text_color(t.dim).child(`${answer.copied ? "Copied" : "Sent"} ${when(answer.sent).replace(/^Y/, "y")}`))
      .when(needsYou(doc, state()), (e) => e.child(h_flex().id(`change-${q.key}`).flex_none().h(28).px(8).mr(-6).items_center().rounded(6).text_size(13).font_medium().text_color(t.muted).tooltip("Change this answer and send it again")
        .hover((s) => s.bg(t.selected).text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); this.change(doc, q); cx.notify(); }).child("Change")));
  }
  // On the same line as the choice's words, at their size, so the two share a baseline. A ring
  // around it drew soft. Picking it only brightens it, since a change of weight nudges the letter.
  letter(t, letter, on) {
    return div().w(14).flex_none().line_height(1.5).font_medium().text_color(on ? t.foreground : t.dim).child(letter);
  }

  // A choice as a card. `marks` are [from, to, color] in the block's own source.
  card(t, doc, { question: q, nth }, id, marks, onLink) {
    const answer = this.said(doc)[q.key] ?? {}, option = q.options[nth], on = answer.pick === option.letter, open = !answer.sent && !this.sending(doc), last = nth === q.options.length - 1;
    const words = (part, name) => marks.reduce((el, [from, to, color]) => { const at = part.range(from, to); return at ? el.highlight_range(...at, color) : el; },
      TextView.markdown(`${id}-${name}`, part.text).on_link_click(onLink));
    const named = Boolean(option.label.text);
    // Find can land on the word the tag stands for.
    const hit = option.tagAt && marks.find(([from, to, , found]) => found && from < option.tagAt[1] && to > option.tagAt[0]);
    const tag = () => div().flex_none().mt(2).rounded(3).when(Boolean(hit), (e) => e.bg(hit[2])).text_size(13).font_medium().text_color(t.dim).child("Recommended");
    const card = h_flex().id(`choice-${q.key}-${option.letter}`).w_full().px(13).py(11).gap(12).items_start().rounded(8).border_1()
      .border_color(on ? `${t.foreground}90` : t.border).when(on, (e) => e.bg(`${t.foreground}${PICKED}`)).when(Boolean(answer.sent) && !on, (e) => e.opacity(0.6))
      .when(open, (e) => e.cursor_pointer().hover((s) => s.bg(`${t.foreground}${PICKED}`)).active((s) => s.bg(t.hover)).on_click((_e, cx) => { this.pick(doc, q, option.letter); cx.notify(); }))
      .child(this.letter(t, option.letter, on))
      .child(v_flex().flex_1().min_w(0).gap(2).line_height(1.5)
        // The tag ends the choice's first line, its name or else its only text.
        .child(h_flex().gap(10).items_start()
          .child(div().flex_1().min_w(0).text_color(t.foreground).when(named, (e) => e.font_semibold()).child(named ? words(option.label, "label") : words(option.body, "body")))
          .when(option.recommended, (line) => line.child(tag())))
        .when(named && Boolean(option.body.text), (e) => e.child(div().child(words(option.body, "body").text_color(t.muted)))));
    return v_flex().gap(8).when(Boolean(answer.sent) && nth === 0, (e) => e.child(this.line(t, doc, q))).child(card).when(last && !answer.sent, (e) => e.child(this.note(t, doc, q)));
  }

  note(t, doc, q) {
    const note = this.notes.get(this.noteKey(doc, q));
    const box = div().id(`note-${q.key}`).w_full().min_h(38).px(13).py(8).rounded(8).border_1().border_color(note?.focused ? t.accent : t.border).bg(`${t.raised}50`).cursor_text();
    return note ? box.on_click((_e, _cx) => note.input.focus()).child(Textarea.new(note.input).w_full().text_size(14).text_color(t.foreground)) : box;
  }

  // Stays put after everything is sent, to say so, until the doc is left.
  bar(t, doc, { left, column, short, slim }, button) {
    const told = this.told?.key === doc.key ? this.told.text : null, asks = needsYou(doc, state()), questions = questionsIn(doc);
    if (!questions.length || (!asks && !told)) return null;
    const said = this.said(doc), answered = questions.filter((q) => isAnswered(said[q.key])).length, sent = questions.filter((q) => said[q.key]?.sent).length, sending = this.sending(doc), ready = !sending && this.waiting(doc).length > 0;
    const to = asker(doc), failed = this.failed?.key === doc.key ? this.failed.text : null;
    const gone = to.address ? (to.guessed ? "Check it's the right session." : null) : to.name ? `${to.name} has closed, so copy them instead.` : "Copy them to the session that asked.";
    const rest = sent === questions.length && missedSome(doc) ? "Answer the rest in chat." : null, aside = failed ?? rest ?? gone, hint = (short || slim) && !failed && !rest ? gone : null;
    const line = short && !slim && !failed && !rest; // Kept to one line, where the button's name gives way.
    const pair = line || (slim && column >= PAIR); // The two buttons side by side, the name giving way there too.
    // All of it is about sending them, so it sits with the button: how many are answered right beside it,
    // and what went wrong or to look out for on a line above.
    const says = h_flex().when(line, (e) => e.flex_none()).when(!line, (e) => e.min_w(0)).text_size(13).font_medium().text_color(t.foreground).child(asks ? figures(`${answered} of ${questions.length} answered${sent ? `, ${sent} sent` : ""}`, 13) : told);
    const go = h_flex().id("answers-send").h(30).px(14).flex_none().max_w(220).items_center().rounded(7).text_size(13).font_medium()
      .bg(ready ? t.solid : t.raised).text_color(ready ? t.solid_foreground : t.dim).when(ready, (e) => e.cursor_pointer().active((s) => s.opacity(0.85)))
      .when(pair, (e) => e.flex_shrink(1).min_w(0)).when(Boolean(hint), (e) => e.tooltip(hint))
      .on_click((_e, cx) => { if (ready) cx.spawn((cx) => this.send(doc, cx)); })
      .child(div().min_w(0).truncate().child(sending ? "Sending…" : to.address ? `Send to ${to.name}` : "Copy answers"));
    return div().flex_none().w_full().border_t(1).border_color(t.border).pl(left).py(short ? 6 : 10)
      .child(v_flex().id("answer-bar").w(column).gap(6)
        .when(asks && Boolean(aside) && !hint, (e) => e.child(h_flex().justify_end().text_size(13).font_medium().line_height(20 / 13).text_color(failed ? t.ansi9 : t.muted).child(div().min_w(0).child(aside))))
        // A narrow pane gives the buttons a row of their own.
        .child(h_flex().min_h(30).when(!line, (e) => e.flex_wrap()).justify_end().gap_x(12).gap_y(8).items_center().child(says)
          .when(asks, (e) => e.child(h_flex().when(line, (e) => e.min_w(0)).when(!pair, (e) => e.flex_wrap()).when(!line, (e) => e.max_w_full()).justify_end().gap(12)
          .when(this.leftToRecommend(doc).length > 0 && !sending, (buttons) => buttons.child(button("recommend", pair || questionsIn(doc).length === 1 ? "Use recommended" : "Use all recommended", () => this.recommend(doc)).h(30)))
          .child(go)))));
  }
}
