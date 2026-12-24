// The docs to read next: the unread ones first, led by those worth a read, then the best two never opened and the newest (reads.js), each with what it says in a line, or two where the column has some to spare, and its kind where that has room. One
// that needs you has a card of its own at the top, and Docs has them all. A report a session closed with says again what
// shipped, and a guide is there to look up, so those are here only while they're unread.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { aboutOf } from "./about.js";
import { gist, groupDocs, isReport } from "./docs.js";
import { count, day } from "./shared/format.js";
import { drawnPx, textPx, wide } from "./shared/lines.js";
import { TEXT } from "./shared/look.js";
import { tipOn } from "./shared/tip.js";
import {
  NEW_ROOM,
  WORDS,
  heading,
  pressable,
  rows,
  section,
  signIcon,
  spread,
  spreadOut,
  whenAt,
} from "./home-parts.js";
import { KIND_AT, LEAD } from "./home-style.js";
import { readFirst } from "./reads.js";
import { reads, state } from "./store.js";
import { inProject } from "./shared/projects.js";

// The first line of a doc's own TL;DR, or where it stands for one with none.
const saysOf = (doc) => aboutOf(doc).line || gist(doc);

// What Home can list of `docs`: the unread ones, and the rest without those only there to look up.
const listed = (docs) => {
  const { updated, rest } = groupDocs(docs, state());
  return { updated, rest: rest.filter((doc) => !["report", "guide"].includes(aboutOf(doc).kind.id)) };
};
export const canList = (docs, one) => {
  const { updated, rest } = listed(docs);
  return updated.some(one) || rest.some(one);
};

export function docs(view) {
  if (!view.docs) return null;
  const { updated, rest } = listed(view.docs),
    here = (doc) => view.isShown(view.projectOf(doc)),
    unread = updated.filter(here),
    next = readFirst(
      unread,
      rest.filter(here),
      reads(view.docs).filter(({ doc }) => here(doc)),
    );
  // One read or deleted elsewhere keeps its place while the pointer is on the page.
  const shown = view.rest.keepAll(`docs ${view.scope}`, next, (doc) => doc.key).slice(0, view.at.rows.docs),
    room = view.at.side,
    kinds = room >= KIND_AT;
  if (!shown.length) return null;
  const widest = Math.max(0, ...shown.filter((doc) => unread.includes(doc)).map((doc) => wide(day(doc.at), TEXT)));
  const worded = (doc) => {
    const isNew = unread.includes(doc),
      says = saysOf(doc),
      title = isReport(doc) ? doc.title.slice("Report: ".length) : doc.title;
    const own = room - (kinds ? textPx(aboutOf(doc).kind.one, TEXT) + 34 : 0),
      at = day(doc.at),
      place = inProject(view.projectOf(doc)),
      words =
        room -
        (isNew ? widest + NEW_ROOM : wide(at, TEXT)) -
        10 -
        (place ? textPx(place, TEXT) + 10 : 0) -
        (aboutOf(doc).sign ? 24 : 0),
      named = spread(view.spare, title, LEAD, own),
      said = spread(view.spare, says, TEXT, words),
      tip = named.cut ? { title, under: said.cut && says } : said.cut && says;
    return { doc, isNew, at, place, named, said, tip };
  };
  const row = (t, show, { doc, isNew, at, place, named, said, tip }) => {
    const id = `read-${doc.key}`,
      chip = kinds && view.chip(t, doc);
    return pressable(t, id, h_flex().py(6).gap(10).items_start(), (cx) => show(doc.key, cx))
      .map(tipOn(t, id, tip))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            h_flex()
              .gap(10)
              .items_start()
              .child(
                spreadOut(named.lines)
                  .text_size(LEAD)
                  .when(isNew, (e) => e.font_medium())
                  .text_color(t.foreground),
              )
              .when(kinds, (e) => e.child(h_flex().h(WORDS).flex_none().items_center().child(chip))),
          )
          // The time goes under the title, which is what tells one doc from another and needs the whole line.
          .child(
            h_flex()
              .gap(10)
              .items_start()
              .child(
                h_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(10)
                  .items_start()
                  .children(
                    signIcon(t, aboutOf(doc).sign).map((sign) =>
                      h_flex().h(WORDS).flex_none().items_center().child(sign),
                    ),
                  )
                  .child(spreadOut(said.lines).text_color(t.muted)),
              )
              .children(place ? [div().flex_none().text_color(t.dim).child(place)] : [])
              .child(whenAt(t, id, at, isNew, widest)),
          ),
      );
  };
  const words = shown.map(worded);
  view.lists?.("docs", () =>
    words.map(({ named, said }) => ({
      lines: [...named.lines.map((line) => drawnPx(line, LEAD)), ...said.lines.map((line) => drawnPx(line, TEXT))],
      titles: named.lines.length,
      size: LEAD,
      up: 6,
    })),
  );
  return (t, { show }) =>
    section(
      "docs",
      heading(t, "docs", "Docs", unread.length ? count(unread.length, "unread", "unread") : null, {
        says: "See all",
        go: (cx) => show(null, cx),
      }),
      rows(6, ...words.map((one) => row(t, show, one))),
    );
}
