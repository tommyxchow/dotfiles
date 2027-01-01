// Ctrl held over a name in the code you're reading, Cmd on a Mac: its definition's first lines come up in a card (code-card.js), a click goes
// there, and Back returns. Where it's used is a press away in the card, and beside the file once you're there (side-list.js).
//
// What a name means is worked out from the words (names.js), and Git's search finds the other files, so nothing has to run for it and it works on
// any computer a folder is on. Where that can't tell, no line comes under the name.

import { h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { checking, readTextFile, settings } from "herdr";
import { hung, textButton } from "./shared/buttons.js";
import { codeFont } from "./shared/code-font.js";
import { count, thousands } from "./shared/format.js";
import { ROW, TEXT, WORDS_TALL, codeColors, inkOn, distance } from "./shared/look.js";
import { basename } from "./shared/sessions.js";
import { CodeCard, EDGES, wordsIn } from "./code-card.js";
import { CodeLines } from "./code-lines.js";
import { indentOf } from "./edit.js";
import { LIMITS, grepPlan, parseGrep } from "./files.js";
import * as names from "./names.js";
import { pretty } from "./shared/pretty.js";

const WIDTH = 500, // Or as far as its code goes, up to WIDEST.
  WIDEST = 760,
  LINES = 8, // Of the definition.
  SAID = 3, // Rows of what's written over it.
  SETTLE_MS = 40, // The pointer has to rest on a name this long, so one it only crosses isn't looked for.
  LINGER_MS = 250, // The card stays this long as the pointer goes over to it.
  HOPS = 5, // Through files that only pass a name on.
  SLICE = 8,
  LIST_MS = 3000,
  READ_MOST = 150; // Files, to see which of them mean this one.

export class NamePeek {
  constructor(panel) {
    this.panel = panel;
    this.card = new CodeCard();
    this.turn = 0;
    this.name = null; // Under the pointer, or whose card is up.
    this.found = null;
    this.held = false;
  }

  // The panel's `code` is one you read.
  get view() {
    return this.panel.place ? null : this.panel.code;
  }
  isHeld({ modifiers }) {
    return Boolean(this.panel.isMac() ? modifiers?.platform : modifiers?.control);
  }

  // ---- the pointer

  moved(e, cx) {
    this.last = e;
    const { view } = this;
    if (!view?.layout || checking() || e.pressed_button) return;
    const at = this.inside(e, view),
      held = at && this.isHeld(e);
    if (held !== this.held) {
      this.held = held;
      if (this.link(view)) cx.notify();
    }
    if (this.card.isUp || this.name) {
      const near = at && (this.card.holds(at) || (this.name && this.isOver(view, this.name, at)));
      if (near) this.leaves = null;
      else if (!this.leaves) this.leave(cx);
      if (near) return;
    }
    if (!held) return;
    const name = this.nameUnder(e, view);
    if (name) this.look(name, view, cx);
  }
  // Ctrl pressed or let go while the pointer holds still.
  modifiers(e, cx) {
    if (this.last) this.moved({ ...this.last, modifiers: e.modifiers }, cx);
  }
  inside({ local_position: at }, view) {
    const zoom = settings().zoom ?? 1,
      x = at?.x / zoom,
      y = at?.y / zoom;
    return x >= 0 && y >= 0 && x < view.width && y < view.height ? { x, y } : null;
  }
  nameUnder(e, view) {
    const spot = view.spot(e);
    return spot?.over && !spot.under ? names.nameAt(view.code, spot) : null;
  }
  // Whether the pointer is still on the name, or between it and its card.
  isOver(view, { line, from, to }, { x, y }) {
    const { top, foot } = view.boxOf(line, from),
      { left, right } = view.wordBox(line, from, to),
      gap = this.card.isUp ? 8 : 0;
    return y >= top - gap && y < foot + gap && x >= left - gap && x < right + gap;
  }
  leave(cx) {
    const leaves = (this.leaves = {});
    if (!this.card.isUp) this.close(cx);
    else
      cx.timer.after(LINGER_MS, (cx) => {
        if (this.leaves === leaves) this.close(cx);
      });
  }

  // The line under the name while a click would go there. Says whether that changed.
  link(view = this.view) {
    const next = this.held && this.found && view ? this.name : null,
      was = view?.link;
    if (view) view.link = next;
    return was !== next;
  }

  // ---- looking

  look(name, view, cx) {
    const { file } = this.panel,
      turn = ++this.turn;
    this.leaves = null;
    this.name = name;
    this.found = null;
    this.goes = this.isLost = false;
    const still = () => this.turn === turn && this.panel.file === file && this.view === view;
    cx.spawn(async (cx) => {
      await cx.sleep(SETTLE_MS);
      if (!still()) return;
      let found = null;
      try {
        found = await this.find(name, file, view.code, cx, still);
      } catch {
        // A file that went away, or a Git that doesn't answer, is a name nobody can place.
      }
      if (!still()) return;
      if (!found) {
        this.isLost = true;
        if (this.goes) this.say(name, view, cx);
        return;
      }
      this.found = found;
      this.link(view);
      if (this.goes) return this.go(found, cx);
      this.panel.who.close(cx);
      this.open(name, view, (t) => this.draw(t, found), cx, this.widthOf(found, view));
      cx.notify();
      if (!found.isFile) this.countUses(found, cx, () => this.found === found);
    });
  }
  open({ line, from }, view, draw, cx, width = WIDTH) {
    // Where the code starts, unless the name is past the card's end there.
    const { left, right } = view.wordBox(line, from, from + 1),
      past = Math.max(0, right - view.codeLeft - width + 24);
    this.card.open({ line, at: from, across: Math.min(past, left - view.codeLeft) / view.letter, width, draw }, cx);
  }
  // Only for a click, since a card for each name without one would be in the way.
  say(name, view, cx) {
    const where = this.panel.isRepo ? "this project" : "this file";
    this.open(
      name,
      view,
      (t) =>
        div()
          .text_color(t.muted)
          .child(pretty(`Nothing in ${where} defines it`)),
      cx,
    );
  }

  // What the click with it held does. Says whether it was one.
  press(e, cx) {
    const { view } = this;
    if (!view?.layout || !this.isHeld(e) || e.click_count > 1) return false;
    const name = this.nameUnder(e, view),
      was = this.name;
    if (!name) return true; // One that missed its name isn't about the line.
    if (was?.line !== name.line || was.from !== name.from) this.look(name, view, cx);
    if (this.found) this.go(this.found, cx);
    else if (this.isLost) this.say(name, view, cx);
    else this.goes = true;
    return true;
  }
  close(cx) {
    const had = this.name;
    this.forget();
    this.card.close(cx);
    if (had) cx.notify(); // Each turn of the wheel comes by here.
  }
  // With the file, at once.
  gone() {
    this.forget();
    this.card.now = null;
  }
  forget() {
    this.turn++;
    this.name = this.found = this.leaves = null;
    this.goes = false;
    if (this.view) this.view.link = null;
  }

  // ---- finding

  // Where it's defined: { name, path, abs, code, line, at, ... } with `code` as that file's lines, or { path, abs, isFile } for the file an import
  // names. Null where the words don't say.
  async find(name, file, code, cx, still) {
    const lang = names.langOf(code.path),
      { context } = this.panel,
      inFolder = this.panel.isRepo && file.abs === this.panel.absOf(file.path),
      here = { path: file.path, abs: file.abs, code },
      load = async (path) => {
        const abs = this.panel.absOf(path);
        if (abs === file.abs) return here;
        const text = await readTextFile(abs, { on: context.on });
        if (!text) return null;
        const lines = new CodeLines(text, path, indentOf(text).size);
        return (await lines.ready(cx, still)) ? { path, abs, code: lines } : null;
      };
    const paths = lang.js && inFolder ? new Set(await this.paths(cx, still)) : new Set();
    const ask = { lang, file, inFolder, context, here, load, paths, cx, still };
    if (name.spec) {
      const path = names.fileOf(name.spec, file.path, paths);
      return path ? { name, path, abs: this.panel.absOf(path), isFile: true } : null;
    }
    const made = (where, one) => ({
      ...{ name, ...where, ...one, lang, context, inFolder, paths, from: file },
      isHere: where.abs === file.abs && one.line === name.line && one.at === name.from,
    });
    // The name of a method, right where that's written.
    const part = names.partIn(code.raw(name.line), name.word, lang);
    if (part?.at === name.from && part.sure === 3 && (!part.goesOn || names.endsAsHead(code, name.line, lang)))
      return made(here, { line: name.line, at: part.at, isPart: true });
    if (!name.isMember) {
      const own = names.bindingOf(code, name, lang);
      if (own && own.how !== "import") return made(here, own);
      if (own) return this.follow(own, here, ask, made);
      if (part?.at === name.from) return made(here, { line: name.line, at: part.at, isPart: true });
      if (lang.js) return null;
    }
    return this.findPart(name, ask, made);
  }
  // Through the files that pass it on, to the one that has it.
  async follow(own, where, ask, made) {
    for (let i = 0; i < HOPS && own; i++) {
      if (own.how !== "import") return made(where, own);
      const { spec, name } = own.from,
        path = names.fileOf(spec, where.path, ask.paths);
      where = path && (await ask.load(path));
      if (!where) return null;
      own = name ? names.exportOf(where.code, name, ask.lang) : { line: 0, at: 0, how: "own", out: 0 };
    }
    return null;
  }
  // A part of something: of the class around it, of a file that's imported whole, or the best match in the folder.
  async findPart(name, ask, made) {
    const { lang, here, file, inFolder, load } = ask,
      own = /^(?:this|super|self|Self)$/.test(name.of ?? "") ? names.partOf(here.code, name, lang) : null;
    if (own) return made(here, { ...own, isPart: true });
    if (name.of && lang.js) {
      const whole = names.bindingOf(here.code, { word: name.of, line: name.line, from: name.from }, lang);
      if (whole && "from" in whole && !whole.from.name)
        return this.follow({ how: "import", from: { ...whole.from, name: name.word } }, here, ask, made);
    }
    if (!inFolder) return null;
    const word = name.word.replaceAll("$", "\\$"),
      // Lines with only words before it. All of a language's own shapes are more than Git's patterns can say on every computer.
      args = lang.js
        ? ["-E", "-e", `^[[:space:]]*([[:alpha:]]+[[:space:]]+)*[*#]?${word}`, "-e", `this[.]#?${word}[[:space:]]*=`]
        : ["-F", "-e", name.word],
      { groups } = parseGrep(
        await this.panel.grep(ask.context, ["-n", "-w", "-m", "60", ...args, "--", ...names.globsOf(lang)]),
        LIMITS.searchHits,
        name.word,
      ),
      hits = groups.flatMap(({ path, hits }) => hits.map((hit) => ({ path, line: hit.line - 1, text: hit.text }))),
      ranked = names.rankParts(hits, { ...name, path: file.path }, lang).slice(0, 12);
    let tried = 0;
    for (const hit of ranked) {
      if (!ask.still() || tried++ > 4) break;
      const where = await load(hit.path);
      if (!where || (hit.goesOn && !names.endsAsHead(where.code, hit.line, lang))) continue;
      const others = ranked.filter((one) => one.sure === hit.sure && one.isNamed === hit.isNamed && !one.goesOn).length;
      return made(where, { line: hit.line, at: hit.at, isPart: true, others });
    }
    return null;
  }
  async paths(cx, still) {
    const { panel } = this,
      until = Date.now() + LIST_MS;
    panel.loadList(cx);
    while ((panel.list?.context !== panel.context || !panel.list) && Date.now() < until && still()) await cx.sleep(10);
    return panel.list?.paths ?? [];
  }

  // ---- its uses

  // `found.uses` becomes { rows, count, files, more } as the search has its rows, the definition's own first.
  async usesOf(found, cx, still) {
    const { name, code, path, lang, context, inFolder } = found,
      { word } = name,
      groups = [],
      def = { line: found.line + 1, text: code.raw(found.line), isMade: true };
    let hits = [],
      until = Date.now() + SLICE,
      more = false;
    const pause = async () => {
      if (Date.now() < until) return;
      await cx.sleep(1);
      until = Date.now() + SLICE;
    };
    const addLine = (line) => {
      if (hits.at(-1)?.line !== line + 1 && line !== found.line) hits.push({ line: line + 1, text: code.raw(line) });
    };
    if (!found.isPart)
      for (const use of names.usesHere(code, word, found, lang)) {
        if (use) addLine(use.line);
        if (!still()) return null;
        await pause();
      }
    const isLocal = !found.isPart && !names.isShared(code, found, word, lang);
    if (!isLocal && inFolder) {
      const globs = names.globsOf(lang),
        how = ["-w", "-F", "-e", word, "--"],
        plan = grepPlan(await this.panel.grep(context, ["--count", ...how, ...globs]));
      let lines = "";
      for (const batch of plan.batches) {
        if (!still()) return null;
        lines += await this.panel.grep(context, ["-n", "-m", String(LIMITS.searchPerFile), ...how, ...batch]);
      }
      const all = parseGrep(lines, undefined, word);
      more = Boolean(plan.limited || all.limited || plan.capped.length);
      const passed = lang.js && !found.isPart ? await this.whoImport(found, all.groups, still) : null;
      for (const group of all.groups) {
        const isOwn = group.path === path;
        if (passed && !isOwn && !passed.has(group.path)) continue;
        if (isOwn && !found.isPart) continue;
        // One that makes its own by that name means that.
        const means = { member: Boolean(found.isPart), js: Boolean(lang.js) },
          used = group.hits.filter(
            ({ line, text }) => !(isOwn && line === def.line) && names.usesIn(text, word, means).length,
          );
        if (!found.isPart && names.makesOwn(group.hits, word, lang)) continue;
        if (isOwn) hits = used;
        else if (used.length) groups.push({ path: group.path, hits: used });
        await pause();
        if (!still()) return null;
      }
    } else if (found.isPart)
      for (let i = 0; i < code.count; i++) {
        if (
          code.raw(i).includes(word) &&
          names.usesIn(code.raw(i), word, { member: true, js: Boolean(lang.js) }).length
        )
          addLine(i);
        await pause();
      }
    // A part's name can be many things' name. Where what's before the dot says enough, only those count.
    let isByName = Boolean(found.isPart);
    if (isByName) {
      const own = groups
        .map((group) => ({ ...group, hits: group.hits.filter(({ text }) => names.isPartOf(text, word, path)) }))
        .filter((group) => group.hits.length);
      if (own.length || !groups.length) {
        isByName = more = false;
        groups.splice(0, groups.length, ...own);
      }
    }
    const total = groups.reduce((sum, group) => sum + group.hits.length, hits.length),
      all = [{ path, hits: [def, ...hits], uses: hits.length }, ...groups];
    return {
      rows: all.flatMap((group) => [{ group }, ...group.hits.map((hit) => ({ path: group.path, hit }))]),
      ...{ count: total, more, isByName, query: word, whole: true },
      numberChars: String(Math.max(...all.flatMap((group) => group.hits.map((hit) => hit.line)))).length,
    };
  }
  // Which files have the name from where it's defined, straight or through another that passes it on. Null where there are too many to read.
  async whoImport({ name, path, paths }, groups, still) {
    if (groups.length > READ_MOST || !paths.size) return null;
    const from = new Map();
    await Promise.all(
      groups.map(async (group) => {
        const text = await readTextFile(this.panel.absOf(group.path), { on: this.panel.context?.on }).catch(() => null);
        if (text && still())
          from.set(
            group.path,
            names.specsOf(text, name.word).map((spec) => names.fileOf(spec, group.path, paths)),
          );
      }),
    );
    const has = new Set([path]);
    for (let more = true; more;) {
      more = false;
      for (const [one, files] of from)
        if (!has.has(one) && files.some((file) => has.has(file))) {
          has.add(one);
          more = true;
        }
    }
    return has;
  }
  countUses(found, cx, still) {
    found.asked ??= this.usesOf(found, cx, () => still() || found.wanted);
    cx.spawn(async (cx) => {
      try {
        found.uses = await found.asked;
      } catch {
        found.uses = null; // The list says it when it's opened.
      }
      if (still()) cx.notify();
    });
  }
  // In the tree's place. `front` puts it before the file in a narrow panel.
  listUses(found, cx, front) {
    const { panel } = this,
      { name } = found;
    found.wanted = true;
    const list = {
      kind: "uses",
      title: name.word,
      isCode: true,
      front,
      load: async (cx) => {
        const { asked } = found;
        found.asked = null; // Asked again, it's read again, also where this one fails.
        const uses = (await asked) ?? (await this.usesOf(found, cx, () => true));
        return {
          uses,
          rows: uses.rows.map((row) => ({ ...row, key: row.group ? row.group.path : `${row.path}:${row.hit.line}` })),
          note: usesSaid(uses),
        };
      },
      isOn: () => false,
      row: (t, row) => panel.searchRow(row, t, settings().font_size, panel.side.now.uses),
      go: (row, cx) => {
        const { file } = panel;
        if (!row.hit) return;
        panel.show(
          {
            ...{ path: row.path, line: row.hit.line, listed: list },
            prev: file?.listed === list ? file.prev : file, // One Back leaves the list's places, however many you went through.
          },
          cx,
        );
      },
    };
    panel.side.open(list, cx);
    return list;
  }

  // ---- going

  go(found, cx) {
    const { panel } = this,
      { file } = panel,
      isWide = panel.columned();
    this.held = false;
    if (found.isHere) {
      this.listUses(found, cx, true);
      this.close(cx);
      return;
    }
    const listed = found.isFile || !isWide ? null : this.listUses(found, cx, false);
    panel.show(
      {
        ...{ abs: found.abs, path: found.path, prev: file, listed },
        ...(found.isFile ? {} : { line: found.line + 1, word: { at: found.at, long: found.name.word.length } }),
      },
      cx,
    );
    cx.notify();
  }

  // ---- the card

  draw(t, found) {
    const where = found.isFile
      ? found.path
      : found.isHere
        ? "Defined here"
        : `${basename(found.path)}, line ${found.line + 1}${found.others > 1 ? `, or ${count(found.others - 1, "other")}` : ""}`;
    const { uses } = found,
      foot = h_flex()
        .min_h(ROW) // As with the button that comes once they're counted, so the card stays as tall.
        .my(-distance.near)
        .gap(distance.next)
        .items_center()
        .line_height(WORDS_TALL)
        .child(div().min_w(0).truncate().text_color(t.muted).child(where))
        .children(
          uses?.count
            ? [
                hung(
                  textButton(
                    "name-uses",
                    usesSaid(uses),
                    t,
                    (cx) => {
                      this.listUses(found, cx, true);
                      this.close(cx);
                    },
                    null,
                    true,
                  ),
                ).ml(0),
              ]
            : uses
              ? [div().ml(distance.next).text_color(t.dim).child("No uses")]
              : [],
        );
    return found.isFile || found.isHere ? foot : v_flex().gap(distance.icon).child(this.lines(t, found)).child(foot);
  }
  // Its code decides, not the comment over it.
  widthOf(found, view) {
    if (found.isFile || found.isHere) return WIDTH;
    const { said, lines } = names.linesOf(found.code, found, LINES),
      code = new CodeLines(lines.slice(said).join("\n"), found.path, found.code.tab);
    while (!code.reads());
    const px = ((code.most + 1) * view.letter * TEXT) / settings().font_size;
    return (found.width = Math.max(WIDTH, Math.min(WIDEST, Math.ceil(px) + EDGES)));
  }
  // The definition's first lines, as the code has them.
  lines(t, found) {
    const { view } = this,
      size = TEXT,
      letter = (view.letter * size) / settings().font_size,
      columns = Math.max(20, Math.floor(wordsIn(view, found.width ?? WIDTH) / letter)),
      pitch = Math.round(size * 1.45),
      // The card is lighter than the page, so a color of code that's only just clear there is a little brighter here.
      colors = Object.fromEntries(
        Object.entries(codeColors(t)).map(([kind, color]) => [kind, inkOn(t, color, t.popover)]),
      );
    if (found.shown?.columns !== columns) {
      const { said, lines } = names.linesOf(found.code, found, LINES),
        laid = (lines) => {
          const code = new CodeLines(lines.join("\n"), found.path, found.code.tab);
          while (!code.reads());
          code.wrap(columns);
          return code;
        };
      let code = laid(lines);
      if (said && code.rowOf(said) > SAID) code = laid(lines.slice(said)); // It would push the definition out.
      found.shown = { columns, code, rows: Math.min(code.rows, LINES + SAID) };
    }
    const { code, rows } = found.shown,
      { texts, odd } = code.texts(0, rows);
    return div()
      .relative()
      .w_full()
      .h(rows * pitch)
      .overflow_hidden()
      .map(codeFont())
      .text_size(size)
      .line_height(`${pitch}px`)
      .children(
        texts.map(([kind, text]) =>
          div().absolute().top(0).left(0).whitespace_nowrap().text_color(colors[kind]).child(text),
        ),
      )
      .children(
        odd.map((one) =>
          h_flex()
            .absolute()
            .top(one.row * pitch)
            .left(one.indent * letter)
            .whitespace_nowrap()
            .children(one.pieces.map(({ text, kind }) => div().flex_none().text_color(colors[kind]).child(text))),
        ),
      );
  }
}
const usesSaid = ({ count: n, more, isByName }) =>
  !n
    ? "No uses"
    : isByName
      ? `${thousands(n)}${more ? "+" : ""} by this name`
      : more
        ? `${thousands(n)}+ uses`
        : count(n, "use");
