// Modified by tc from Herdr's command palette (frame/palette, version in mod.json), under the Apache License 2.0
// (herdr-app/LICENSE in the dotfiles repo). The search over the whole window: the box at the sidebar's top opens it, and
// so does the shortcut Herdr's command list had. Changes here:
// - It finds pages, agents, docs, spaces and tabs as well as commands (places.js, commands.js), in groups, the one with
//   the best match first (find.js). Herdr's ranks one flat list of commands.
// - It's drawn as our other menus and lists are, in the look our mods share (shared/look.js), and its top stays where it
//   is as the list below gets shorter, since that's where you're looking.
// - The pointer and the arrow keys move the same pick, so only one row is ever lit, and it's the one Enter runs.
// - A group that shows only some of what it has ends in a row that shows the rest.
// - What's picked is followed by what it is and not by its place, so an agent that starts meanwhile can't change it.
//
// It comes and goes at once, with no motion, like anything opened from the keyboard many times a day.

import { View, div, svg } from "gpui-kit";
import { InputState, ScrollHandle, h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, keys, notify, props, settings, theme } from "herdr";
import { GROUPS, ONCE, commandList, keysOf, modPalettes, runCommand } from "./commands.js";
import { find, grouped } from "./find.js";
import { agentItems, docItems, pageItems, placeItems } from "./places.js";
import { Requests } from "./requests.js";
import { textButton } from "./shared/buttons.js";
import { pressed } from "./shared/counted.js";
import { DOC_WORDS } from "./shared/docs-page.js";
import { field } from "./shared/field.js";
import { lineOf, lineSoon, linesFor } from "./shared/found-line.js";
import { withMarks } from "./shared/found-marks.js";
import { KeepTyping } from "./shared/keep-typing.js";
import { day, thousands } from "./shared/format.js";
import { textPx } from "./shared/lines.js";
import {
  LINE_TALL,
  FLOAT_CLEAR,
  FLOAT_ENDS,
  FLOAT_PAD,
  ICON,
  ROW,
  TEXT,
  dress,
  lookOf,
  raised,
} from "./shared/look.js";
import { panelKeys, Motion, NEXT, afterScroll } from "./shared/motion.js";
import { taskWords } from "./shared/names.js";
import { notice, quoted } from "./shared/notice.js";
import { row } from "./shared/row.js";
import { HEARD_MS, PRESSED_AT } from "./shared/search.js";
import { pretty } from "./shared/pretty.js";
import { told } from "./shared/tell.js";
import { stateMark, stateName } from "./shared/work-states.js";
import { MOST_OF_THEM, isInText, newSpots, spotsIn, Words } from "./shared/words.js";
import { barRoom, scrollBar } from "./shared/scroll-bar.js";
import { Waits, rowBars } from "./shared/waits.js";

// Room for a doc's title, its folder and its date on one line, and still short enough that the eye keeps the row.
const WIDTH = 640;
// How far down the window its top is. Above the middle, so the list has room to grow under it.
const TOP = "14%",
  SIDE = 16; // The least it leaves of the window beside it.
// Opened from Home's box it stands where that is, so what you type is in the box you pressed: { top, left }, or null from a key or an icon.
function overPressed(now = Date.now()) {
  const from = told(PRESSED_AT);
  if (!from?.box || now - from.at > HEARD_MS) return null;
  const zoom = settings()?.zoom ?? 1,
    { x, y, width, height } = from.box,
    room = (globalThis.window?.viewport_size?.().width ?? 0) / zoom - WIDTH - SIDE;
  if (room < SIDE) return null;
  return {
    top: Math.max(0, Math.round((y + height / 2) / zoom - ROW / 2 - FLOAT_PAD - 1)),
    left: Math.round(Math.min(Math.max((x + width / 2) / zoom - WIDTH / 2, SIDE), room)),
  };
}
// The most rows it shows before it scrolls, as our menus do: about half of a 1080px-tall window.
// In a taller one, half of it.
const LIST_MAX = 18 * ROW;
// A heading: near the rows it names, and further from the ones above it. The first has the text box over it.
const HEAD = 38,
  FIRST_HEAD = 30;
