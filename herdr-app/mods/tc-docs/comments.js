// Comments on the parts of a doc: a button in the margin beside the part the pointer is on, the box it opens under
// that part, and a card there for each comment. comment-store.js says which part each is on, and the bar under the page
// sends them (answers.js).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Textarea, TextareaState } from "gpui-base";
import { whenIn } from "./docs.js";
import { anchorOf, commentsOn, followParts, followed, keepComments, placeOf, saidOf } from "./comment-store.js";
import { keyNow } from "./store.js";
import { commentBox, commentCard, commentId, removedWords } from "./shared/comments.js";
import { solidButton, textButton } from "./shared/buttons.js";
import { tipOn } from "./shared/tip.js";
import { ICON, TEXT, lookOf } from "./shared/look.js";
import { wide } from "./shared/lines.js";
import { lit } from "./shared/motion.js";

export const BUTTON = 24, BESIDE = 8; // The button in the margin, and how far it is from the text.
const THIN = 12; // How wide it is in a narrow pane, whose margin has the scrollbar too.
const UNDER = 10; // From a part to the card under it.
const WORDS = 14, LINE = 21, LINES = 8, IDLE = 500; // A comment's text, how many lines of it a card shows first, and how long typing rests before it's kept, in ms.
const SAID = 60; // How much a card shows of the words its part had.
const CHECK = "mods/tc-docs/check.svg", PENCIL = "mods/tc-changes/pencil.svg", CLOSE = "mods/tc-docs/x.svg", BUBBLE = "mods/tc-docs/message-square.svg";

// One for each page. `box` is the comment being written on the doc on screen, { key, id, on, text, kept, typed, fresh }: `kept` once
// it's a draft in the shared state, `typed` when it was last typed in since, and `fresh` until it was brought into view.
export class Comments {
  constructor() {
    this.input = TextareaState.new({ placeholder: "Add a comment" });
    this.input.set_auto_grow(2, 8);
    this.box = null; this.focused = false; this.writing = false; this.over = null; this.removed = []; this.whole = new Set(); this.seen = null; this.now = new Map();
    this.input.on("change", (_e, cx) => {
      const text = this.input.value(), box = this.box;
      if (!box || text === box.text) return;
      const filled = Boolean(text.trim()) !== Boolean(box.text.trim());
      Object.assign(box, { text, typed: Date.now() });
      // The box draws its own words, so a key draws the doc again only when it changes something else.
      if (this.writing && !filled) return;
      this.writing = true;
      cx.notify();
    });
    this.input.on("focus", (_e, cx) => { this.focused = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.focused = this.writing = false; this.keep(); cx.notify(); });
  }

  // ---- keeping them

  // Every mod draws again when shared state changes, so what's typed is kept once the typing rests.
  keep(rested = 0) {
    const { box } = this;
    if (!box?.typed || Date.now() - box.typed < rested) return;
    box.key = keyNow(box.key); box.typed = 0;
    box.kept = Boolean(box.text.trim()); // One emptied has nothing to keep.
    const { drafts } = commentsOn(box), others = without(drafts, box.id);
    if (box.kept || others.length < drafts.length) keepComments(box, { drafts: box.kept ? [...others, { id: box.id, on: box.on, text: box.text }] : others });
  }
  // The box follows its draft, which another page showing the doc can have written, added or dropped. A page takes one
  // that's waiting only as it opens the doc, since later on it's being written in another. Says whether anything changed.
  ready(doc) {
    if (this.box) this.box.key = keyNow(this.box.key);
    const opens = !this.seen;
    if (this.seen !== doc) { // Just opened, or saved again.
      this.seen = doc; followParts(doc);
      if (this.box?.key === doc.key) this.box = followed(doc, this.box);
    }
    const { drafts } = commentsOn(doc), { box } = this, own = box && drafts.find((d) => d.id === box.id);
    if (box && isUntouched(box) && !own) { // Another page can have saved the comment since it was opened here.
      const saved = commentsOn(doc).list.find((c) => c.id === box.id);
      if (!saved || saved.text === box.text) return false;
      box.text = saved.text; this.input.set_value(saved.text);
      return true;
    }
    if (box && (box.typed || (own ? own.text === box.text : !box.kept))) return false;
    const next = own ?? (opens ? drafts.at(-1) : null);
    if (!next && !box) return false;
    this.box = next ? { ...next, key: doc.key, kept: true, typed: 0 } : null;
    if (next) this.input.set_value(next.text);
    return true;
  }
  tick(doc) { this.keep(IDLE); return this.ready(doc); }
  // The doc is going off the screen.
  leave() { this.keep(); this.box = null; this.focused = this.writing = false; this.over = null; this.removed = []; this.seen = null; }

