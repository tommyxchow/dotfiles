// How Focus looks in Reader: how much there is to read, the parts to pick from, and a row for each file with why it's there. focus.js says what's
// in it. Every row is an item of the page (reader-view.js), so a long list costs a draw no more than what's in sight.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { basename } from "./shared/sessions.js";
import { switchPx, switcher, hung, textButton } from "./shared/buttons.js";
import { field } from "./shared/field.js";
import { figures, figuresPx, lineCounts, lineCountsPx } from "./shared/figures.js";
import { count, thousands } from "./shared/format.js";
import { textPx } from "./shared/lines.js";
import {
  ICON,
  ROW,
  buttonSide,
  distance,
  TEXT,
  WORDS_TALL,
  lookOf,
  typeSize,
  textStyle,
  LINE_TALL,
  stepsBack,
} from "./shared/look.js";
import { foldArrow, lights } from "./shared/motion.js";
import { pathTip } from "./shared/tip-face.js";
import { tipOn } from "./shared/tip.js";
import { SOURCES, isBig, restWords, toRead } from "./focus.js";

const HEAD = typeSize.subheading, // The size of the page's section heads.
  LINE = 32; // A row of its lists.
const MODES = [
  { id: "focus", label: "Focus" },
  { id: "all", label: "All files" },
];
export const modePx = () => switchPx(MODES.map(({ label }) => label));
// Focus or every file. In both it's at the end of the section's head, so it stays under the pointer.
export const modeSwitch = (reader, t) =>
  switcher("focus", MODES, reader.view.all ? "all" : "focus", t, (id, cx) => reader.showAll(id === "all", cx));

// How far in from the column's edge a file's bar has its words, at both ends, and the lists over it their counts, so all of them end on one line.
export const BAND_IN = distance.box;
const signed = ({ add, del }) => ({
  added: add > 0 ? `+${thousands(add)}` : "",
  removed: del > 0 ? `−${thousands(del)}` : "",
});
export const totals = (t, lines) => lineCounts(t, signed(lines), TEXT).text_size(TEXT);
export const totalsPx = (lines) => lineCountsPx(signed(lines), TEXT);

const sumOfRest = (groups) => (groups ?? []).reduce((all, { files }) => all + files.length, 0);
// A why starts with a capital like every line here, but not when its first word could be a name in the code.
export const sentence = (why) => why && (/^[a-z]+(?=[\s,]|$)/.test(why) ? why[0].toUpperCase() + why.slice(1) : why);

function head(reader, item, t, column) {
  const { focus } = reader.page,
    { sum, left, all, said, notes } = item,
    { part, words } = reader.view,
    { parts } = focus;
  const label = said ?? toRead(sum.count),
    // A part's own count of the rest has the unlisted ones in it.
    unlisted = !said && !part ? (focus.unlisted?.files.length ?? 0) : 0,
    under = [
      unlisted ? `${thousands(unlisted)} not in the list` : "",
      !said && left ? restWords(left, false, part) : "",
      said ? (sum.count ? `${thousands(all - sum.count)} more don't` : "") : SOURCES[focus.from],
    ]
      .filter(Boolean)
      .join(". "),
    // The row of what's left says what it is, so here a narrow panel has only how many.
    brief = `${thousands(unlisted)} not in the list, ${thousands(sumOfRest(left))} more${SOURCES[focus.from] ? `. ${SOURCES[focus.from]}` : ""}`,
    roomy = textPx(label, HEAD) * 1.06 + totalsPx(sum) + modePx() + 24 <= column,
    isTight = Boolean(unlisted && left) && textPx(under, TEXT) + (roomy ? 0 : totalsPx(sum) + 8) > column;
  const viewed = focus.read.filter(({ file }) => file.viewed).length,
    choices = [{ id: "", label: "All parts" }, ...parts.map((each) => ({ id: each.part, label: each.part }))],
    fits = switchPx(choices.map((one) => one.label)) <= column,
    pick = (id, cx) => reader.pickPart(id || null, cx);
  return v_flex()
    .w(column)
    .pt(distance.sections)
    .child(
      h_flex()
        .min_h(ROW)
        .gap(distance.next)
        .items_center()
        .child(div().min_w(0).truncate().text_size(HEAD).map(textStyle.section).child(label))
        .when(roomy, (e) => e.child(totals(t, sum)))
        .child(div().flex_1())
        .child(modeSwitch(reader, t)),
    )
    .child(
      h_flex()
        .pt(distance.set)
        .gap(distance.next)
        .flex_wrap()
        .text_size(TEXT)
        .line_height(WORDS_TALL)
        .text_color(t.dim)
        .when(!roomy, (e) => e.child(totals(t, sum)))
        .when(Boolean(under), (e) =>
          e.child(
            div()
              .min_w(0)
              .child(isTight ? brief : under),
          ),
        )
        .when(viewed > 0 && !said, (e) =>
          e.child(
            div()
              .flex_none()
              .child(`${thousands(viewed)} viewed`),
          ),
        ),
    )
    .children(
      notes.map((note) =>
        div().pt(distance.near).text_size(TEXT).line_height(WORDS_TALL).text_color(t.muted).child(note),
      ),
    )
    .when(isBig(focus), (e) =>
      e
        .when(parts.length > 1, (e) =>
          e.child(
            fits
              ? h_flex()
                  .pt(distance.blocks)
                  .child(switcher("focus-part", choices, words ? null : (part ?? ""), t, pick))
              : h_flex()
                  .pt(distance.blocks)
                  .ml(-distance.side)
                  .flex_wrap()
                  .children(
                    choices.map(({ id, label }) => {
                      const isOn = !words && (part ?? "") === id;
                      return textButton(`focus-part-${id}`, label, t, (cx) => pick(isOn ? "" : id, cx), null, true)
                        .px(distance.side)
                        .when(isOn, (e) => e.bg(t.selected).text_color(t.foreground));
                    }),
                  ),
          ),
        )
        .child(
          div()
            .pt(distance.next)
            .child(
              field(t, "focus-find", reader.panel.focusInput, reader.panel.isLooking, {
                ...(words && { clear: (cx) => reader.panel.clearLooking(cx) }),
              }),
            ),
        ),
    )
    .child(div().h(distance.next));
}