const NOTICE_IN = 6; // The room a notice leaves for a list's own padding, which this one hasn't.
const QUOTE = 18; // The line under a doc's title that says where in it the words are.
// The most that a row says at its end, which its words keep clear of.
const ENDS = { agent: 110, request: 130, doc: 70, command: 110 };
const PAGE = 10; // How far Page Up and Page Down go.

// With nothing typed: what you picked here last, then a few of each kind, then every command. An agent or a doc past
// these is a letter or two away, and has its own page.
const LATEST = 5,
  FEW = { Agents: 6, "Your requests": 5, Docs: 5 };
// While typing, how many of each kind, so one with many matches doesn't push the rest out of sight.
const MOST = { Agents: 8, "Your requests": 8, Docs: 8, "Spaces and tabs": 8 };
const KEEP = 20,
  FOCUS_AGAIN = 600; // Picks remembered, and when the text box takes the keyboard once more, as in Herdr's dialogs.
const GROUP_OF = {
  page: "Pages",
  agent: "Agents",
  request: "Your requests",
  doc: "Docs",
  place: "Spaces and tabs",
  command: "Commands",
};
const ORDER = ["Pages", "Agents", "Your requests", "Docs", "Spaces and tabs", "Commands"];
const RECENT = "recent",
  TALL = "tall",
  MORE = "more:";
const CHEVRON = "mods/tc-docs/chevron-down.svg";

// Of a doc found by what it says, a line of that. Its title and its folder are on its row already.
const isQuoted = ({ hit }) => Boolean(hit) && isInText(hit);
const tallOf = (item) => (item.kind === "doc" && isQuoted(item) ? ROW + QUOTE + 6 : ROW); // Nearer its title than the next one's.
const NEW_WORDS = 400;
const names = new Words({ short: true }); // Those of all but the docs and what you asked for, so only a new one is looked at as you type.

const keeps = new KeepTyping("tc-search"); // What's typed stays through a reload.

export default class Search extends View {
  init(_props, cx) {
    this.motion = new Motion();
    this.query = "";
    this.tall = Number(localStorage.getItem(TALL) ?? 0);
    // What's picked, by its id and its place in the list; no id is the first one. No rows are ones to work out again.
    this.on = null;
    this.at = 0;
    this.rows = null;
    this.tops = [];
    this.whole = new Set(); // The groups you asked to see all of.
    this.scroll = ScrollHandle.new();
    this.lookedAt = 0;
    this.handle = cx.focus_handle();
    this.recent = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    // Reading these again on each letter would be most of a draw.
    this.listDocs();
    this.requests = new Requests();
    this.results = new Waits();
    this.said = null; // What the last search found, to mark its words by.
    this.isWhole = true; // Whether something had every word of it.
    // As the last search found them, since any panel of ours can add some and reading them takes a moment.
    this.commands = this.commandItems(globalThis.tcPalettes ?? []);
    this.over = overPressed();
    this.input = InputState.new({ placeholder: "Search requests, docs, agents, spaces and commands" });
    this.input.on("change", (_e, cx) => {
      this.asks(this.input.value(), cx);
    });
    // The docs' words can still be coming in, just after Herdr starts or as one is saved.
    const look = (cx) => {
      if (!this.query.trim() || told(DOC_WORDS)?.version === this.wordsAt) return;
      this.listDocs();
      this.rows = null;
      cx.notify();
    };
    if (!checking()) cx.timer.every(NEW_WORDS, look);
    this.input.on("submit", (_e, cx) => {
      const item = this.picked();
      if (item) pressed(`search-${item.id}`, cx);
      this.go(item, cx);
    });
    this.input.on("focus", () => keeps.on(this.input, () => null));
    this.input.on("blur", () => keeps.off(this.input));
    this.wasTyping = checking() ? null : keeps.back();
    if (this.wasTyping && keeps.mine(this.wasTyping))
      keeps.give(this.wasTyping, this.input, (words) => {
        if (words !== this.query) this.asks(words, cx);
      });
    else {
      this.wasTyping = null;
      this.input.focus();
    }
    cx.spawn(async (cx) => {
      const mods = await modPalettes(appHome());
      if (!mods.length || JSON.stringify(mods) === JSON.stringify(globalThis.tcPalettes)) return;
      globalThis.tcPalettes = mods;
      this.commands = this.commandItems(mods);
      this.rows = null;
      cx.notify();
    });
    cx.spawn((cx) =>
      this.requests.read(cx, () => {
        this.rows = null;
        cx.notify();
      }),
    );
    if (!checking())
      cx.timer.after(FOCUS_AGAIN, () => {
        if (!this.wasTyping) this.input.focus();
      });
    cx.notify();
  }

