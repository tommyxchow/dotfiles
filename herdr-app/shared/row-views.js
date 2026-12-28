// Rows that are each a view of their own, for a long list whose rows light up and open cards (hover-card.js), so what the
// pointer does to one draws that row and not the whole list. Herdr cuts a draw off at about 50ms and lays a bar with an
// error over the view (motion.js), and on a busy computer the longer a draw is, the likelier that gets.

import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { checking, theme } from "herdr";
import { takeOver } from "./carry-on.js";
import { dress } from "./look.js";
import { APART_MS, justSaid } from "./lists.js";
import { Motion, NEXT } from "./motion.js";
import { asksFor } from "./stalls.js";
import { Tips } from "./tip.js";

// How much of one frame the rows and parts drawn again for news may take, by their last draws (`pass` in lists.js).
const A_GROUP_MS = 15;

// The rows of a long list that is itself in a row, like your requests on Home, each a view of its own too. They go when that one does.
export const rowsIn = (motion) => (motion.rows ??= new RowViews());

// How much of its 50ms a draw may take before what's left of it waits, as a page's pieces have it (page.js).
const ENOUGH = 20;
const MENDS_MS = 10_000,
  MEND_MS = 200;
// How long a page has to be quiet before the parts of it with no news of their own are drawn again, and the longest they wait for that. The
// first is a few groups' time (`redraw`).
const QUIET_MS = 4 * APART_MS,
  QUIET_MOST = 2000;

export class Row extends View {
  init({ own }) {
    this.own = own;
    this.motion = own.motion = new Motion();
    this.motion.own = own; // Which is how a card knows its row's view.
    if (own.inside) Object.assign(this.motion, { rows: own.inside });
  }
  render(cx) {
    if (!this.own.list) return div(); // Made ahead, and nothing to show yet.
    this.motion.coveredByPicture = this.own.list.motion.coveredByPicture;
    Object.assign(this.own, { drawn: true, shown: this.own.told });
    if (!this.own.kept) this.own.old = false; // On screen again, so from here on it's told like any other.
    return this.motion.drawing(cx, () => this.draw(cx));
  }
  draw(cx) {
    const { draw, list } = this.own,
      { motion } = this;
    // Its tooltips are its own, but the cards that give way to them, the boxes around the row and which row shows one are the list's.
    const { cards, rooms, group } = (list.motion.tips ??= new Tips());
    motion.tips ??= Object.assign(new Tips(), { cards, rooms, group, own: this.own });
    motion.tipsWithin = list.motion.tipsWithin;
    motion.scrolling = list.motion.scrolling;
    motion.back = list.motion.back;
    return draw(dress(motion.on(theme(), cx)), cx);
  }
}

// Made in a view's `init`, it has what a press on one of its rows does run as if on the view itself, and draws it after: a row's
// own `cx` redraws that row alone, and Herdr has no way to name the view around it. A task the view started is still its own.
// A timer or a task started in that one isn't, so what a press puts off, like the end of a fold or a file it reads, comes
// back through here as well.
// `quiet` is for what a draw starts that has nothing to show yet, like looking for a picture: only what it finds asks for a draw.
export function onView(cx) {
  const asked = [];
  let wake = null;
  const run = (press, { quiet = false } = {}) => {
    asked.push({ press, quiet });
    wake?.();
  };
  run.ran = 0; // How often it had the view drawn, for whoever says why that drew.
  cx.spawn(async (cx) => {
    const as = (cx, drawn) => ({
      notify: (view) => (view ? cx.notify(view) : drawn()),
      sleep: (ms) => cx.sleep(ms),
      open_url: (url) => cx.open_url(url),
      write_to_clipboard: (text) => cx.write_to_clipboard(text),
      read_from_clipboard: () => cx.read_from_clipboard(),
      // Herdr gives both to the view that's running, which is the row or the card that was pressed, and ends them without a word as that
      // closes. So they're no view's (2026-12-25: an answer sent from a card never went, nor did any after it). Such a one still ends with
      // the page it's in or a reload, as it was seen to in a window. Naming the view itself fails: it can't own a task from another's turn.
      timer: { after: (ms, then, how) => cx.timer.after(ms, () => run(then), { owner: null, ...how }) },
      spawn: (task, how) => cx.spawn((cx) => task(as(cx, () => run(() => {}))), { owner: null, ...how }),
    });
    const own = as(cx, () => {}); // It's drawn after each press anyway, and a quiet one has nothing to show.
    for (;;) {
      if (!asked.length)
        await new Promise((resolve) => {
          wake = resolve;
        });
      const now = asked.splice(0);
      for (const { press } of now) {
        try {
          press(own);
        } catch (e) {
          console.log(`a press on a row failed: ${e?.message ?? e}`);
        }
      }
      if (now.every(({ quiet }) => quiet)) continue;
      run.ran++;
      asksFor("a press in a row, or what it put off", cx);
    }
  });
  return run;
}

