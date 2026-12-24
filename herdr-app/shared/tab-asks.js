// What's still to answer in an open doc, as a list under its tab (page-bar.js): each question with what's recommended, and a
// press on one goes to it. Resting on the tab opens it, in the card a row of the Inbox opens (hover-card.js), and a press on
// the tab you're on holds it open, with the arrow keys, Enter and Escape as in a menu.

import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { HoverCards } from "./hover-card.js";
import { askLine, asksColumn } from "./inbox-cards.js";
import { TEXT, lookOf } from "./look.js";
import { NEXT, NO_FILL, lit } from "./motion.js";
import { pastes } from "./paste.js";

// How long a pointer rests on a tab first: past what a press on it takes, and under what a tooltip waits.
const REST = 450,
  OUTLASTS = 300;
// How far a row's fill reaches past its words, which leaves the same room to the card's edge all around.
const REACH = 8;
const LIST_PX = 360;

export class TabAsks {
  constructor(cx) {
    this.cards = new HoverCards(OUTLASTS, REST);
    this.cards.keeps = () => (this.held ? "keys" : null);
    this.cards.still = true;
    this.held = null; // The tab whose list a press holds open.
    this.at = -1;
    this.handle = cx.focus_handle();
    this.had = false; // The row the arrow keys are on, and whether the list has had them.
  }

  // Puts the list on `trigger`, a tab drawn with `lit` under `id`. `list` is { heading, rows, more, others }: a row is
  // { id, ask, action }, with the question as the Inbox's card takes it, and one of `others`, under `more`, is { id, el, action }.
  under(t, id, trigger, list, width) {
    const all = [...list.rows, ...(list.others ?? [])];
    return this.cards.card(id, t, trigger, () => this.drawn(t, list, all), {
      width: Math.min(LIST_PX, width),
      below: true,
      keys: (el) => el.track_focus(this.handle).on_key_down((e, cx) => this.key(e, all, cx)),
      // A press on the tab itself is its own to answer.
      outside: (cx) => {
        if (!this.cards.onRow(id)) this.close(cx);
      },
    });
  }
  // One part for each of `all`, with what stands over it, so the arrow keys can bring it into view.
  drawn(t, { heading, rows, more }, all) {
    const { faint, line, box } = lookOf(t),
      column = asksColumn(rows.map(({ ask }) => ask)),
      corner = box - REACH + 1,
      title = heading
        ? div()
            .pb(all.length ? 4 : 0)
            .font_semibold()
            .child(heading)
        : null;
    const words = (_part, words, color = t.foreground) => div().text_color(color).child(words);
    return !all.length
      ? title
      : all.map((one, i) => {
          const here = i === this.at,
            others = i === rows.length;
          return v_flex()
            .text_size(TEXT)
            .when(i === all.length - 1, (e) => e.mb(-4))
            .when(i === 0 && title !== null, (e) => e.child(title))
            .when(others && i > 0, (e) => e.child(div().my(6).h(1).bg(line)))
            .when(others, (e) => e.child(div().py(2).text_color(faint).child(more)))
            .child(
              lit(t, one.id, div(), { radius: corner, color: here ? NO_FILL : t.hover })
                .relative()
                .mx(-REACH)
                .px(REACH)
                .py(5)
                .rounded(corner)
                .cursor_pointer()
                .when(here, (e) => e.bg(t.selected))
                .on_click((_e, cx) => this.choose(one, cx))
                .child(one.ask ? askLine(t, one.ask, column, words) : one.el),
            );
        });
  }

  choose(one, cx) {
    this.close(cx);
    one.action(cx);
  }
  key(e, all, cx) {
    if (!this.held) return;
    if (pastes(e, cx)) {
      this.close(cx);
      return;
    }
    cx.stop_propagation();
    const step = { down: 1, up: -1 }[e.key];
    if (step && all.length) {
      this.at = this.at < 0 ? (step > 0 ? 0 : all.length - 1) : (this.at + step + all.length) % all.length;
      this.cards.scroll.scroll_to_item(this.at);
    } else if (e.key === "enter" && all[this.at]) {
      this.choose(all[this.at], cx);
      return;
    } else if (e.key === "escape") {
      this.close(cx);
      this.back?.();
      return;
    }
    cx.notify();
  }

  // A press on the tab you're on: its list stays until another press, one anywhere else, or Escape.
  press(id, cx) {
    if (this.held === id) {
      this.close(cx);
      this.back?.();
      return;
    }
    this.held = id;
    this.at = -1;
    this.had = false;
    this.cards.now(id, cx);
    cx.timer.after(NEXT, () => {
      if (this.held === id) this.handle.focus();
    }); // Once it's drawn, since there's nothing to focus before.
  }
  close(cx) {
    this.held = null;
    this.at = -1;
    this.cards.hide(cx);
  }
  // One that lost the keyboard was left behind, as by a switch to another tab of the window.
  closeIfLeft(cx) {
    if (!this.held) return;
    if (this.handle.is_focused()) this.had = true;
    else if (this.had) this.close(cx);
  }
  // Herdr never says the pointer left a tab that went away under it, or whose last question was answered.
  only(ids) {
    const { on } = this.cards;
    if (on !== null && !ids.includes(on)) {
      this.held = null;
      this.at = -1;
      this.cards.reset();
    }
  }
}