  // Another search, which starts at its top.
  asks(query, cx) {
    this.query = query;
    this.on = null;
    this.rows = null;
    this.whole.clear();
    this.scroll.scroll_to_item(0);
    this.settle(cx);
  }

  commandItems(mods) {
    const bound = keys(); // Asked once, since each ask copies them all.
    // A group's name finds what's in it, but not by the word "commands", which would find most of them.
    return commandList(mods).map((e) => ({
      id: e.id,
      kind: "command",
      group: e.group,
      title: e.title,
      more: `${e.group.replace(" commands", "")} ${e.name} ${e.words}`,
      icon: e.icon,
      once: ONCE.has(e.name),
      keys: keysOf(e, bound),
      go: () => runCommand(e),
    }));
  }

  // Draws, and again once that's laid out if the list moved, since only then is it known which rows are near enough to draw.
  // Herdr's check of a mod draws it once and reports a timer still waiting.
  settle(cx) {
    const from = this.scroll.offset().y;
    cx.notify();
    if (!checking())
      cx.timer.after(NEXT, (cx) => {
        const at = this.scroll.offset().y;
        if (at !== from) {
          this.lookedAt = at;
          cx.notify();
        }
      });
  }

  close() {
    closeOverlay(props().overlay);
  }
  go(item, cx) {
    if (!item) return;
    if (item.kind === "more") return this.showAll(item, cx);
    if (!item.once)
      localStorage.setItem(
        RECENT,
        JSON.stringify([item.id, ...this.recent.filter((id) => id !== item.id)].slice(0, KEEP)),
      );
    this.close();
    try {
      item.go(isQuoted(item) ? lineOf(item.hit.thing, this.said)?.line : null);
    } catch (e) {
      notify({
        title: `Couldn't ${item.kind === "command" ? "run" : "open"} ${item.title}`,
        body: String(e?.message ?? e),
        level: "error",
      });
    }
  }

  // Its row's place goes to the first of the ones it brings in, so that's what is lit next.
  showAll({ of, id }, cx) {
    this.at = this.rows.findIndex((item) => item.id === id);
    this.on = id;
    this.whole.add(of);
    this.rows = null;
    this.input.focus();
    this.settle(cx);
  }