// Whether the pointer is on something in it, or in a row of its own.
const isUnder = ({ motion }) =>
  Boolean(motion?.over.size) || [...(motion?.rows?.views.values() ?? [])].some((own) => isUnder(own));

const boxOf = (id, { entity }) => v_flex().id(`view-${id}`).relative().flex_none().child(entity);

// One view's rows. It draws itself in `drawing`, and each row through `row`.
export class RowViews {
  // `keeps` are ids whose views stay while the view shows something else, so coming back isn't drawn twice to make them again.
  // Herdr never says the pointer left one that went, so what was lit in it is put out, and it's drawn again as it comes back.
  constructor(keeps = []) {
    this.views = new Map();
    this.reserve = 0;
    this.spare = [];
    this.draws = new Map();
    this.stays = new Set();
    this.apart = new Set();
    this.keeps = new Set(keeps);
    this.ids = []; // What the last draw had.
    this.as = null;
    this.together = new Set();
    this.asNew = false;
    this.resting = new Set(); // The parts that wait until the page is quiet.
    this.quiet = this.longest = null; // The waits for that, each an object of its own, so one that another took over from does nothing.
    this.settled = true;
    this.pressed = new Set(); // The parts a press ran in since the last draw, and of the draws not settled yet.
    this.at = new Set();
  } // By a row's id: { entity, draw, list }, and what the last whole draw drew.

  // Makes the views of the kept ones before the first draw, from where a view can be made, like `init`. Otherwise that draw has all of them
  // in it, and where Herdr cuts it off none is ever made, so every draw after it is as long and is cut off too (Home, 2026-12-24).
  // With a `name`, those the panel's last copy drew are made too: a list drawn whole after an update ran out of time halfway, and its
  // lower rows blinked. `was` is the last copy's, for a list there's more than one of.
  ahead(cx, name = null, was = null) {
    if (checking()) return;
    if (was) this.ids = [...was.ids];
    if (was || (name && takeOver(`rows of ${name}`, this, ["ids"]))) this.carried = Date.now();
    for (const id of new Set([...this.keeps, ...this.ids])) {
      if (!this.views.has(id)) this.make(cx, id, {});
      // A section's own list can also run out of its first draw halfway down a long page.
      const inside = was?.views?.get(id)?.motion?.rows;
      if (inside?.ids.length) {
        // In Herdr the new row's init can still be ahead of it, so it has no motion yet.
        const own = this.views.get(id);
        const rows = own.motion ? rowsIn(own.motion) : (own.inside = new RowViews());
        rows.ahead(cx, null, inside);
      }
    }
  }
  make(cx, id, now) {
    const own = { ...now, id, told: now, kept: this.keeps.has(id) };
    own.entity = cx.new(Row, { own });
    this.views.set(id, own);
  }

  // A search can replace all its rows on one key. Herdr can't make a view during a draw, so have empty ones
  // ready for the first results. Each is used once: no result inherits another's drawing or hover.
  prepare(id) {
    if (!this.spare.length || this.views.has(id)) return;
    const own = this.spare.pop();
    own.id = id;
    this.views.set(id, own);
  }

  // `most` is how many rows with no view yet are drawn here, about as many as are in sight. A row past those that says how `tall` it
  // is leaves only its room until its view is there, a moment later, or a long list would draw each row twice as it first shows.
  // So does every such row from when `full()` says that this draw has taken long enough. In a list with no `full` of its own any row
  // does from when Herdr would soon cut the draw off, with no room where it says no height: views are made only after a whole draw, so one
  // that's cut off would never get shorter.
  // `as` is for a page of a few large parts: its size and whatever else all of them go by, as one string. While that's the same they always come
  // a few at a time (`redraw`), since Herdr has a panel drawn whole for much that's no news to any of them.
  // `together` names the parts that then come in one frame with the first, where the page draws something over them that goes with what they show.
  drawing(cx, draw, { most = Infinity, full = null, as = null, together = [] } = {}) {
    this.now = new Map();
    this.stays = new Set();
    this.apart = new Set(); // Those with a view that this draw doesn't show in it.
    this.left = most;
    this.full = full;
    this.settled = false;
    for (const id of this.pressed) this.at.add(id);
    this.pressed.clear();
    this.colors = JSON.stringify(theme()); // Part of every row's look.
    const now = as && `${this.colors} ${as}`;
    this.asNew ||= now !== this.as; // Until they're told, which can be after another draw. So for these too.
    for (const id of together) this.together.add(id);
    this.as = now;
    const el = draw();
    this.draws = this.now;
    this.ids = [...this.now.keys()];
    // A view can't be made or told of a change in a draw. A cut-off one never gets here, and the rows stay as the last whole one had them.
    if (this.draws.size || this.views.size || this.spare.length < this.reserve)
      cx.timer.after(0, (cx) => this.settle(cx));
    return el;
  }

