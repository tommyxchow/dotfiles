// Where the links in a paragraph are, so resting on one can say what it is. Herdr draws a paragraph as one text and says only
// that a link in it was pressed, never that the pointer is on one (asked for in herdrdev/herdr-app#2050: with that, this file can go).
// So the first time the pointer comes onto a paragraph with a link, Herdr lays the same words out again, unseen, once up to each
// place a line can end. How tall each comes out says which line it ends on, and how wide a piece of a line is says how far in a link
// starts. That's Herdr's own layout, so it holds for any font, size and width, and nothing here guesses at letters.
// A small box then lies over each link, with a tooltip like any control's (tip.js). It takes no presses.

import { div } from "gpui-kit";
import { TextView } from "gpui-base";
import { settings } from "herdr";
import { forHerdr } from "./dollars.js";
import { within } from "./hover-card.js";
import { NEXT, Motion, drawRow } from "./motion.js";
import { Row } from "./row-views.js";
import { tipOn } from "./tip.js";
import { boxesOf, runsOf } from "./word-boxes.js";
import { textLayout } from "./reading-font.js";

export { runsOf };

// Its links, each { url, bare, from, to } in `text`. One with bold or code in it is several runs, and a `bare` one is its own address.
export function linksIn({ runs }) {
  const out = [];
  let at = 0;
  for (const { text, url, close } of runs) {
    const last = out.at(-1);
    if (url && last?.to === at && last.url === url && close.includes("](")) last.to += text.length;
    else if (url) out.push({ url, bare: !close.includes("]("), from: at, to: at + text.length });
    at += text.length;
  }
  return out;
}

// Each link's boxes, one for each line it's on, as { url, bare, x, y, width, height }.
export async function spotsOf(source, lay) {
  const found = await boxesOf(source, linksIn, lay);
  return (found ?? []).map(({ ref: { url, bare }, x, y, width, height }) => ({ url, bare, x, y, width, height }));
}

// One page's, kept on its Motion. Each paragraph with a link has a small view of its own over it, with its boxes. They're made for all
// that are drawn at once, as the pointer first rests on one, so the page is drawn once more then and never for what the pointer does after.
const REST = 90, // In ms. A hand on its way over a page is off a paragraph sooner, and a tooltip takes far longer to open.
  LATE = 600, // For sizes that never come. By then a tooltip would have been up.
  LOOK = 8,
  FAR = 10_000,
  VIEWS = 48, // More than a tall page has in sight.
  KEPT = 60;
class LinkSpots {
  constructor() {
    this.drawn = new Map(); // The paragraphs drawn since the views were last made, by id, the newest at the end.
    this.views = new Map();
    this.known = new Map(); // What was found, by the words and how they were laid out: their width, zoom and font.
    this.on = null; // The paragraph the pointer was on last.
    this.nth = 0;
  }
  // As a paragraph is drawn: its view, once it has one.
  draws(t, id, words) {
    this.drawn.delete(id);
    this.drawn.set(id, { t, words });
    return this.of(id, words)?.entity;
  }
  of(id, words) {
    const own = this.views.get(id);
    return own?.words === words ? own : null;
  }
  // The pointer is on paragraph `id`. `box` is where that is in the window.
  enter(id, words, says, box, cx) {
    const laid = [Math.round(box.width), settings().zoom ?? 1, textLayout()].join("|");
    if (this.on?.id === id && this.on.words === words && this.on.laid === laid) {
      this.on.box = box;
      return;
    }
    const on = (this.on = { id, words, laid, box }),
      own = this.of(id, words);
    if (own?.laid === laid) {
      if (own.spots && this.shows(own, says)) cx.notify(own.entity); // CI has ended since, say.
      return;
    }
    cx.timer.after(REST, (cx) => {
      const at = globalThis.window?.mouse_position?.();
      if (this.on !== on) return;
      if (at && !within(at, on.box)) {
        this.on = null; // It's off the page, and may come back to the same one.
        return;
      }
      if (!this.of(id, words)) this.make(cx);
      this.find(this.of(id, words), on, says, cx);
    });
  }
  // A press puts its tooltip away, also one that's still on its way.
  pressed(id) {
    if (this.on?.id === id) this.on.pressed = true;
  }
  make(cx) {
    const had = this.views;
    this.views = new Map(
      [...this.drawn].slice(-VIEWS).map(([id, { t, words }]) => {
        const was = this.of(id, words);
        if (was) return [id, was];
        const own = { id, words, laid: null, list: t, asks: [], spots: null, says: new Map(), tells: null };
        own.draw = (t) => layer(t, own);
        own.entity = cx.new(Row, { own });
        return [id, own];
      }),
    );
    this.drawn.clear();
    cx.notify();
    for (const [id, was] of had)
      if (this.views.get(id) !== was)
        cx.timer.after(2 * NEXT, () => {
          was.gone = true;
          was.motion?.letGo();
          was.entity.release();
        });
  }
  find(own, on, says, cx) {
    if (!own) return;
    const { words, laid } = on,
      key = `${laid}|${words}`,
      shows = (cx, spots) => {
        own.spots = spots;
        if (spots) this.shows(own, says);
        if (!drawRow(cx, own)) return;
        cx.timer.after(NEXT, (cx) => this.rests(own, on, cx));
      };
    own.laid = laid;
    if (this.known.has(key)) {
      shows(cx, this.known.get(key));
      return;
    }
    cx.spawn(async (cx) => {
      const found = await spotsOf(words, (list) => this.lay(own, list, cx)).catch((e) => {
        console.log(`the links in a paragraph couldn't be found: ${e?.message ?? e}`);
        return null;
      });
      if (own.gone || own.laid !== laid) return;
      own.asks = [];
      if (found) {
        if (this.known.size >= KEPT) this.known.clear();
        this.known.set(key, found);
      } else {
        own.laid = null; // Tried again as the pointer next moves on it.
        if (this.on === on) this.on = null;
      }
      shows(cx, found);
    });
  }
  shows(own, says) {
    const was = JSON.stringify([...own.says]);
    own.tells = says;
    own.says = new Map(own.spots.map(({ url }) => [url, says(url)]));
    return JSON.stringify([...own.says]) !== was;
  }
  async lay(own, list, cx) {
    const nth = ++this.nth;
    own.asks = list.map((ask, i) => ({ ...ask, id: `lay-${nth}-${i}`, size: null }));
    const { asks } = own;
    cx.notify(own.entity);
    for (let left = LATE / LOOK; asks.some(({ size }) => !size); left--) {
      if (own.gone || own.asks !== asks || left <= 0)
        throw new Error(left > 0 ? "it changed meanwhile" : "no sizes came");
      await cx.sleep(LOOK);
    }
    return asks.map(({ size }) => size);
  }
  // Herdr says the pointer is on something only as it moves, and it can have stopped on a link by the time that's known.
  rests(own, { box, pressed }, cx) {
    if (pressed) return;
    const at = globalThis.window?.mouse_position?.(),
      zoom = settings().zoom ?? 1;
    if (!at || own.gone || !own.spots) return;
    own.spots.forEach(({ x, y, width, height }, i) => {
      const bounds = { x: box.x + x * zoom, y: box.y + y * zoom, width: width * zoom, height: height * zoom };
      if (within(at, bounds)) own.motion?.tips?.move(`${own.id}-to-${i}`, { position: at, bounds }, asIts(cx, own));
    });
  }
}

