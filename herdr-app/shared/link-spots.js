// Where the links in a paragraph are, so resting on one can say what it is. Herdr draws a paragraph as one text and says only
// that a link in it was pressed, never that the pointer is on one (asked for in herdrdev/herdr-app#2050: with that, this file can go).
// So the first time the pointer comes onto a paragraph with a link, Herdr lays the same words out again, unseen, once up to each
// place a line can end. How tall each comes out says which line it ends on, and how wide a piece of a line is says how far in a link
// starts. That's Herdr's own layout, so it holds for any font, size and width, and nothing here guesses at letters.
// A small box then lies over each link, with a tooltip like any control's (tip.js). It takes no presses.

import { div } from "gpui-kit";
import { TextView } from "gpui-base";
import { settings, shared } from "herdr";
import { breaksIn } from "./code-colors.js";
import { dollars } from "./dollars.js";
import { within } from "./hover-card.js";
import { NEXT, Motion, drawRow } from "./motion.js";
import { Row } from "./row-views.js";
import { tipOn } from "./tip.js";

const CODE = /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/y,
  LINK = /\[((?:[^[\]\\]|\\.|\[[^[\]]*\])*)\]\((<[^<>\n]*>|(?:[^()\s]|\([^()\s]*\))+)(\s+"[^"]*")?\)/y,
  BARE = /https?:\/\/[^\s<>]*[^\s<>.,:;!?'")\]*_]/y,
  STRONG = /(\*\*|__|\*|_|~~)(?=\S)([\s\S]*?\S)\1(?![*_])/y;
const ITEM = /^ {0,3}(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/;
// A list's item further in than the first, or after it, at the start of a line.
const NEXT_ITEM = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/;
// What this can't lay out in pieces: a picture or HTML in the words, a link by a name, or a line that ends where it's told to. And in one
// item, a second paragraph or a list under it.
const NOT = /!\[|<[a-z/!]|\]\[|^\s*\[[^\]]+\]:|\\\n|  \n|^\s*(?:>|#|```|~~~|\|)/im,
  NOT_ONE = /\n[ \t]*\n|\n\s*(?:[-*+]|\d+[.)])\s/;

// A list with others in it as its items, each { before, words }: what's over it, just as it's written, and its own with its bullet. Anything
// else is one item with nothing over it.
export function itemsOf(source) {
  const items = [];
  let at = 0;
  for (const line of source.split("\n")) {
    if (!items.length || (ITEM.test(source) && NEXT_ITEM.test(line)))
      items.push({ before: source.slice(0, at), words: line });
    else items.at(-1).words += `\n${line}`;
    at += line.length + 1;
  }
  return items;
}

// The two that read a paragraph for `runsOf`. On their own, since a function made at each call that calls itself stays in memory until the
// engine clears.
const add = (runs, text, open, close, url) => {
  const last = runs.at(-1);
  if (last && last.open === open && last.close === close && last.url === url && !open.endsWith("`")) last.text += text;
  else if (text) runs.push({ text, open, close, url });
};
const read = (runs, words, open, close, url) => {
  for (let at = 0; at < words.length;) {
    const is = (pattern) => {
      pattern.lastIndex = at;
      return pattern.exec(words);
    };
    let found;
    if (words[at] === "\\" && at + 1 < words.length) {
      add(runs, words.slice(at, at + 2), open, close, url);
      at += 2;
      continue;
    }
    if ((found = is(CODE))) add(runs, found[2], open + found[1], found[1] + close, url);
    else if (!url && (found = is(LINK)))
      read(runs, found[1], `${open}[`, `](${found[2]}${found[3] ?? ""})${close}`, found[2].replace(/^<|>$/g, ""));
    else if (!url && (found = is(BARE))) add(runs, found[0], open, close, found[0]);
    else if (!(/[_\w]/.test(words[at - 1] ?? "") && words[at] === "_") && (found = is(STRONG)))
      read(runs, found[2], open + found[1], found[1] + close, url);
    else {
      add(runs, words[at++], open, close, url);
      continue;
    }
    at += found[0].length;
  }
};

// A paragraph as `{ lead, runs, text }`: its bullet or number, and its words in runs that are written alike, each { text, open, close, url }.
export function runsOf(source) {
  const lead = NEXT_ITEM.exec(source)?.[0] ?? "",
    said = source.slice(lead.length);
  if (NOT.test(said) || NOT_ONE.test(said)) return null;
  const runs = [];
  read(runs, said, "", "", null);
  return { lead, runs, text: runs.map((run) => run.text).join("") };
}

// The Markdown of its words from one place in `text` to another. Blanks at the end of a run go outside its marks, or they'd be read as letters.
export function slice({ runs }, from, to) {
  let at = 0,
    out = "";
  for (const { text, open, close } of runs) {
    const part = text.slice(Math.max(0, from - at), Math.max(0, to - at)),
      [, before, words, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(part);
    out += words ? before + open + words + close + after : part;
    at += text.length;
  }
  return out.trim();
}

// The places a line may end in, which count a curly quote as a straight one and any letter past those as a letter.
const placesIn = (text) =>
  breaksIn(
    text
      .replace(/[^\S\u00a0]/g, " ") // No line ends at a no-break space (pretty.js).
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[^ -~]/g, "a"),
  );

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

const PASS = 30, // How many are laid out in one draw,
  LETTERS = 6000, // and how much of a list they may have over them.
  MOST = 240; // Places in one paragraph, past which it has no previews: about 200 words up to its last link.

// Longer than any bullet's inset, so the widest line of a list is the one it's on.
const RULE = "m".repeat(24);
// What sets how far in each item stands: its bullet and those of the items it's in. A number counts on from those over it, so where there is
// one it's the bullets of the whole list up to there. In one pass, since a list can be long.
function insetsOf(items) {
  const chain = [],
    inOf = (lead) => /^[ \t]*/.exec(lead)[0].length;
  let all = "";
  return items.map(({ words }) => {
    const lead = NEXT_ITEM.exec(words)?.[0];
    if (!lead) return "";
    while (chain.length && inOf(chain.at(-1)) >= inOf(lead)) chain.pop();
    chain.push(lead);
    all += all ? `i\n${lead}` : lead;
    return chain.some((one) => /\d/.test(one)) ? all : chain.join("i\n");
  });
}
// All of them laid out, a few in each draw.
async function inDraws(all, lay) {
  const sizes = [];
  for (let i = 0, next = 0; i < all.length; i = next) {
    for (let letters = 0; next < all.length && next < i + PASS && (next === i || letters < LETTERS); next++)
      letters += all[next].words.length;
    sizes.push(...(await lay(all.slice(i, next))));
  }
  return sizes;
}
// Finds them: `lay(list)` gives the size of each { words, wide } laid out, and the answer is each link's boxes, one for each line it's on.
// An item in a list is laid out under all that's over it, as it's drawn, so its place in the list comes with it.
export async function spotsOf(source, lay) {
  if (NOT.test(source)) return [];
  const every = itemsOf(source),
    insets = insetsOf(every);
  const items = every.flatMap(({ before, words }, i) => {
    const said = runsOf(words),
      links = said ? linksIn(said) : [];
    if (!links.length) return [];
    const all = [...placesIn(said.text), said.text.length],
      end = links.at(-1).to;
    return [
      { said, links, before, inset: said.lead && insets[i], ends: all.slice(0, all.findIndex((at) => at >= end) + 1) },
    ];
  });
  if (!items.length || items.reduce((sum, { ends }) => sum + ends.length, 0) > MOST) return [];
  // The words over an item only move it down, so they're laid out once, for its place, and its lines are found with the bullets alone.
  const up = [
      { words: RULE.slice(0, 1), wide: true },
      ...items.flatMap(({ said, before, inset, ends }) => [
        { words: before + said.lead + slice(said, 0, ends[0]), wide: false },
        ...ends.map((to) => ({ words: inset + slice(said, 0, to), wide: false })),
      ]),
    ],
    tall = (await inDraws(up, lay)).map(({ height }) => height);
  const one = tall.shift(),
    parts = [];
  for (const { said, links, inset, ends } of items) {
    const { text } = said,
      top = tall.shift() - one,
      high = tall.splice(0, ends.length),
      starts = [];
    high.forEach((its, i) => (starts[Math.round((its - high[0]) / one)] ??= i ? ends[i - 1] : 0));
    for (const link of links)
      starts.forEach((start, line) => {
        const from = Math.max(link.from, start),
          to = Math.min(link.to, starts[line + 1] ?? Infinity);
        if (text.slice(from, to).trim())
          parts.push({
            link,
            y: top + line * one,
            inset,
            upTo: slice(said, start, to),
            words: slice(said, from, to),
          });
      });
  }
  // Every bullet's inset once.
  const leads = [...new Set(parts.map(({ inset }) => inset).filter(Boolean))];
  const sizes = await inDraws(
    [
      ...parts.flatMap(({ upTo, words }) => [
        { words: upTo, wide: true },
        { words, wide: true },
      ]),
      { words: RULE, wide: true },
      ...leads.map((lead) => ({ words: lead + RULE, wide: true })),
    ],
    lay,
  );
  const [rule, ...wide] = sizes.slice(2 * parts.length).map(({ width }) => width);
  return parts.map(({ link, y, inset }, i) => {
    const { width } = sizes[2 * i + 1];
    return {
      url: link.url,
      bare: link.bare,
      x: (inset ? wide[leads.indexOf(inset)] - rule : 0) + sizes[2 * i].width - width,
      y,
      width,
      height: one,
    };
  });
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
    const laid = [Math.round(box.width), settings().zoom ?? 1, JSON.stringify(shared("tc.docs.font") ?? null)].join(
      "|",
    );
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
  rests(own, { box }, cx) {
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
              .child(TextView.markdown(`${ask.id}-words`, dollars(ask.words).text)),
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
    .children(own ? [own] : []);
};