  // The row `draw(t)` draws, where `t` is the row's own, for its highlights and tooltips. Until its view is made, a moment
  // after it first shows, it's drawn in the list. A check draws once and is gone before that.
  // `over` is what the list draws over the row, on its box, one thing or a list of them, for a mark that turns (docs/mods.md, "What a drawing costs").
  // `look` is everything the row's looks come from, as one string. While it's the same the row isn't drawn again with the list,
  // so a page that adds rows as it's scrolled draws only those. Without one, it's drawn each time the list is.
  // `alone` is for a row so large that the list's draw has no time for it: it's only ever drawn in its view, and leaves its room until then.
  // `news` is for a part of a page (`as`) that takes long: what it's made of, as one string. While that's the same, and you aren't at it, it isn't
  // drawn with the page but once that is quiet. So a press draws what it changed at once, and the rest once for all presses in a row. Unlike `look`
  // it can leave something out, which then only comes a moment later.
  row(t, id, draw, { look = null, over = null, tall = null, alone = false, news = null } = {}) {
    if (checking()) return draw(t);
    if (this.now.has(id)) return draw(t); // A second one called the same: a view is one row's.
    this.now.set(id, { draw, list: t, look: look === null ? null : `${this.colors}\n${look}`, news });
    const back = this.views.get(id);
    // The view of one that's back would show its last drawing for one more draw, so where it says something else by now this is as for a new one.
    if (back?.old && !back.kept && (look === null || this.now.get(id).look !== back.shown?.look)) this.apart.add(id);
    const own = this.apart.has(id) ? null : this.first(id);
    if (own) return boxOf(id, own).children([over].flat().filter(Boolean));
    const late = --this.left < 0 || Boolean(this.full?.()),
      waits = alone || (late && tall !== null) || (!this.full && t.motion.spent >= ENOUGH);
    if (!waits) return draw(t);
    return div()
      .h(tall ?? 0)
      .flex_none();
  }

  // Any other part of the view as one of its own, in `box`, which says where it is: a scroll bar or a menu's button, beside a
  // mark that turns (docs/mods.md, "What a drawing costs"), or what follows the pointer. `look` is as a row's. In its own view
  // `draw(t, cx)` has the view's `cx` too, and with `alone` it's only ever drawn there, as a row is. While the page scrolls, `rests` leaves it as it
  // is until that's over: drawn again after each step, it had Herdr lay the page out twice for one (2026-12-28).
  part(t, id, draw, box, { look = null, alone = false, rests = false } = {}) {
    if (checking()) return box.child(draw(t));
    this.now.set(id, { draw, list: t, look: look === null ? null : `${this.colors}\n${look}`, rests });
    const own = this.first(id)?.entity;
    return own || !alone ? box.child(own ?? draw(t)) : box;
  }
  // A row's view. One made ahead, or back from `away`, draws right after the list does, so it's told what already here.
  first(id) {
    const own = this.views.get(id);
    if (own && (!own.drawn || own.old)) this.tell(own, this.now.get(id));
    return own;
  }
  // For while nobody sees the view: what a row drew last is old by the time it's back. Herdr shows that drawing again unless the row's view
  // itself was told to draw, so each kept one is, once, and its first draw back has what's true by then. The others see to it in `row`,
  // since a long list would draw them all at once.
  /** @param {Iterable<string>} [ids] */
  away(cx, ids = this.views.keys()) {
    for (const id of ids) {
      const own = this.views.get(id);
      if (!own?.drawn || own.old) continue;
      own.old = true;
      own.motion?.rows?.away(cx);
      if (own.kept) cx.notify(own.entity);
    }
  }
  isOld(id) {
    return Boolean(this.views.get(id)?.old);
  }

