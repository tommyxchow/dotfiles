// All of a doc's threads in one list, on a button in the bar over its page: those with a new reply, the other open ones, and the settled ones, which
// are nowhere else. A press goes to one's line and opens it.

import { div, svg } from "gpui-kit";
import { whenIn } from "./docs.js";
import { placeOf, saidOf } from "./comment-store.js";
import { firstLine } from "./threads.js";
import { isNew, isSettled, saidIn, threadsIn } from "./shared/doc-threads.js";
import { h_flex } from "gpui-base";
import { figuresPx } from "./shared/figures.js";
import { FLOAT_PAD, ICON, ROW, TEXT } from "./shared/look.js";
import { Menu } from "./shared/menu.js";
import { NEXT } from "./shared/motion.js";

const LIST = "mods/tc-docs/list.svg",
  WIDE = 400,
  GAP = 5,
  LONG = 60; // How much of the words one was on a row can have.

// In the order of the list, each with the group it's in. `list` are the comments as they show now.
export function rowsOf(doc, list) {
  const groups = { new: [], open: [], settled: [] };
  for (const one of threadsIn(doc, list)) {
    const mine = [one.first, ...one.more],
      group = isNew(one.thread) ? "new" : isSettled(one.thread, mine) ? "settled" : "open";
    groups[group].push({ ...one, group, ...placeOf(doc, one.first.on) });
  }
  const last = (one) => Math.max(0, ...one.thread.replies.map(({ at }) => at)),
    inDoc = (a, b) => Number(a.index < -1) - Number(b.index < -1) || a.index - b.index; // One on the whole doc is at its end.
  groups.new.sort((a, b) => last(b) - last(a));
  groups.open.sort(inDoc);
  groups.settled.sort((a, b) => b.thread.settled - a.thread.settled);
  return [...groups.new, ...groups.open, ...groups.settled];
}
const cut = (words) => div().min_w(0).truncate().child(words);
const NAMES = { new: "New replies", open: "Open", settled: "Settled" };

// The press on its button, in the bar over a page, leaves the keyboard with neither. So it takes it a moment after it opens, and the kit gives it
// back as it closes.
class ListMenu extends Menu {
  setOpen(open, cx) {
    super.setOpen(open, cx);
    if (open) cx.timer.after(NEXT, () => this.open && this.handle.focus());
  }
}

export class ThreadsList {
  constructor(cx) {
    this.menu = new ListMenu("threads", cx);
  }
  // The button, or null for a doc with no comments, as { el, wide }, where `el` makes it. `go(id, cx)` goes to one.
  button(t, doc, comments, corner, go) {
    const list = comments.asShown(doc);
    if (!list.length) return null;
    const news = threadsIn(doc, list).filter(({ thread }) => isNew(thread)).length,
      wide = ROW + (news ? GAP + figuresPx(news, TEXT) + 4 : 0);
    const face = () =>
      h_flex()
        .gap(GAP)
        .items_center()
        .child(svg(LIST).size(ICON))
        .when(news > 0, (e) => e.child(div().text_size(TEXT).text_color(t.unread).child(String(news))));
    const rows = () => (this.menu.open ? this.rows(doc, list, go) : []);
    return {
      wide,
      el: () =>
        this.menu.render(t, face(), rows(), {
          width: WIDE,
          icon: wide,
          radius: corner,
          inset: FLOAT_PAD + 1,
          tip: news ? `Threads, ${news} with a new reply` : "Threads",
        }),
    };
  }
  rows(doc, list, go) {
    let group = null;
    return rowsOf(doc, list).map((one) => {
      const { id, first, more, thread } = one,
        said = saidIn({ more, thread }).at(-1),
        title = one.group === group ? undefined : NAMES[one.group],
        all = saidOf(first.on),
        was = all.length > LONG ? `${all.slice(0, LONG).trimEnd()}…` : all;
      group = one.group;
      return {
        id: `go-thread-${id}`,
        title,
        label: firstLine(first.text),
        end: said?.reply ? whenIn(said.at) : (said?.c ?? first).sent ? whenIn((said?.c ?? first).sent) : "Not sent yet",
        // A new reply is what you came for, and its line says what it was on.
        under: cut(
          one.changed && one.group !== "new"
            ? `Was on “${was}”`
            : said
              ? firstLine((said.reply ?? said.c).text)
              : first.on.kind === "doc"
                ? "On the whole doc"
                : `On “${was}”`,
        ),
        action: (cx) => go(id, cx),
      };
    });
  }
}