// The one below this pull request and those above, a press away each.
function stack(reader, { below, above }, t, column) {
  const step = (id, icon, says, { number, title }) =>
    h_flex()
      .id(id)
      .ml(-distance.side)
      .mr(-distance.side)
      .h(ROW)
      .px(distance.side)
      .gap(distance.next)
      .items_center()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .map(lights(t, id))
      .on_click((_e, cx) => reader.panel.stepPull(number, cx))
      .child(svg(icon).size(ICON).flex_none().text_color(t.dim))
      .child(div().flex_none().text_color(t.dim).child(`${says} #${number}`))
      .child(
        div()
          .id(`${id}-title`)
          .min_w(0)
          .truncate()
          .text_color(t.muted)
          .map(tipOn(t, `${id}-title`, title, { cut: TEXT }))
          .child(title),
      );
  return v_flex()
    .w(column)
    .pt(distance.groups)
    .children(
      above.map((one) => step(`stack-above-${one.number}`, "mods/tc-docs/arrow-up.svg", "Next in the stack,", one)),
    )
    .children(below ? [step("stack-below", "mods/tc-docs/arrow-down.svg", "Stacked on", below)] : []);
}

function heading({ label, note, picks, isQuiet, key }, reader, t, column) {
  const id = `head-${key}`;
  return div()
    .w(column)
    .pt(isQuiet ? distance.blocks : distance.groups)
    .child(
      h_flex()
        .id(id)
        .h(26)
        .ml(-distance.side)
        .px(distance.side)
        .gap(distance.next)
        .items_center()
        .rounded(lookOf(t).corner)
        .text_size(TEXT)
        .line_height(WORDS_TALL)
        // A part's name picks it, so it can be got to from where you are in a long list.
        .when(Boolean(picks), (e) =>
          e
            .cursor_pointer()
            .map(lights(t, id))
            .map(tipOn(t, id, "Show only this part"))
            .on_click((_e, cx) => reader.pickPart(label, cx)),
        )
        .child(
          div()
            .min_w(0)
            .truncate()
            .map(textStyle.emphasis)
            .text_color(t.muted) // The files under it are what to look at.
            .child(label),
        )
        .when(Boolean(note), (e) => e.child(div().flex_none().text_color(t.dim).child(note))),
    );
}

// A file and why it's here. With a why too long to go beside its name, every row of the list has its own line for it, so they stay alike.
export function stacksUp(rows, names, column) {
  return rows.some(
    ({ kind, file, why }) =>
      kind === "frow" &&
      why &&
      textPx(names.get(file.path) ?? "", TEXT) + textPx(why, TEXT) + totalsPx(file) + BAND_IN + 40 > column,
  );
}
function row(reader, { key, file, why: said, isQuiet, stacked }, theme, column) {
  const t = file.viewed ? stepsBack(theme) : theme;
  const why = sentence(said);
  const id = `file-${key}`,
    name = reader.names.get(file.path) ?? basename(file.path),
    path = file.oldPath ? `${file.oldPath} → ${file.path}` : file.path,
    tucked = Boolean(stacked && why),
    room =
      column -
      totalsPx(file) -
      BAND_IN -
      (file.viewed ? ICON + distance.next : 0) -
      (why && !tucked ? distance.next + textPx(why, TEXT) : 0);
  const viewed = () => svg("mods/tc-docs/check.svg").size(ICON).flex_none().text_color(t.muted);
  return div()
    .w(column)
    .child(
      v_flex()
        .id(id)
        .ml(-distance.side)
        .mr(-distance.side)
        .px(distance.side)
        .py(tucked ? distance.ends : 0)
        .rounded(lookOf(t).corner)
        .cursor_pointer()
        .map(lights(t, id))
        .map(tipOn(t, id, (name !== path || textPx(name, TEXT) > room) && pathTip(file.path, file.oldPath)))
        .on_click((_e, cx) => reader.openRow(file, cx))
        .child(
          h_flex()
            .h(tucked ? 20 : LINE)
            .gap(distance.next)
            .items_center()
            .text_size(TEXT)
            .line_height(WORDS_TALL)
            .child(
              div()
                .min_w(0)
                .truncate()
                .text_ellipsis_middle()
                .text_color(isQuiet ? t.muted : t.foreground)
                .when(!isQuiet, textStyle.label)
                .child(name),
            )
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_color(t.muted)
                .child(tucked ? "" : why || ""),
            )
            .when(Boolean(file.viewed), (e) => e.child(viewed()))
            .child(totals(t, file).mr(BAND_IN)),
        )
        .when(tucked, (e) => e.child(div().text_size(TEXT).line_height(LINE_TALL).text_color(t.muted).child(why))),
    );
}