  tell(own, now) {
    Object.assign(own, now, { told: now, old: false });
  }

  // For a draw with no time left for this one: its view as it is, or null where it has drawn nothing yet.
  still(id) {
    const own = this.views.get(id);
    if (!own?.drawn || this.now.has(id)) return null;
    this.now.set(id, own.told);
    this.stays.add(id); // So it isn't drawn again for this.
    return boxOf(id, own);
  }

  // For when the view shows something else in the rows' place. They're made again after it, since Herdr never says the pointer
  // left one, and it would come back lit.
  leave(cx) {
    this.draws = new Map();
    cx.timer.after(NEXT, (cx) => this.settle(cx));
  }

  // Lets go of all of them, for a list in a row that goes itself.
  drop() {
    for (const own of this.views.values()) {
      own.gone = true;
      own.motion?.letGo();
      own.motion?.rows?.drop();
      own.entity.release();
    }
    this.views.clear();
    for (const own of this.spare.splice(0)) own.entity.release();
  }
  // Puts out the kept ones, or `all`. For when another page shows, which draws none of these.
  putOut(all = false) {
    for (const id of all ? this.views.keys() : this.keeps) this.out(this.views.get(id));
  }
  // Puts out what's lit in one and takes down its tooltip. It's drawn again as it comes back.
  out(own) {
    if (!own?.motion) return;
    const { over, tips, rows } = own.motion;
    rows?.putOut(true);
    if (!over.size && !tips?.over.size && !tips?.warm) return;
    own.motion.away();
    tips?.away();
    own.look = null;
  }

  // One that failed on what an older copy handed on shows nothing, so the list is drawn again with what it has now.
  mend(cx) {
    const broke = [...this.views.values()].filter((own) => own.broke);
    for (const own of broke) Object.assign(own, { broke: false, look: null, shown: null });
    if (broke.length) cx.notify();
  }

  // Whether one that isn't as it was can wait until the page is quiet. Asked before it's told.
  canRest(own, now) {
    if (now.rests) return !own.old && !this.at.has(own.id);
    return (
      this.as !== null &&
      !this.asNew &&
      !own.old &&
      typeof now.news === "string" && // Only a part that says it: any other comes as ever.
      now.news === own.shown?.news &&
      !this.together.has(own.id) &&
      !this.at.has(own.id) &&
      !isUnder(own)
    );
  }
  // After each draw of the page, for the parts that wait: that one has them wait anew.
  rest(cx) {
    this.settled = true;
    if (!this.resting.size) return;
    const quiet = (this.quiet = {});
    cx.timer.after(QUIET_MS, (cx) => this.quiet === quiet && this.wake(cx));
    if (this.longest) return;
    const longest = (this.longest = {});
    cx.timer.after(QUIET_MOST, (cx) => this.longest === longest && this.wake(cx));
  }
  wake(cx) {
    this.quiet = this.longest = null;
    if (!this.settled) return; // The page has just drawn again, and has them wait anew or not.
    const due = [...this.resting].filter(
      (own) => !own.gone && !own.old && this.draws.has(own.id) && own.shown !== own.told,
    );
    this.resting.clear();
    this.redraw(due, cx);
  }