  // What to show, as { name, items }, a group with more than it shows ending in the row that shows them.
  groups(t) {
    return this.found(t).map(({ name, items, all }) => ({
      name,
      items:
        all > items.length
          ? [
              ...items,
              {
                id: `${MORE}${name}`,
                kind: "more",
                of: name,
                title: `Show ${thousands(all - items.length)} more`,
                icon: CHEVRON,
              },
            ]
          : items,
    }));
  }
  found(t) {
    const most = (sizes) => Object.fromEntries(Object.entries(sizes).filter(([name]) => !this.whole.has(name)));
    const typed = this.query.trim(),
      pages = pageItems(),
      agents = agentItems(t, typed),
      { docs, commands } = this,
      requests = this.requests.items();
    if (typed) {
      const items = [...pages, ...agents, ...placeItems(t), ...commands];
      for (const _step of names.follow(items.map(({ id, title, more }) => ({ key: id, title, text: more }))));
      const { lists, isWhole, said } = find(this.query, {
        items,
        names,
        texts: [
          { words: this.docWords(), items: this.docsBy },
          { words: this.requests.words, items: this.requests.byId },
        ],
        recent: this.recent,
      });
      // Hold the last result through find: the matcher itself keeps only a weak reference to it.
      this.said = said;
      this.isWhole = isWhole;
      return grouped(lists, (item) => GROUP_OF[item.kind], ORDER, most(MOST));
    }
    this.said = null;
    this.isWhole = true;
    const by = new Map(
      [
        ...pages,
        ...agents,
        ...requests,
        ...docs,
        ...(this.recent.some((id) => /^(?:space|tab|pane):/.test(id)) ? placeItems(t) : []),
        ...commands,
      ].map((item) => [item.id, item]),
    );
    const few = most(FEW),
      latest = this.recent
        .map((id) => by.get(id))
        .filter(Boolean)
        .slice(0, LATEST),
      others = (items) => items.filter((item) => !latest.includes(item));
    const part = (name, items) => ({ name, items: others(items).slice(0, few[name]), all: others(items).length });
    return [
      { name: "Recent", items: latest, all: latest.length },
      part("Pages", pages),
      part("Agents", agents),
      part("Your requests", requests),
      part("Docs", docs),
      ...GROUPS.map((name) =>
        part(
          name,
          commands.filter((e) => e.group === name),
        ),
      ),
    ].filter((group) => group.items.length);
  }

  // Every word of the docs, which the panel that reads them has ready. Until it does, as Herdr starts, only what they're called.
  listDocs() {
    this.docs = docItems();
    this.docsBy = new Map(this.docs.map((item) => [item.path, item]));
    // A draw can see newer words before the timer has picked up their docs.
    const words = told(DOC_WORDS);
    this.wordsAt = words?.version;
    this.unread = this.docs.filter(({ path }) => words?.things.get(path)?.item == null).length;
  }
  docWords() {
    const all = told(DOC_WORDS);
    if (all) return all;
    if (!this.titles) {
      this.titles = new Words();
      for (const { path, title, more, at } of this.docs) this.titles.add({ key: path, title, named: more, at });
    }
    return this.titles;
  }

  // What Enter runs: the lit row, or the first of what's typed when Enter comes before that is drawn.
  picked() {
    this.rows ??= this.groups(dress(theme())).flatMap((group) => group.items);
    return this.rows.find((item) => item.id === this.on) ?? this.rows[0];
  }
  // Before each draw, with the rows it has. The same one stays lit when others come and go around it, and when it goes
  // itself, the one that took its place, so Enter never runs a row you hadn't seen lit.
  keep(rows) {
    this.rows = rows;
    if (!rows.length) return;
    const found = rows.findIndex((item) => item.id === this.on),
      at = found >= 0 ? found : this.on === null ? 0 : Math.min(this.at, rows.length - 1);
    if (this.on !== null && at !== this.at) this.scroll.scroll_to_item(at);
    this.on = rows[at].id;
    this.at = at;
  }
  move(by) {
    const now = this.picked(),
      { rows } = this,
      from = rows.indexOf(now);
    if (from < 0) return;
    // Stops at the ends: going around jumps out of sight.
    const at = Math.max(0, Math.min(rows.length - 1, from + by));
    this.on = rows[at].id;
    this.at = at;
    this.scroll.scroll_to_item(at);
  }
  key(e, cx) {
    const by = { down: 1, up: -1, pagedown: PAGE, pageup: -PAGE }[e.key];
    if (e.key === "escape") this.close();
    else if (by) {
      this.move(by);
      this.settle(cx);
    } else return;
    cx.stop_propagation();
  }
  // Pointing at a row picks it. Only a pointer that moves does: a list that opens or scrolls under a still one keeps its pick.
  // One typed away and not redrawn yet isn't in the list.
  point(item, cx) {
    const at = this.rows?.indexOf(item) ?? -1;
    if (at < 0 || item.id === this.on) return;
    this.on = item.id;
    this.at = at;
    cx.notify();
  }
  // The pick stays on screen as the list scrolls under it, so Enter never runs something you can't see.
  scrolled(cx) {
    const top = (this.lookedAt = this.scroll.offset().y),
      bottom = top + this.scroll.viewport_size().height,
      { rows, tops } = this;
    if (!rows) return; // Typed since, and not drawn yet.
    const seen = rows.filter((item, i) => tops[i] >= top && tops[i] + tallOf(item) <= bottom),
      now = this.picked();
    if (seen.length && !seen.includes(now)) {
      const next = rows.indexOf(now) < rows.indexOf(seen[0]) ? seen[0] : seen.at(-1);
      this.on = next.id;
      this.at = rows.indexOf(next);
    }
    cx.notify();
  }
  // A drag of the scroll bar moves the list and tells it nothing, so each move of the pointer looks whether it did, and
  // the end of one looks once more, since the last step lands after it. It asks where the pick was last looked at, not where
  // the list was last drawn, since Herdr can draw it in between.
  dragged(cx) {
    if (this.scroll.offset().y !== this.lookedAt) this.scrolled(cx);
  }