  start(doc, box) {
    this.settle(doc);
    this.box = { key: doc.key, kept: false, typed: 0, fresh: true, ...box };
    this.input.set_value(box.text);
    this.input.set_selected_range({ start: box.text.length, end: box.text.length });
    this.input.focus();
  }
  open(doc, index) {
    if (this.box && this.box.key === doc.key && !this.box.text.trim() && placeOf(doc, this.box.on).index === index) { this.input.focus(); return; }
    this.start(doc, { id: commentId(), on: anchorOf(doc, index), text: "" });
  }
  edit(doc, id) {
    const comment = this.all(doc).find((c) => c.id === id);
    if (comment) this.start(doc, { id, on: comment.on, text: comment.text, kept: commentsOn(doc).drafts.some((d) => d.id === id) });
  }

  // Closes the box and puts what's in it among the doc's comments, or lets it go when it's empty.
  settle(doc) {
    const { box } = this, { list, drafts } = commentsOn(doc);
    if (!box) return;
    this.box = null; this.writing = false;
    if (isUntouched(box)) return;
    const own = drafts.find((d) => d.id === box.id);
    if (box.kept && !own && !box.typed) return; // Another page has added or dropped it.
    const next = into(list, own && !box.typed ? own : box);
    if (own || next !== list) keepComments(doc, { list: next, drafts: without(drafts, box.id) });
  }
  add(doc) { this.settle(doc); this.input.blur(); }
  // The words of a new one can be brought back, and one that was being edited is as it was.
  cancel(doc) {
    const { box } = this, { list, drafts } = commentsOn(doc);
    this.box = null; this.input.blur();
    if (!box) return;
    if (box.text.trim() && !list.some((c) => c.id === box.id)) this.removed.push({ comment: { id: box.id, on: box.on, text: box.text.trim() }, before: list.map((c) => c.id) });
    if (drafts.some((d) => d.id === box.id)) keepComments(doc, { drafts: without(drafts, box.id) });
  }
  // It stays here until Undo or the doc is left, so a restart or another page never brings it back.
  remove(doc, id) {
    const all = this.all(doc), comment = all.find((c) => c.id === id), { list, drafts } = commentsOn(doc);
    if (!comment) return;
    this.removed.push({ comment, before: all.slice(0, all.indexOf(comment)).map((c) => c.id) });
    keepComments(doc, { list: without(list, id), drafts: without(drafts, id) });
  }
  undo(doc, id) {
    const back = this.removed.find((r) => r.comment.id === id);
    if (!back) return;
    this.removed = this.removed.filter((r) => r !== back);
    const { list, gone } = commentsOn(doc);
    keepComments(doc, { list: putBack(list, received(back.comment, gone), back.before), gone: without(gone, id) });
  }

  // Every comment as it reads now, with what's in this page's box and in the others'.
  all(doc) {
    const { list, drafts } = commentsOn(doc), box = this.box?.key === doc.key ? this.box : null;
    return [...without(drafts, box?.id), ...(box && !isUntouched(box) ? [box] : [])].reduce(into, list);
  }
  // The ones that haven't gone. Send takes the one being written too.
  waiting(doc) { return this.all(doc).filter((c) => !c.sent); }
  take(doc) {
    this.settle(doc);
    const { list, drafts } = commentsOn(doc);
    if (drafts.length) keepComments(doc, { list: drafts.reduce(into, list), drafts: [] });
    return this.waiting(doc);
  }
  // One edited while it was on its way went as it was, so it has to go again.
  went(place, sent, how) {
    const { list, gone } = commentsOn(place), receipts = sent.map(({ id, text }) => ({ id, text, sent: how.at, to: how.to, copied: how.copied }));
    // One removed meanwhile, here or in another page, went too, so Undo brings it back as sent.
    const missing = receipts.filter(({ id }) => !list.some((c) => c.id === id));
    if (sent.length) keepComments(place, { list: list.map((c) => received(c, receipts)), gone: [...gone, ...missing] });
  }

  // ---- drawing