  settle(cx) {
    this.mend(cx);
    while (this.spare.length < this.reserve) {
      const own = {};
      own.entity = cx.new(Row, { own });
      this.spare.push(own);
    }
    const again = [];
    // A row can draw after this. Only the first draws can fail so, and `carried` is where rows were handed on.
    if (this.carried && Date.now() - this.carried < MENDS_MS) cx.timer.after(MEND_MS, (cx) => this.mend(cx));
    let made = false;
    for (const [id, now] of this.draws) {
      const own = this.views.get(id);
      if (own && this.stays.has(id)) continue;
      if (own) {
        if (this.apart.has(id)) made = true;
        if (!own.kept) own.old = false;
        // By what it really drew last, since being told isn't being drawn.
        const same = now === own.shown || [own.look, own.shown?.look].every((look) => look && look === now.look),
          rests = this.canRest(own, now);
        if (now !== own.told) this.tell(own, now); // Or one left as it was would take back a look that was put out.
        if (same) continue;
        // The list shows it in its view at its next draw, with its old words until that has drawn.
        if (this.apart.has(id)) cx.notify(own.entity);
        else if (rests) this.resting.add(own);
        else {
          this.resting.delete(own);
          again.push(own);
        }
        continue;
      }
      this.make(cx, id, now);
      made = true;
    }
    for (const [id, own] of this.views) {
      if (this.draws.has(id)) continue;
      // Herdr never says the pointer left a row that went.
      if (this.keeps.has(id)) {
        this.out(own);
        continue;
      }
      own.gone = true;
      for (const cards of own.list?.motion.tips?.cards ?? []) {
        const left = cards.dropped(own);
        if (left === null) made = true;
        else if (left && !left.gone) cx.notify(left.entity);
      }
      own.motion?.letGo();
      own.motion?.rows?.drop();
      own.entity.release();
      this.views.delete(id);
    }
    this.redraw(again, cx);
    for (const id of this.at) if (!this.stays.has(id)) this.at.delete(id); // One the draw had no time for still has its turn to come.
    this.rest(cx);
    if (made) asksFor("rows that are new", cx);
  }
  // Home's parts take 33ms together, so they come a few at a time, each group in a frame of its own, and the one under the pointer first: what you
  // press is in it, and shows in one short frame. Rows do so only for news of a session, since what moves in one can go with what moves in another.
  redraw(again, cx) {
    const groups = [[]],
      { together, asNew, at } = this,
      isFirst = (own) => together.has(own.id),
      rank = (own) => (at.has(own.id) || isUnder(own) ? 2 : Number(isFirst(own))),
      said = justSaid(),
      isApart = (own) => (this.as === null ? said || own.list?.motion.forNews : !asNew);
    if (this.as !== null && !asNew) again.sort((a, b) => rank(b) - rank(a));
    // Those that had no time in this draw come in the one that goes on from it.
    this.asNew &&= this.stays.size > 0;
    this.together = new Set([...together].filter((id) => this.stays.has(id)));
    let ms = 0;
    for (const own of again) {
      const { took = 0 } = own.motion ?? {};
      if (ms && ms + took > A_GROUP_MS && !isFirst(own) && isApart(own)) {
        groups.push([]);
        ms = 0;
      }
      groups.at(-1).push(own);
      ms += took;
    }
    // The page itself drew just now, so with nobody at any of them the first waits for a frame of its own too.
    if (this.as !== null && !asNew && again.length && !rank(again[0])) groups.unshift([]);
    groups.forEach((group, i) => {
      if (!i) return group.forEach((own) => cx.notify(own.entity));
      // One that has drawn by then has what it was told.
      cx.timer.after(i * APART_MS, (cx) =>
        group.forEach((own) => !own.gone && own.shown !== own.told && cx.notify(own.entity)),
      );
    });
  }
}

// The parts of a page whose draw may run out of time, as Herdr cuts a long one off and lays an error over the page. Once a draw has
// taken ENOUGH, the parts left stay as they were, and the draw right after goes on from there, so each gets its turn however slow the
// computer is. One that was being drawn as Herdr cut it off stays as it was too, and has another go once the others had theirs.
export class Round {
  constructor() {
    this.left = null; // The part to go on from: the first with no time left for it, or the one that was cut off.
    this.goesOn = false; // Whether the draw to come goes on from it.
    this.again = false; // Whether this is the last pass, after a round that took several draws.
    this.at = null; // The part being drawn, until the draw is whole.
    this.asked = false; // Whether it asked for the next draw itself.
  }
  draw(cx, draw) {
    this.skips = this.at;
    if (this.at !== null) Object.assign(this, { left: this.at, goesOn: true });
    const from = this.goesOn ? this.left : null;
    // Anything else that draws the page meanwhile starts a round of its own.
    if (from === null && !this.asked) this.again = false;
    Object.assign(this, { from, any: false, asked: false, goesOn: from !== null, left: null, at: null });
    const el = draw();
    this.at = null;
    this.goesOn = false;
    const next = (why, change) =>
      cx.timer.after(0, (cx) => {
        Object.assign(this, change);
        asksFor(why, cx);
      });
    if (this.left !== null) next("a page that ran out of time", { goesOn: true });
    // What was asked for while a round went on may be about a part that had its turn by then, or the round went on from one that has gone.
    else if (from !== null && (!this.again || this.from !== null))
      next("a page that is whole again, once more", { again: true, asked: true });
    return el;
  }
  // Whether the part `id` is drawn now. The first that's due always is, however late, or none ever would be.
  has(id, motion) {
    if (this.from === id) {
      this.from = null;
      if (this.skips === id) return false;
    }
    if (this.from !== null || this.left !== null) return false;
    if (this.any && motion.spent >= ENOUGH) {
      this.left = id;
      return false;
    }
    this.at = id;
    return (this.any = true);
  }
}
