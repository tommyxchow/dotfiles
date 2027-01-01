// A press on a line of code in Reader opens what's behind it right under it: who wrote it and why, where the names on it are used, a look at
// each of those places, and the whole file. The page stays where it is, so nothing is lost by looking.
//
// Git answers all of it, as the code is in the commit that's shown, so it works for a pull request that isn't checked out too. A pull request
// is written by strangers: a name off a line is looked for as plain words, and a path is only ever one git gave.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec } from "herdr";
import { READ, blameArgs, byLine, parseBlame, titleOf, whyOf } from "./shared/blame.js";
import { hung, switcher, switchPx, textButton } from "./shared/buttons.js";
import { codeWords } from "./shared/code-font.js";
import { count, thousands } from "./shared/format.js";
import { TEXT, WORDS_TALL, distance, lookOf, textStyle, LINE_TALL } from "./shared/look.js";
import { uiFont } from "./shared/interface-font.js";
import { gapArrow, lights } from "./shared/motion.js";
import { textPx } from "./shared/lines.js";
import { bar } from "./shared/skeleton.js";
import { pathTip } from "./shared/tip-face.js";
import { tipOn } from "./shared/tip.js";

const NAMES_MOST = 3,
  USES_MOST = 200, // Read of one name's.
  ROWS = 6, // Shown before the rest fold.
  AROUND = 5; // Lines each side of a place that's looked at.
const NAME = "deeper"; // Of its motion.