  // What goes under each part, by its index, looked up once a draw.
  look(doc, thin = false) {
    this.thin = thin;
    const now = new Map(), put = (on, entry) => { const { index, changed } = placeOf(doc, on); now.set(index, [...(now.get(index) ?? []), { ...entry, changed }]); };
    const list = this.all(doc), box = this.box?.key === doc.key ? this.box : null, gone = new Set(this.removed.map((r) => r.comment.id));
    const all = this.removed.filter((r) => !list.some((c) => c.id === r.comment.id)).reduce((some, r) => putBack(some, r.comment, r.before), list);
    for (const c of all) put(c.on, c.id === box?.id ? { box: true } : { c, removed: gone.has(c.id) && !list.includes(c) });
    if (box && !all.some((c) => c.id === box.id)) put(box.on, { box: true });
    this.now = now;
  }
  // Changes whenever a card or the box comes, goes or changes height, and not as someone types.
  shape(doc) {
    const { list, drafts } = commentsOn(doc);
    return list.length || drafts.length || this.box || this.removed.length ? [...list, ...without(drafts, this.box?.id)].map((c) => c.id + c.text.length + Boolean(c.sent)).concat(this.box?.id, this.removed.map((r) => r.comment.id), ...this.whole).join() : "";
  }
  // The part with the box in it while it has the keyboard, which has to stay drawn. Null without one.
  typingAt(doc) { return this.focused && this.box?.key === doc.key ? placeOf(doc, this.box.on).index : null; }

  // The part with the box to bring into view: as this page opens it, and as it grows with what's typed. Null at any
  // other time, since one drawn again after it was out of sight says its size too.
  opensAt(doc) {
    const { box } = this;
    if (box?.key !== doc.key || !(box.fresh || box.typed)) return null;
    box.fresh = false;
    return placeOf(doc, box.on).index;
  }

