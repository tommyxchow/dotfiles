// "Reads", the Inbox's last row: up to two docs for a quiet moment, picked by tc-docs/reads.js. It starts closed and
// stays as it was left. It asks for nothing, so it has no count, dot or color, is on the folded sidebar only in the Inbox's card, and is
// gone while anything waits on you, or may, and with nothing worth reading.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { run } from "herdr";
import { toldKept } from "./shared/tell.js";
import { SECTION_ICONS } from "./section-icons.js";
import { GAP, HEADING_BOTTOM, HEADING_TOP, LINE_PX, SECTION_END, headRoom, heading, line } from "./parts.js";
import { foldedSays } from "./shared/folded-says.js";
import { READS } from "./shared/docs-page.js";
import { textButton } from "./shared/buttons.js";
import { docCard } from "./shared/inbox-cards.js";
import { ICON, ROW, lookOf } from "./shared/look.js";
import { lights } from "./shared/motion.js";
import { menuTall, openMenu } from "./shared/open-menu.js";
import { here } from "./shared/projects.js";
import { WAVED, WAVE_OFF, trade } from "./shared/row-end.js";
import { tipOn } from "./shared/tip.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { UNDO_MS } from "./shared/undo-time.js";
import { shared } from "./shared/one-read.js";

const TITLE = "Reads",
  SAYS = "Docs worth a read when nothing waits on you",
  OPEN = "reads.open",
  SHOWN = 2,
  UNDER = SECTION_END; // Under its last row, or its heading alone, as under the Inbox's other parts.
export const READS_FOLD = "reads";

const LINES = 2; // A row's: its title with how long it takes, and why it's worth it.
const lengthOf = ({ minutes, pictures }) =>
  `${minutes} min read${pictures ? ` with ${pictures > 1 ? "images" : "an image"}` : ""}`;

export class ReadsRow {
  docs = [];
  waved = new Set(); // Those waved off that still hold their place, with an Undo, until the pointer is off the lists.
  asked = shared(WAVED)?.at ?? null; // The last one waved off from its menu, and until when it keeps its place.
  stays = 0;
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
    const { inbox } = this,
      asked = shared(WAVED),
      now = Date.now();
    if (asked && asked.at !== this.asked) {
      this.asked = asked.at;
      if (now - asked.at < UNDO_MS && this.docs.some(({ path }) => path === asked.path)) {
        this.waved.add(asked.path);
        this.keep(asked.at, inbox.motion?.cx);
      }
    }
    const clear = inbox.quiet(answers)?.kind === "clear";
    if (!clear) this.stays = 0;
    if (!inbox.split.still.isHeld && now >= this.stays) {
      this.waved.clear();
      this.docs = clear ? here(toldKept(READS) ?? [], ({ path }) => inbox.owner(path).project).slice(0, SHOWN) : [];
    }
    const { laid } = inbox;
    this.laid = inbox.laid = [];
    this.rows = !inbox.narrow && (this.open || this.folding) ? this.docs.map((doc) => this.row(t, doc)) : [];
    inbox.laid = laid;
  }
  // One waved off with the pointer elsewhere, from its menu or by the keyboard, keeps its place and its Undo until then.
  keep(since, cx) {
    this.stays = since + UNDO_MS;
    cx?.timer.after(this.stays - Date.now(), (cx) => cx.notify());
  }
  // The room over it closed: it looks like the lines that fold over it then, so it stands as the next of them (`overLine` in inbox.js).
  get over() {
    const { rows, over } = this.inbox.past;
    return rows ? 0 : over;
  }
  // How tall it is without its rows. Open it's a heading, with a heading's room over it, which it has until it has closed.
  least(open = this.open || this.folding) {
    return (open ? HEADING_TOP : this.over) + ROW + HEADING_BOTTOM + UNDER;
  }
  // How much of the Inbox's height it takes.
  tall() {
    return this.docs.length ? this.least() + this.inbox.tall(this.laid) : 0;
  }

  // `lit` is how far down the Inbox's light is behind its rows.
  draw(t, width, most, lit) {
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
        // What it has more of open, which comes and goes with its rows.
        .children([inbox.motion?.part(READS_FOLD, "reads-over", open)?.gap(HEADING_TOP - this.over)].filter(Boolean))
        .child(
          heading(t, "reads", TITLE, {
            label: lookOf(t).faint,
            closed: !open,
            onClick: flip,
            icon: SECTION_ICONS.reads,
            says: foldedSays(t, "reads", () => this.docs.map(({ title, at }) => ({ says: title, at })), {
              open,
              fold: READS_FOLD,
              room: headRoom(width, TITLE),
            }),
          })
            .mx(8)
            .mt(this.over)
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
            .children(scrollBar(t, "reads-list", this.scroll, { fades: t.chrome, lit })),
        ),
    ];
  }

  // In the folded sidebar's card, at its end, where nothing folds.
  inCard(t) {
    if (!this.docs.length) return [];
    const top = heading(t, "reads", TITLE, { label: t.muted, icon: SECTION_ICONS.reads })
      .mt(HEADING_TOP)
      .mb(HEADING_BOTTOM)
      .map(tipOn(t, "section-reads", SAYS));
    return [
      this.inbox.lay("reads-heading", top, { margin: HEADING_TOP + HEADING_BOTTOM, past: true }),
      ...this.docs.map((doc) => this.row(t, doc)),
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
      if (away && !inbox.split.still.isHeld) this.keep(Date.now(), cx);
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
      .on_mouse_down("right", (e, cx) => {
        cx.stop_propagation();
        inbox.clears(t, cx);
        openMenu(e.position, { width: 230, height: menuTall(2) }, { tab: "read", target: { path } });
      })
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
                trade(t, id, this.length(t, doc), {
                  id: `${id}-off`,
                  icon: "mods/tc-docs/x.svg",
                  tip: WAVE_OFF,
                  line: LINE_PX,
                  does: (cx) => wave(true, cx),
                }),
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
}