  // What a row says at its end: a command's keys, a doc's date, or how an agent is doing.
  detail(t, item) {
    const { faint } = lookOf(t),
      says = (words) => div().flex_none().text_color(faint).child(words);
    if (item.keys) return [says(item.keys)];
    if (item.kind === "request") return [says(day(item.at, { time: true }))]; // By the hour, as you'd remember it.
    if (item.at) return [says(day(item.at))];
    if (item.kind !== "agent") return [];
    // Its mark before the words, so they end where a doc's date and a command's keys do.
    return [
      h_flex()
        .w(ICON)
        .flex_none()
        .justify_center()
        .children([stateMark(t, item.state)].filter(Boolean)),
      says(stateName(item.state ?? "idle")),
    ];
  }
  // What stands after a name: with something typed, the words around the found ones where those are in what you asked for, or the word it was
  // found by where its row doesn't show it.
  noteOf(item) {
    const { said } = this;
    if (!said || item.spots) return item.note;
    if (item.kind === "request") return isQuoted(item) ? lineSoon(item.hit.thing, said, this.lines)?.says : "";
    if (
      item.kind === "doc" ||
      !item.more ||
      spotsIn(`${item.title} ${item.note ?? ""} ${GROUP_OF[item.kind]}`, said).length
    )
      return item.note;
    const by = item.more.split(/\s+/).filter((word) => spotsIn(word, said).length);
    return by.length ? [...new Set(by)].join(" ") : item.note;
  }
  line(t, item, on) {
    const { faint } = lookOf(t),
      { said } = this,
      more = item.kind === "more",
      note = this.noteOf(item),
      tall = tallOf(item),
      quote = tall > ROW ? lineSoon(item.hit.thing, said, this.lines) : null, // Undefined while it comes with the next draw.
      marks = (text, room, spots = said && !more ? spotsIn(text, said) : []) =>
        withMarks(t, text, spots, { size: TEXT, room });
    const room = WIDTH - 2 * FLOAT_PAD - 16 - ICON - 8, // Of a line, past its icon.
      ends = ENDS[item.kind] ?? 0,
      after = room - ends - Math.min(room - ends, textPx(item.title, TEXT)) - 8;
    return row(t, on, { hovers: false })
      .id(`search-${item.id}`)
      .gap(8)
      .when(tall > ROW, (e) => e.h(tall - lookOf(t).apart).items_start())
      .on_mouse_move((_e, cx) => this.point(item, cx))
      .on_click((_e, cx) => this.go(item, cx))
      .child(
        h_flex()
          .w(ICON)
          .h(tall > ROW ? ROW - 2 : ICON)
          .flex_none()
          .items_center()
          .justify_center()
          .children(
            [item.lead ?? item.mark?.(t) ?? (item.icon && svg(item.icon).size(ICON).text_color(t.muted))].filter(
              Boolean,
            ),
          ),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            h_flex()
              .when(tall > ROW, (e) => e.h(ROW - 2))
              .min_w(0)
              .gap(8)
              .items_center()
              .child(
                h_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(8)
                  .child(
                    marks(item.title, room - ends, item.spots)
                      .when(more, (e) => e.text_color(on ? t.foreground : t.muted))
                      .when(item.kind === "agent", (e) => taskWords(t, e, { alone: true })),
                  )
                  // It gives way before the name is cut.
                  .when(Boolean(note), (e) =>
                    e.child(
                      marks(note, after, item.spots || !said || more ? [] : newSpots(note, item.title, said))
                        .flex_shrink(1000)
                        .text_color(faint),
                    ),
                  ),
              )
              .children(this.detail(t, item)),
          )
          .when(tall > ROW, (e) =>
            e.child(
              h_flex()
                .h(QUOTE - 4)
                .min_w(0)
                .text_color(faint)
                .child(
                  quote
                    ? withMarks(t, quote.says, quote.spots, { size: TEXT, room })
                    : div()
                        .min_w(0)
                        .truncate()
                        .child(quote === undefined ? "" : "In a part of it that doesn't show, like a link's address"),
                ),
            ),
          ),
      );
  }

  render(cx) {
    return this.motion.drawing(cx, () => this.draw(cx));
  }
  draw(cx) {
    const t = dress(this.motion.on(theme(), cx)),
      { box, rim, faint } = lookOf(t),
      groups = this.groups(t),
      typed = this.query.trim();
    this.lines = linesFor(() => !checking() && cx.timer.after(NEXT, (cx) => cx.notify()), this.lines);
    this.keep(groups.flatMap((group) => group.items));
    this.tops = [];
    // Rows far from what shows and from the pick keep their place and aren't drawn, so 200 docs shown at once draw as fast as 20.
    const now = this.picked(),
      drawn = [],
      most = Math.max(LIST_MAX, this.tall / 2),
      from = this.scroll.offset().y;
    const near = (top) =>
      (top > from - most && top < from + 2 * most) || Math.abs(this.tops.length - 1 - this.at) * ROW < most;
    let y = 0;
    for (const { name, items } of groups)
      items.forEach((item, i) => {
        const head = drawn.length ? HEAD : FIRST_HEAD;
        if (i === 0) y += head;
        this.tops.push(y);
        y += tallOf(item);
        // One child a row, its heading included, so the arrow keys scroll to the right one.
        drawn.push(
          v_flex()
            .flex_none()
            .when(i === 0, (e) =>
              e.child(h_flex().h(head).px(8).pb(4).gap(6).items_end().text_color(faint).child(name)),
            )
            .child(near(this.tops.at(-1)) ? this.line(t, item, item === now) : div().h(tallOf(item))),
        );
      });
    const pending = Boolean(typed && !drawn.length && this.requests.reading);
    this.results.look(pending, cx);
    const results = (el) => {
      const { wait } = this.results;
      if (!wait) return el;
      return wait
        .around("search-loading", el, () =>
          v_flex()
            .pt(FIRST_HEAD)
            .child(rowBars(t, { pad: 0, rows: 1, end: ENDS.request })),
        )
        .min_h(0);
    };
    const card = v_flex()
      .id("search")
      .track_focus(this.handle)
      .w_full()
      .max_w(WIDTH)
      .max_h_full()
      .min_h(0)
      .relative()
      .p(FLOAT_PAD)
      .when(drawn.length > 0, (e) => e.pb(FLOAT_CLEAR))
      .rounded(box)
      .border_1()
      .border_color(`${t.popover}00`)
      .bg(t.popover)
      .map(raised.menu)
      .text_size(TEXT)
      .line_height(LINE_TALL)
      .text_color(t.foreground)
      .map(panelKeys(t, (e, cx) => this.key(e, cx)))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_mouse_down("right", (_e, cx) => cx.stop_propagation())
      .children(
        this.wasTyping
          ? [
              keeps.stand(this.wasTyping, cx, () => {
                this.wasTyping = null;
              }),
            ]
          : [],
      )
      .child(
        field(t, "search-field", this.input, true, {
          note: this.query ? "" : "Esc",
          clear: this.query ? (cx) => this.clear(cx) : null,
        }),
      )
      .children(
        !typed
          ? []
          : [
              this.unread &&
                (this.unread === this.docs.length
                  ? "Searching doc titles only. Full text appears when Docs has read it."
                  : `Searching titles only for ${this.unread} of ${this.docs.length} docs.`),
              this.requests.reading
                ? "Checking request history."
                : this.requests.short && "Some request history couldn't be read. Reopen Search to try again.",
            ]
              .filter(Boolean)
              .map((note) => div().px(8).pt(10).text_color(t.muted).child(note)),
      )
      .children(
        this.isWhole || !drawn.length ? [] : [div().px(8).pt(10).pb(4).text_color(t.muted).child(pretty(MOST_OF_THEM))],
      )
      .child(
        results(
          drawn.length
            ? v_flex()
                .relative()
                .min_h(0)
                .mt(4)
                .child(
                  v_flex()
                    .id("search-rows")
                    .min_h(0)
                    .max_h(most)
                    .pr(barRoom(t, this.scroll))
                    .overflow_y_scroll()
                    .track_scroll(this.scroll)
                    .on_scroll_wheel((_e, cx) => afterScroll(cx, (cx) => this.scrolled(cx)))
                    .children(drawn)
                    // The list is cut at the box's edge. Its own end keeps the room the box has at its sides.
                    .child(div().h(FLOAT_ENDS).flex_none()),
                )
                // In the box's own padding, clear of what a row says at its end.
                .children(scrollBar(t, "search-rows", this.scroll, { right: -FLOAT_PAD, fades: t.popover }))
            : pending
              ? div()
                  .h(FIRST_HEAD + ROW)
                  .flex_none()
              : div()
                  .mx(-NOTICE_IN)
                  .child(
                    notice(
                      `Nothing matches ${quoted(typed)}`,
                      t.muted,
                      textButton("search-clear", "Clear", t, (cx) => this.clear(cx)),
                    ),
                  ),
        ),
      )
      // The box's line, over the list, whose bottom corners meet it.
      .child(div().absolute().top(-1).left(-1).right(-1).bottom(-1).rounded(box).border_1().border_color(rim));
    return div()
      .id("search-window")
      .relative()
      .size_full()
      .on_mouse_down("left", () => this.close())
      .on_mouse_down("right", () => this.close())
      .on_size_change((size, cx) => this.sized(size.height, cx))
      .on_window_mouse_move((_e, cx) => this.dragged(cx))
      .on_window_mouse_up("left", (_e, cx) => afterScroll(cx, (cx) => this.dragged(cx)))
      .child(
        this.over
          ? h_flex().absolute().top(this.over.top).bottom(SIDE).left(this.over.left).w(WIDTH).items_start().child(card)
          : h_flex()
              .absolute()
              .top(TOP)
              .bottom(SIDE)
              .left(0)
              .right(0)
              .px(SIDE)
              .items_start()
              .justify_center()
              .child(card),
      );
  }
  clear(cx) {
    this.input.set_value("");
    this.input.focus();
    this.asks("", cx);
  }
  // Herdr says a size only once it's drawn, so the last one is kept for the first draw of the next time.
  sized(height, cx) {
    const tall = Math.round(height / (settings()?.zoom ?? 1));
    if (tall === this.tall) return;
    this.tall = tall;
    localStorage.setItem(TALL, String(tall));
    this.settle(cx);
  }
}