// A page's `cx` as the small view's own, so what its tooltip starts draws that and not the page.
const asIts = (cx, own) => ({
  notify: () => drawRow(cx, own),
  timer: { after: (ms, then) => cx.timer.after(ms, (cx) => own.gone || then(asIts(cx, own))) },
  spawn: (task) => cx.spawn((cx) => task(asIts(cx, own))),
  sleep: (ms) => cx.sleep(ms),
});

// What a tooltip has was put together as the pointer came, and the theme can have changed since.
export const inTheme = (t, says) => (says?.hue ? { ...says, color: t[says.hue] } : says);

// What was asked for can have come since the pointer did.
const saysOn = (own, url) => {
  const had = own.says.get(url),
    says = had?.looks ? own.tells(url) : had;
  own.says.set(url, says);
  return says;
};
const nothingMore = (says) => typeof says === "string" || (says?.bare && !says.looks);

const layer = (t, own) =>
  div()
    .absolute()
    .inset_0()
    .children(
      own.asks.map((ask) =>
        div()
          .absolute()
          .top(0)
          // Far off the page: a press on these words would hand their link to the system, whatever it is.
          .left(-2 * FAR)
          .opacity(0)
          .map((el) => (ask.wide ? el.w(FAR).flex() : el.w_full()))
          .child(
            div()
              .id(ask.id)
              .map((el) => (ask.wide ? el.flex_none() : el.w_full()))
              .on_size_change(({ width, height }) => {
                const zoom = settings().zoom ?? 1;
                ask.size = { width: width / zoom, height: height / zoom };
              })
              .child(TextView.markdown(`${ask.id}-words`, forHerdr(ask.words).text)),
          ),
      ),
    )
    .children(
      (own.spots ?? []).map(({ url, bare, x, y, width, height }, i) => {
        const says = saysOn(own, url);
        return div()
          .id(`${own.id}-to-${i}`)
          .absolute()
          .left(x)
          .top(y)
          .w(width)
          .h(height)
          .map(
            // An address nothing is known of has nothing to add to itself.
            tipOn(t, `${own.id}-to-${i}`, bare && nothingMore(says) ? null : inTheme(t, says)),
          );
      }),
    );

// Goes on the box right around a paragraph's text, as wide as it. `words` is the Markdown just as it's drawn, and `says(url)` what a
// link's tooltip has (link-says.js).
const HAS = /\]\(|https?:\/\//;
export const linkTips = (t, id, words, says) => (el) => {
  if (!says || !(t.motion instanceof Motion) || !HAS.test(words)) return el;
  const links = (t.motion.links ??= new LinkSpots()),
    own = links.draws(t, id, words);
  return el
    .id(`${id}-links`)
    .relative()
    .on_mouse_move(({ bounds }, cx) => {
      if (bounds) links.enter(id, words, says, bounds, cx);
    })
    .on_mouse_down("left", () => links.pressed(id))
    .children(own ? [own] : []);
};