// A package that's new, moved to another version or gone.
function packaged({ name, version, was }, t, column) {
  const says = was === null ? `added, ${version}` : version === null ? `removed, was ${was}` : `${was} to ${version}`;
  return h_flex()
    .w(column)
    .h(26)
    .gap(distance.next)
    .items_center()
    .text_size(TEXT)
    .line_height(WORDS_TALL)
    .child(div().min_w(0).truncate().map(textStyle.name).child(name))
    .child(div().flex_none().text_color(t.muted).child(says));
}

// Everything that isn't here, as the one row that opens it.
function left(reader, { key, foldKey, open, label, ...sum }, t, column) {
  const id = `left-${key}`,
    size = `+${thousands(sum.add)} −${thousands(sum.del)}`,
    fits = textPx(label, TEXT) + figuresPx(size, TEXT) + 2 * distance.box + ICON + 2 * distance.next <= column; // What's in it matters more than how big it is.
  return div()
    .w(column)
    .pt(distance.blocks)
    .child(
      h_flex()
        .id(id)
        .h(36)
        .px(distance.box)
        .gap(distance.next)
        .items_center()
        .rounded(lookOf(t).box)
        .bg(lookOf(t).card)
        .cursor_pointer()
        .text_size(TEXT)
        .line_height(WORDS_TALL)
        .text_color(t.muted)
        .map(lights(t, id, { radius: lookOf(t).box }))
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => reader.toggle(foldKey, cx))
        .child(foldArrow(t, `arrow-${id}`, open))
        .child(div().flex_1().min_w(0).truncate().child(label))
        .when(fits, (e) => e.child(div().flex_none().text_color(t.dim).child(figures(size, TEXT)))),
    );
}

const link = (id, label, t, column, onClick, top = distance.near) =>
  div()
    .w(column)
    .pt(top)
    .child(h_flex().child(hung(textButton(id, label, t, onClick, null, true))));

// One item of the page, or null for one that isn't Focus's.
export function drawFocus(reader, item, t, column) {
  const { kind } = item;
  if (kind === "fhead") return head(reader, item, t, column);
  if (kind === "fstack") return stack(reader, item, t, column);
  if (kind === "fpart") return heading(item, reader, t, column);
  if (kind === "frow") return row(reader, item, t, column);
  if (kind === "fpackage") return packaged(item, t, column);
  if (kind === "frest") return left(reader, item, t, column);
  if (kind === "fmore")
    return link(
      `further-${item.key}`,
      item.open ? "Show fewer" : `Show ${thousands(item.count)} ${item.label}`,
      t,
      column,
      (cx) => reader.toggle(item.foldKey, cx),
    );
  if (kind === "fpast")
    return div()
      .w(column)
      .pt(distance.next)
      .text_size(TEXT)
      .text_color(t.dim)
      .child(`And ${count(item.count, "more file", "more files")}. Add a word to narrow it.`);
  if (kind === "fnone")
    return div()
      .w(column)
      .pt(distance.next)
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .text_color(t.muted)
      .child(item.label);
  if (kind === "fend")
    return link(
      "every-file",
      `Show all ${count(item.count, "file", "files")}`,
      t,
      column,
      (cx) => reader.showAll(true, cx),
      distance.sections,
    );
  if (kind === "fwhy")
    return div()
      .w(column)
      .pt(distance.next)
      .pb(distance.set)
      .text_size(TEXT)
      .line_height(LINE_TALL)
      .text_color(t.muted)
      .child(sentence(item.why));
  return null;
}
// About how tall one is before its first draw.
export function focusTall({ kind, stacked, why, notes = [] }) {
  if (kind === "fhead") return 190 + 22 * notes.length;
  if (kind === "fpart") return 42;
  if (kind === "frow") return stacked && why ? 51 : LINE;
  if (kind === "fpackage") return 26;
  if (kind === "frest") return distance.blocks + 36;
  if (kind === "fwhy") return 29;
  return ROW;
}