const KEYWORDS = new Set(
  `abstract and any as assert async await bool boolean break case catch char class const continue def default defer delete do double dyn elif else
  end enum except export extends false final finally float fn for foreach from func function get global go goto if impl implements import in
  include instanceof int interface is lambda let long match mod module mut namespace new nil none not null number object of or override package
  pass private protected public pub raise readonly ref return require select self set short static str string struct super switch template then
  this throw throws trait true try type typeof undefined union unless until use using val var virtual void when where while with yield echo
  div span map filter reduce forEach push then console log error length value name data item key id index props state test expect describe`
    .split(/\s+/)
    .map((word) => word.toLowerCase()),
);
const CODE_WORD = /[\p{L}_$][\p{L}\p{N}_$]{2,60}/gu;
const LINE_MOST = 1000;
// The names on a line worth looking up, what's called or built first, and then the longest.
export function namesOn(whole) {
  // A stranger wrote the line, so it's read up to a length, and no two parts of the pattern fit the same character.
  const text = whole.slice(0, LINE_MOST),
    bare = text.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, " ").replace(/(?:\/\/|#\s).*$/, " "),
    found = new Map();
  for (const { 0: name, index } of bare.matchAll(CODE_WORD))
    if (!KEYWORDS.has(name.toLowerCase())) {
      const weight = (bare[index + name.length] === "(" ? 40 : 0) + (/[a-z][A-Z]|_/.test(name) ? 20 : 0) + name.length;
      found.set(name, Math.max(weight, found.get(name) ?? 0));
    }
  return [...found]
    .sort((a, b) => b[1] - a[1])
    .slice(0, NAMES_MOST)
    .map(([name]) => name);
}

// Each place a name is, as { path, line, text }, out of `git grep -z -n`.
export function placesIn(said, at) {
  const lead = at ? at.length + 1 : 0;
  return said
    .split("\n", USES_MOST)
    .map((line) => /^([^\0]+)\0(\d+)[\0:](.*)$/s.exec(line))
    .filter(Boolean)
    .map(([, name, line, text]) => ({ path: name.slice(lead), line: Number(line), text: text.trim().slice(0, 300) }));
}

// Where it's used says more than where it's brought in.
const isImport = ({ text }) => /^(?:import|from|use|using|#include|@import)\b|\brequire\(/.test(text);
export const importsLast = (places) => [...places.filter((place) => !isImport(place)), ...places.filter(isImport)];

export class Deeper {
  constructor(reader) {
    this.reader = reader;
    this.turn = 0;
    /** @type {any} */
    this.now = null; // { key, at, path, line, old, who, names, picked, uses, open, isAll, goes }
  }
  isAt(key, at) {
    return this.now?.key === key && this.now.at === at;
  }
  get isUp() {
    return Boolean(this.now && !this.now.goes);
  }
  // Another page.
  clear() {
    this.turn++;
    this.now = null;
  }
  close(cx) {
    if (!this.isUp) return;
    this.turn++;
    this.now.goes = true;
    this.reader.panel.motion.fold(NAME, false, cx);
    cx.notify();
  }

  // `row` is the line at `at` of the piece `item`. A line that was taken out is told from the commit it was still in.
  press(item, row, at, cx) {
    if (this.isUp && this.isAt(item.key, at)) return this.close(cx);
    const { panel } = this.reader,
      { base, root, on } = panel,
      turn = ++this.turn,
      old = row.kind === "-",
      rev = old ? base?.sha : (base?.to ?? null);
    const git = (args) =>
      exec("git", [...READ, ...args], { cwd: root, on, timeout: 30000 }).catch(() => ({ code: 1, stdout: "" }));
    const names = namesOn(row.raw ?? row.text);
    const now = (this.now = {
      ...{ key: item.key, at, path: item.path, line: row.number, old, rev, git, names },
      ...{ who: undefined, picked: names[0] ?? null, uses: new Map(), looks: new Map(), open: new Set(), isAll: false },
    });
    this.still = () => this.turn === turn && this.now === now;
    panel.motion.fold(NAME, true, cx);
    cx.notify();
    const from = old && item.file?.oldPath ? item.file.oldPath : item.path;
    cx.spawn(async (cx) => {
      now.who = await this.whoWrote(git, from, row.number, rev);
      if (this.still()) cx.notify();
    });
    cx.spawn(async (cx) => {
      await Promise.all(names.map((name) => this.look(now, name)));
      // One that's only here says nothing, so the first with somewhere else to go is up.
      now.picked = names.find((name) => this.othersOf(now, name).length) ?? now.picked;
      if (this.still()) cx.notify();
    });
  }
  async whoWrote(git, path, line, rev) {
    const said = await git(blameArgs(path, line, rev).slice(READ.length)),
      commit = said.code === 0 ? parseBlame(said.stdout) : null;
    if (!commit || commit.loose) return commit;
    const message = await git(["log", "-1", "--format=%B", commit.sha]);
    return { ...commit, why: message.code === 0 ? whyOf(message.stdout) : null };
  }
  async look(now, name) {
    const said = await now.git([
      "grep",
      "-n",
      "-I",
      "-w",
      "-F",
      "-z",
      "-e",
      name,
      ...(now.rev ? [now.rev] : ["--untracked"]),
    ]);
    const places = said.code <= 1 ? placesIn(said.stdout ?? "", now.rev) : [];
    now.uses.set(name, importsLast(places));
  }
  othersOf(now, name) {
    return (now.uses.get(name) ?? []).filter(({ path, line }) => path !== now.path || line !== now.line);
  }
  // The lines around one of them, read once.
  around(place, cx) {
    const { now } = this,
      key = `${place.path}:${place.line}`;
    if (now.open.has(key)) now.open.delete(key);
    else {
      now.open.add(key);
      if (!now.looks.has(key))
        cx.spawn(async (cx) => {
          const text = now.rev
            ? await now.git(["show", `${now.rev}:${place.path}`]).then((said) => (said.code === 0 ? said.stdout : null))
            : await this.reader.panel.textOf(place.path);
          const from = Math.max(1, place.line - AROUND);
          now.looks.set(
            key,
            (text ?? "")
              .split(/\r?\n/)
              .slice(from - 1, place.line + AROUND)
              .map((line, i) => ({ kind: " ", text: line.replaceAll("\t", "  ").slice(0, 400), number: from + i })),
          );
          if (this.still()) cx.notify();
        });
    }
    cx.notify();
  }

  // Under its line.
  draw(t, column) {
    const { now } = this,
      { panel } = this.reader;
    return panel.motion.folded(NAME, !now.goes, () => [
      v_flex()
        .id("deeper")
        .mx(distance.near)
        .my(distance.near)
        .px(distance.box)
        .py(distance.blocks)
        .gap(distance.blocks)
        .rounded(lookOf(t).corner)
        .bg(lookOf(t).card)
        .font_family(uiFont())
        .text_size(TEXT)
        .line_height(LINE_TALL)
        .child(this.who(t, column - 60))
        .children(now.names.length ? [this.uses(t, column - 60)] : [])
        .child(
          h_flex()
            .gap(distance.next)
            .mb(-distance.near)
            .child(
              hung(
                textButton(
                  "deeper-file",
                  "Whole file",
                  t,
                  (cx) => panel.wholeFile(now.path, now.old ? null : now.line, cx),
                  null,
                  true,
                ),
              ),
            )
            .child(textButton("deeper-close", "Close", t, (cx) => this.close(cx), null, true)),
        ),
    ]);
  }
  who(t, room) {
    const { who } = this.now;
    const said = (title, under, why) =>
      v_flex()
        .child(div().map(textStyle.title).child(title))
        .children(under ? [div().text_color(t.muted).child(under)] : [])
        .children(why ? [div().pt(distance.near).text_color(t.muted).child(why)] : []);
    if (who === undefined)
      return v_flex()
        .child(bar(t, Math.min(room, 220), TEXT, 18))
        .child(bar(t, Math.min(room, 150), TEXT, 18));
    if (!who) return said("Git can't say who wrote this line");
    if (who.loose) return said("Not in a commit yet");
    return said(titleOf(who.subject), byLine(who), who.why);
  }
  uses(t, room) {
    const { now } = this,
      asked = now.uses.has(now.picked),
      all = this.othersOf(now, now.picked),
      listed = now.isAll ? all : all.slice(0, all.length > ROWS + 1 ? ROWS : ROWS + 1);
    const label = (name) => (now.uses.has(name) ? `${name} ${thousands(this.othersOf(now, name).length)}` : name),
      lead = asked && !all.length ? "Only here:" : "Also used:";
    // As many of the names as fit, taken with a count's room, so none goes as the counts come in.
    const names = [...now.names],
      fits = () => textPx("Also used:", TEXT) + distance.next + switchPx(names.map((name) => `${name} 200`)) <= room;
    while (names.length > 1 && !fits())
      names.splice(
        names.findLastIndex((name) => name !== now.picked),
        1,
      );
    return v_flex()
      .gap(distance.set)
      .child(
        h_flex()
          .gap(distance.next)
          .pb(distance.near)
          .items_center()
          .child(div().flex_none().text_color(t.muted).child(lead))
          .child(
            names.length > 1
              ? switcher(
                  "deeper-name",
                  names.map((name) => ({ id: name, label: label(name) })),
                  now.picked,
                  t,
                  (name, cx) => {
                    Object.assign(now, { picked: name, isAll: false });
                    cx.notify();
                  },
                )
              : div().min_w(0).truncate().map(codeWords()).child(label(now.picked)),
          ),
      )
      .children(asked ? listed.map((place) => this.place(t, place, room)) : [bar(t, Math.min(room, 260), TEXT, 26)])
      .children(
        all.length > listed.length
          ? [
              h_flex().child(
                hung(
                  textButton(
                    "deeper-more",
                    `Show ${count(all.length - listed.length, "more place", "more places")}`,
                    t,
                    (cx) => {
                      now.isAll = true;
                      cx.notify();
                    },
                    null,
                    true,
                  ),
                ),
              ),
            ]
          : [],
      );
  }
  place(t, place, room) {
    const { now, reader } = this,
      key = `${place.path}:${place.line}`,
      isOpen = now.open.has(key),
      rows = now.looks.get(key),
      name = place.path.slice(place.path.lastIndexOf("/") + 1);
    return v_flex()
      .child(
        h_flex()
          .id(`use-${key}`)
          .h(26)
          .ml(-distance.side)
          .mr(-distance.side)
          .px(distance.side)
          .gap(distance.next)
          .items_center()
          .line_height(WORDS_TALL)
          .rounded(lookOf(t).corner)
          .cursor_pointer()
          .map(lights(t, `use-${key}`))
          .map(tipOn(t, `use-${key}`, pathTip(place.path)))
          .on_click((_e, cx) => this.around(place, cx))
          .child(gapArrow(t, `use-arrow-${key}`, isOpen))
          .child(
            div()
              .flex_none()
              .max_w(room * 0.5)
              .truncate()
              .child(`${name}:${place.line}`),
          )
          .child(div().flex_1().min_w(0).truncate().text_color(t.muted).map(codeWords()).child(place.text)),
      )
      .when(isOpen && Boolean(rows), (e) => e.child(reader.codeBox(rows, place.path, t, room, { lit: place.line })));
  }
}
