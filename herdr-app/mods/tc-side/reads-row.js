// "Reads", the Inbox's last row: up to two docs for a quiet moment, picked by tc-docs/reads.js. It starts closed and
// stays as it was left. It asks for nothing, so it has no count, dot or color, isn't on the folded sidebar, and is
// gone while anything waits on you, or may, and with nothing worth reading.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { run, shared } from "herdr";
import { GAP, HEADING_BOTTOM, HEADING_TOP, LINE_PX, heading, line } from "./parts.js";
import { READS } from "./shared/docs-page.js";
import { textButton } from "./shared/buttons.js";
import { docCard } from "./shared/inbox-cards.js";
import { ICON, ROW, lookOf, nested } from "./shared/look.js";
import { lights, shy } from "./shared/motion.js";
import { here } from "./shared/projects.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { tipOn } from "./shared/tip.js";

const TITLE = "Reads",
  SAYS = "Docs worth a read when nothing waits on you",
  OPEN = "reads.open",
  SHOWN = 2,
  UNDER = 8; // Under its last row, or its heading alone, as under the Inbox's other parts.
export const READS_FOLD = "reads";
export const READS_PX = HEADING_TOP + ROW + HEADING_BOTTOM + UNDER;

const LINES = 2; // A row's: its title with how long it takes, and why it's worth it.
const lengthOf = ({ minutes, pictures }) =>
  `${minutes} min read${pictures ? ` with ${pictures > 1 ? "images" : "an image"}` : ""}`;

export class ReadsRow {
  docs = [];
  waved = new Set(); // Those waved off that still hold their place, with an Undo, until the pointer is off the lists.
  rows = [];
  laid = []; // As the Inbox's own rows are noted, for how tall they are.
  scroll = ScrollHandle.new();

  constructor(inbox) {
    this.inbox = inbox;
  }
  get open() {
    return localStorage.getItem(OPEN) === "true";
  }
  get folding() {
    return Boolean(this.inbox.motion?.folds.has(READS_FOLD));
  }
  // What it has for this draw. It holds still under the pointer with the rest of the list, so a question that comes in then
  // doesn't take the row you're about to press.
  look(t, answers) {
    const { inbox } = this;
    if (!inbox.split.still.held) {
      this.waved.clear();
      this.docs =
        inbox.quiet(answers)?.kind === "clear"
          ? here(shared(READS) ?? [], ({ path }) => inbox.owner(path).project).slice(0, SHOWN)
          : [];
    }
    const { laid } = inbox;
    this.laid = inbox.laid = [];
    this.rows = this.open || this.folding ? this.docs.map((doc) => this.row(t, doc)) : [];
    inbox.laid = laid;
  }
  // How much of the Inbox's height it takes.
  tall() {
    return this.docs.length ? READS_PX + this.inbox.tall(this.laid) : 0;
  }

  draw(t, most) {
    const { inbox, open, rows } = this;
    if (!this.docs.length) return [];
    const flip = (cx) => {
      localStorage.setItem(OPEN, String(!open));
      this.scroll = ScrollHandle.new();
      inbox.motion?.fold(READS_FOLD, !open, cx);
      inbox.cards.reset();
      cx.notify();
    };
    return [
      v_flex()
        .id("reads-part")
        .w_full()
        .flex_none()
        .max_h(most)
        .overflow_hidden()
        .child(
          heading(t, "reads", TITLE, { label: t.muted, closed: !open, onClick: flip })
            .mx(8)
            .mt(HEADING_TOP)
            .mb(HEADING_BOTTOM)
            .map(tipOn(t, "section-reads", SAYS)),
        )
        .child(
          v_flex()
            .relative()
            .w_full()
            .min_h(0)
            .child(
              v_flex()
                .id("reads-list")
                .w_full()
                .min_h(0)
                .px(8)
                .pb(UNDER)
                .overflow_y_scroll()
                .track_scroll(this.scroll)
                .children(inbox.motion?.folded(READS_FOLD, open, () => rows) ?? rows),
            )
            .children(scrollBar(t, "reads-list", this.scroll)),
        ),
    ];
  }

  row(t, doc) {
    const { inbox } = this,
      { path, title, says } = doc,
      id = `read-${path}`,
      { faint } = lookOf(t),
      gone = this.waved.has(path);
    const lead = h_flex()
      .w(ICON + 2)
      .h(LINE_PX)
      .flex_none()
      .items_center()
      .child(svg("mods/tc-docs/file-text.svg").size(ICON).text_color(faint));
    const wave = (away, cx) => {
      if (away) this.waved.add(path);
      else this.waved.delete(path);
      run(`tc-docs.wave-${away ? "off" : "back"}=${path}`);
      inbox.cards.reset();
      cx.notify();
    };
    const el = h_flex().id(id).px(8).py(6).gap(6).flex_none().items_start().rounded(lookOf(t).corner).child(lead);
    // One box round either, since its height is known by the id of the box that's measured.
    const lay = (el) => inbox.lay(id, div().id(`${id}-row`).flex_none().child(el));
    // As tall as it was, so the other one stays where it is.
    if (gone)
      return lay(
        el
          .h(LINES * LINE_PX + 12)
          .text_color(faint)
          .child(v_flex().flex_1().min_w(0).child(line(title)).child(line("Won't show here again")))
          .child(textButton(`${id}-undo`, "Undo", t, (cx) => wave(false, cx)).my((LINES * LINE_PX - ROW) / 2)),
      );
    const row = el
      .cursor_pointer()
      .map(lights(t, id))
      .on_click((_e, cx) => inbox.leave(cx, () => run(`tc-docs.read-worth=${path}`)))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            h_flex()
              .gap(GAP)
              .child(line(title).flex_1().min_w(0))
              // How long it takes gives its place to the way to wave it off while the pointer is here, so neither moves the title.
              .child(
                div()
                  .relative()
                  .flex_none()
                  .child(shy(t, id, this.length(t, doc), { gives: true }))
                  .child(
                    div()
                      .absolute()
                      .top(0)
                      .right(0)
                      .child(
                        shy(
                          t,
                          id,
                          this.waveOff(t, `${id}-off`, (cx) => wave(true, cx)),
                        ),
                      ),
                  ),
              ),
          )
          .child(line(says).text_color(t.muted)),
      );
    const card = () => {
      const owner = inbox.owner(path);
      return docCard(t, {
        title,
        owner,
        task: owner.goal,
        when: lengthOf(doc),
        why: doc.why,
        ask: "",
        points: doc.points,
      });
    };
    return lay(inbox.cards.card(id, t, row, card, { beside: true }));
  }
  length(t, { minutes, pictures }) {
    return h_flex()
      .gap(4)
      .text_color(lookOf(t).faint)
      .children(pictures ? [svg("mods/tc-docs/image.svg").size(ICON).flex_none()] : [])
      .child(line(`${minutes} min read`));
  }
  // It takes no more height than its line.
  waveOff(t, id, go) {
    const radius = nested(lookOf(t).corner, 4);
    return h_flex()
      .id(id)
      .size(LINE_PX + 6)
      .m(-3)
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(radius)
      .cursor_pointer()
      .text_color(t.muted)
      .map(tipOn(t, id, "Don't show this here again"))
      .map(lights(t, id, { radius, color: t.selected }))
      .hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        go(cx);
      })
      .child(svg("mods/tc-docs/x.svg").size(ICON));
  }
}
