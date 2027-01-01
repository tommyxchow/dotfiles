// What a day was, over its list in Activity, as the retro wrote it once the day was over (activity.js): what it was about, what happened, and
// the few things worth most, each a press away.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { dayOf, kindOf } from "./shared/activity.js";
import { kindIcon } from "./shared/activity-view.js";
import { clock, dayFrom, longDay, momentTip } from "./shared/format.js";
import { evenLines, textPx, wordLines } from "./shared/lines.js";
import { ICON, TEXT, lookOf, mix, typeSize, textStyle, distance } from "./shared/look.js";
import { lit } from "./shared/motion.js";
import { OUT_GAP, isOut, outArrow } from "./shared/outward.js";
import { TEXT_WIDTH, sectioned } from "./shared/page.js";
import { curly } from "./shared/quotes.js";
import { readingRoom, readingSerif } from "./shared/reading-font.js";
import { tipOn } from "./shared/tip.js";

const THEME_LINE = 1.25,
  BY_TIME = 24, // From it to when it was written.
  SAYS = typeSize.summary,
  SAYS_LINE = 23,
  LIGHT = typeSize.lead, // As tall as the titles in the list, since they lead to it.
  LIGHT_LINE = 20,
  LIGHT_PAD = 4, // Over and under one, so it's as tall as a row.
  GAP = 12, // As the list has it, so their words start in one line where the two are over each other.
  REACH = 8; // How far a highlight's light goes past it.
// From this much room the highlights stand beside what happened, so the list under both stays in sight.
const BESIDE = 720,
  BETWEEN = 32,
  LIGHTS_MOST = 0.42; // Of the page, so what happened keeps lines long enough to read. A longer highlight takes a second one.
const DOC = "mods/tc-docs/file-text.svg",
  WEB = "mods/tc-docs/globe.svg";
const BOLD = 1.05; // How much wider bolder letters are.
// The theme fills its lines, and only one that would leave a word alone in the last has them even. In a serif it isn't bold.
function themeLines(theme, size, column) {
  const room = readingSerif() ? readingRoom(column) : column / BOLD,
    full = wordLines(theme, size, room, Infinity);
  return full.length < 2 || full.at(-1).includes(" ") ? full : evenLines(theme, size, room);
}
const lines = (words, size, room) => wordLines(words, size, room, Infinity).map((line) => div().child(line));

// `highlights` are { says, link, kind, story }: `story` is whether one leads to that, whose `kind` its icon then says, and one with no `link` is only
// its words. `time` is how wide the column of the list's times is, or 0 where they stand under the titles. `go(highlight, cx)` is a press on one.
export function dayRecap(t, { at, theme, happened = "", highlights = [] }, { column, time, day }, go) {
  const id = `recap-${day}`,
    size = time ? typeSize.shortTitle : typeSize.feature,
    beside = column >= BESIDE && highlights.length > 0 && Boolean(happened),
    longest = Math.max(0, ...highlights.map(({ says }) => textPx(says, LIGHT))),
    lightPx = Math.min(Math.round(column * LIGHTS_MOST), Math.ceil(longest) + ICON + GAP),
    room = beside ? Math.min(TEXT_WIDTH, column - lightPx - BETWEEN) : Math.min(TEXT_WIDTH, column),
    // The retro's day goes on to 5am, so one from that night has only its time, as the rows under it do.
    when = dayOf(dayFrom(at)) === day ? clock(at) : longDay(at).replace(/^.*, (\w{3})\w*/, "$1"),
    written = `Written ${when}`, // Or it reads as the day's newest thing, over a column of those.
    wroteWide = Math.max(time, textPx(written, TEXT));
  const wrote = div()
    .id(`${id}-at`)
    .flex_none()
    .text_size(TEXT)
    .text_color(lookOf(t).faint)
    .child(written)
    .map(tipOn(t, `${id}-at`, momentTip(at, { did: "Written" })));
  const story =
    happened &&
    v_flex()
      .w(room)
      .flex_none()
      .text_size(SAYS)
      .line_height(`${SAYS_LINE}px`)
      .text_color(mix(t.background, t.foreground, 0.86))
      .children(lines(curly(happened), SAYS, room));
  const light = (one, i) => {
    const name = `${id}-${i}`,
      out = one.link && !one.story && isOut(one.link),
      icon = one.story
        ? kindOf(one.kind)
          ? kindIcon(t, one.kind)
          : svg("mods/tc-docs/check.svg").size(ICON).flex_none().text_color(t.finished)
        : svg(one.link ? (out ? WEB : DOC) : "mods/tc-docs/minus.svg")
            .size(ICON)
            .flex_none()
            .text_color(lookOf(t).faint),
      words = (beside ? lightPx : Math.min(column, TEXT_WIDTH)) - ICON - GAP - (out ? ICON + OUT_GAP : 0);
    const row = one.link
      ? lit(t, name, h_flex())
          .cursor_pointer()
          .on_click((_e, cx) => go(one, cx))
      : h_flex().id(name);
    return row
      .ml(-REACH)
      .px(REACH)
      .py(LIGHT_PAD)
      .gap(GAP)
      .items_start()
      .child(h_flex().h(LIGHT_LINE).flex_none().items_center().child(icon))
      .child(
        v_flex()
          .flex_none()
          .text_size(LIGHT)
          .line_height(`${LIGHT_LINE}px`)
          .text_color(t.foreground)
          .children(lines(one.says, LIGHT, words)),
      )
      .children(
        out
          ? [
              h_flex()
                .ml(OUT_GAP - GAP)
                .h(LIGHT_LINE)
                .flex_none()
                .items_center()
                .child(outArrow(t)),
            ]
          : [],
      );
  };
  const says = v_flex()
    .text_size(size)
    .line_height(THEME_LINE)
    .map(readingSerif() ? sectioned : textStyle.title)
    .text_color(t.foreground)
    .children(
      themeLines(curly(theme.replace(/(?<!\.)\.$/, "")), size, column - (time && wroteWide + BY_TIME)).map((line) =>
        div().child(line),
      ),
    );
  const lights = highlights.length > 0 && v_flex().items_start().children(highlights.map(light));
  return v_flex()
    .id(id)
    .w(column)
    .pb(distance.sections)
    .gap(distance.next)
    .child(
      time
        ? h_flex().items_start().justify_between().gap(BY_TIME).child(says).child(wrote.pt(7)) // Set by eye, so both stand on one line.
        : v_flex().items_start().gap(distance.near).child(says).child(wrote),
    )
    .children(
      beside
        ? [
            h_flex()
              .items_start()
              .gap(BETWEEN)
              .child(story)
              .child(lights.mt((SAYS_LINE - LIGHT_LINE) / 2 - LIGHT_PAD)),
          ]
        : [story, lights].filter(Boolean),
    );
}