  // `el`, a part of the doc, with its button and what's under it. `left` and `right` are where the part starts and ends,
  // `top` and `bottom` the space around it, and `line` how tall its first line is, which the button centers on. `covers`
  // is a button that sits over the part, not beside it. For one inside the top card, `edge` is how far past it the
  // pointer can be, `beside` how far off the button is, and `inset` sets in what's under it.
  part(t, doc, index, el, { left = 0, right, top, bottom = top, line = BUTTON, edge = 0, beside = BESIDE, inset = 0, width, tint = true, covers = false, button = true }) {
    const under = this.now.get(index), id = `comment-${index}`, writes = under?.some((entry) => entry.box), on = this.over === index, over = (on, cx) => this.point(on, index, cx);
    // Which part a comment would be on shows once the pointer is on the button, and not at every one it passes.
    const marked = tint && (writes || (on && t.motion?.has(id)));
    const row = div().id(`part-${doc.key}|${index}`).relative().when(button && !edge, (e) => e.on_hover(over)).when(button && edge > 0, (e) => e.child(div().id(`near-${doc.key}|${index}`).absolute().top(0).bottom(0).left(0).right(-edge).on_hover(over)))
      .when(Boolean(marked), (e) => e.child(div().absolute().top(top - 5).bottom(bottom - 5).left(left - 10).w(right - left + 12).rounded(lookOf(t).corner).bg(lookOf(t).over)))
      .child(el).when(on && button, (e) => e.child(div().absolute().top(top + (line - BUTTON) / 2).left(right + beside).child(this.square(t, id, BUBBLE, "Comment on this", (cx) => this.open(doc, index), covers, this.thin))));
    if (!under) return row;
    return v_flex().child(row).child(v_flex().w(width).pl(inset).pr(inset).pt(inset ? UNDER : Math.max(4, UNDER - bottom)).pb(inset ? 4 : 9).gap(8).children(under.map((entry) => (entry.box ? this.writer(t, doc, entry) : entry.removed ? this.gone(t, doc, entry.c, width - 2 * inset) : this.card(t, doc, entry, width - 2 * inset)))));
  }
  point(on, index, cx) {
    if (on ? this.over === index : this.over !== index) return;
    this.over = on ? index : null;
    cx.notify();
  }
  square(t, id, icon, says, onClick, filled = false, thin = false) {
    const { box, card } = lookOf(t);
    return lit(t, id, div().when(filled && !thin, (e) => e.bg(card)), { radius: box - 5 }).size(BUTTON).when(thin, (e) => e.w(THIN)).flex_none().flex().items_center().justify_center().cursor_pointer().text_color(t.muted).hover((s) => s.text_color(t.foreground)).accessibility_label(says)
      // Behind it can be a picture that opens.
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); }).map(tipOn(t, id, says)).child(svg(icon).size(thin ? THIN : ICON));
  }

  // The words the part had when it was commented on, once it says something else.
  was(t, on) {
    const said = saidOf(on), cut = said.length > SAID ? `${said.slice(0, SAID).replace(/\s+\S*$/, "")}…` : said;
    return div().text_size(TEXT).line_height("18px").text_color(t.muted).child(`On text that changed. It said “${cut}”`);
  }
  card(t, doc, { c, changed }, width) {
    const lines = c.text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(wide(line, WORDS) / (width - 22))), 0), long = lines > LINES + 2, all = this.whole.has(c.id);
    const says = c.sent ? h_flex().gap(6).items_center().text_color(t.muted).child(svg(CHECK).size(ICON).flex_none().text_color(t.ansi2)).child(`${c.copied ? "Copied" : "Sent"} ${whenIn(c.sent)}`) : div().text_color(t.foreground).child(c.was ? "Edited, not sent again yet" : "Not sent yet");
    return commentCard(t, Boolean(c.sent)).id(`comment-card-${c.id}`)
      .child(h_flex().h(24).gap(6).items_center().font_medium().child(div().flex_1().min_w(0).child(says))
        .child(h_flex().mr(-6).flex_none().gap(2).child(this.square(t, `edit-${c.id}`, PENCIL, "Edit this comment", () => this.edit(doc, c.id))).child(this.square(t, `remove-${c.id}`, CLOSE, "Remove this comment", () => this.remove(doc, c.id)))))
      .when(changed, (e) => e.child(div().pb(4).child(this.was(t, c.on))))
      .child(div().text_size(WORDS).line_height(`${LINE}px`).text_color(t.foreground).when(long && !all, (e) => e.max_h(LINES * LINE).overflow_hidden()).child(c.text))
      .when(long, (e) => e.child(h_flex().pt(4).ml(-10).child(textButton(`whole-${c.id}`, all ? "Show less" : "Show all of it", t, () => { if (all) this.whole.delete(c.id); else this.whole.add(c.id); }, null, true))));
  }
  gone(t, doc, c, width) {
    return h_flex().id(`comment-removed-${c.id}`).h(24).gap(8).items_center().text_size(TEXT)
      .child(div().max_w(width - 90).min_w(0).truncate().text_color(t.muted).child(removedWords(c.text))).child(textButton(`undo-${c.id}`, "Undo", t, () => this.undo(doc, c.id)).h(24));
  }
  writer(t, doc, { changed }) {
    const { box } = this, edits = commentsOn(doc).list.some((c) => c.id === box.id);
    return commentBox(v_flex().id("comment-box").relative().px(11).pt(9).pb(9).cursor_text(), t, this.focused).on_click(() => this.input.focus()).on_size_change((_size, cx) => this.grew?.(cx))
      .when(changed, (e) => e.child(div().pb(6).child(this.was(t, box.on))))
      .child(Textarea.new(this.input).w_full().text_size(WORDS).text_color(t.foreground))
      .child(h_flex().mt(6).gap(4).items_center().justify_end()
        .child(textButton("comment-cancel", "Cancel", t, () => this.cancel(doc), null, true))
        .child(solidButton("comment-add", edits ? "Save" : "Add comment", t, (cx) => { this.add(doc); cx.notify(); }, !box.text.trim())));
  }
}

// Opened and not typed in yet, so what it says may be old. One that's been emptied has no draft either.
const isUntouched = (box) => !box.typed && !box.kept && Boolean(box.text.trim());
// A comment as it is once those in `receipts` went: as sent, or to send again where it says something else by now.
function received(comment, receipts) {
  const receipt = receipts.find(({ id }) => id === comment.id);
  if (!receipt) return comment;
  return receipt.text === comment.text ? { on: comment.on, ...receipt } : { ...comment, was: receipt.sent };
}
const without = (list, id) => list.filter((c) => c.id !== id);
// `list` with what a box says in it. An empty one changes nothing, and one that went and says something else now has to go again.
function into(list, { id, on, text }) {
  const said = text.trim(), was = list.find((c) => c.id === id);
  if (!said || was?.text === said) return list;
  return was ? list.map((c) => (c === was ? { id, on: c.on, text: said, was: c.sent ?? c.was } : c)) : [...list, { id, on, text: said }];
}
// `list` with a removed comment back in it, right after the last of those that were ahead of it.
function putBack(list, comment, before) {
  const at = list.reduce((at, c, i) => (before.includes(c.id) ? i + 1 : at), 0);
  return [...list.slice(0, at), comment, ...list.slice(at)];
}
