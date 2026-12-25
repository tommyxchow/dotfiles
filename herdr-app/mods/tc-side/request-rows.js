// What you asked for that now needs you to do something, as a row in the Inbox: words to paste somewhere, a page to open, a session to go to.
// Home lists the same ones under Your requests. There's nothing to pick, so it has a circle where a question has its number, its button ends the
// row, and what to do in full opens under it. What you settle here is said in its place for a moment with an Undo, as on Home
// (shared/asked-settled.js).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { ASK_LINKS_MOST } from "./shared/activity.js";
import { fileOf, follow, linkName } from "./shared/activity-view.js";
import { SETTLES } from "./shared/asked-settled.js";
import { isTwice, textButton } from "./shared/buttons.js";
import { codeFont } from "./shared/code-font.js";
import { day } from "./shared/format.js";
import { sentences } from "./shared/gist.js";
import { called } from "./shared/hq.js";
import { cardIcon, questionCard } from "./shared/inbox-cards.js";
import { linkTip } from "./shared/link-says.js";
import { textPx } from "./shared/lines.js";
import { ICON, TEXT, lookOf } from "./shared/look.js";
import { foldArrow, lights } from "./shared/motion.js";
import { isOut, outArrow } from "./shared/outward.js";
import { pretty } from "./shared/pretty.js";
import { linkLabels } from "./shared/request-links.js";
import { tipOn } from "./shared/tip.js";
import { GAP, LINE_PX } from "./parts.js";

const CIRCLE = "mods/tc-side/circle.svg";
// The button at a closed row's end, a little less tall than one under the words, as a question's Send is there.
const END_PX = 20,
  END_UNDER = 6,
  COPIED = "Copied";
export const requestKey = ({ id }) => `request ${id}`;

// What can be pressed for one, the likeliest first: { id, label, short, tip, out, does(cx) }. `short` is what the closed row's button says.
export function pressesOf(inbox, t, ask, owner) {
  const links = ask.links.slice(0, ASK_LINKS_MOST),
    labels = linkLabels(
      links,
      links.map((link) => inbox.titleOf(fileOf(link)) ?? linkName(link)),
    ),
    own = /^hq$/i.test(ask.by || "hq") ? null : owner.address,
    // HQ keeps the list and has nothing more to say about one, unless there's nothing else to press: then only HQ knows what it's about.
    session = own ?? (links.length || ask.copy ? null : inbox.hqAt());
  return [
    ...(ask.copy
      ? [
          {
            id: "copy",
            label: inbox.copied === ask.copy ? COPIED : "Copy",
            short: inbox.copied === ask.copy ? COPIED : "Copy",
            tip: null,
            does: (cx) => inbox.copyOut(ask.copy, cx),
          },
        ]
      : []),
    ...links.map((link, i) => ({
      id: `link-${i}`,
      label: labels[i],
      short: "Open",
      tip: linkTip(t, link),
      out: isOut(link),
      does: (cx) => inbox.leave(cx, () => follow(link, cx)),
    })),
    ...(session
      ? [
          {
            id: "session",
            label: own ? "Go to session" : "Go to HQ",
            short: own ? "Go" : "Go to HQ", // Its row names a session that isn't there any more.
            tip: own ? `Go to ${called(owner.name, own)}` : null,
            does: (cx) => inbox.goTo(own ?? inbox.hqAt(), cx), // HQ can be another by the press.
          },
        ]
      : []),
  ];
}

// What Copy takes, as it is: its first lines, each cut where the row ends.
const PASTED_MOST = 4;
function pasted(t, name, words) {
  const lines = words.trim().split(/\r?\n/),
    more = lines.length - PASTED_MOST;
  return v_flex()
    .id(`${name}-pasted`)
    .mt(6)
    .px(8)
    .py(6)
    .rounded(lookOf(t).corner)
    .bg(t.selected)
    .map(codeFont())
    .text_size(TEXT - 1)
    .children(
      lines.slice(0, more === 1 ? PASTED_MOST + 1 : PASTED_MOST).map((line) =>
        div()
          .min_w(0)
          .truncate()
          .line_height(`${LINE_PX}px`)
          .child(line || "\u00a0"),
      ),
    )
    .when(more > 1, (el) =>
      el.child(div().line_height(`${LINE_PX}px`).text_color(t.muted).child(`and ${more} more lines`)),
    );
}

// The words are all there, each sentence on a line of its own, since this is what you opened it for.
function body(inbox, t, ask, presses) {
  const name = `request-${ask.number}`,
    press = (does) => (cx) => inbox.pressed(t, cx, does);
  const buttons = presses.map(({ id, label, tip, out, does }, i) =>
    textButton(
      `${name}-${id}`,
      div().min_w(0).truncate().text_ellipsis_middle().child(label),
      t,
      press(does),
      null,
      i > 0, // One of them has a fill.
    )
      .max_w("100%")
      .when(id === "copy", (el) => el.min_w(textPx(COPIED, TEXT) + 24).justify_center())
      .children(out ? [outArrow(t)] : [])
      .map(tipOn(t, `${name}-${id}`, tip === label ? null : tip)),
  );
  const apart = buttons.length !== 1,
    settles = Object.entries({ done: "Mark as done", dropped: "Not needed" }).map(([as, label], i) =>
      textButton(
        `${name}-${as}`,
        label,
        t,
        press((cx) => inbox.settleRequest(ask, as, cx)),
        null,
        true,
      ).when(
        apart && !i,
        (el) => el.ml(-10), // It has no fill, so its words are what lines up.
      ),
    );
  return (
    v_flex()
      .id(`${name}-inside`)
      .pl(8 + inbox.lead + 6)
      .pr(8)
      .pt(6)
      .pb(8)
      .children(
        sentences(ask.more).map((one, i) =>
          div().id(`${name}-says-${i}`).line_height(`${LINE_PX}px`).text_color(t.foreground).child(pretty(one)),
        ),
      )
      .children(ask.copy ? [pasted(t, name, ask.copy)] : [])
      // Side by side while there's room, or its own words' line starts where theirs do.
      .children(
        (apart ? [buttons, settles] : [[...buttons, ...settles]])
          .filter((some) => some.length)
          .map((some, i) =>
            h_flex()
              .flex_wrap()
              .gap(6)
              .pt(i ? 4 : 8)
              .children(some),
          ),
      )
  );
}

// `settled` is what you did with it, while its row still says so, `gone` one that was taken off and only
// keeps its place, and `leaves` one on its way out.
export function requestRow(inbox, t, ask, room, { done = false, gone = false, leaves = false } = {}) {
  const name = `request-${ask.number}`,
    { settled } = ask,
    off = done || gone || leaves || Boolean(settled),
    open = !off && inbox.todo === ask.number,
    owner = inbox.owner(null, ask.by || "HQ"),
    presses = off ? [] : pressesOf(inbox, t, ask, owner),
    [first] = presses,
    { first: line, rest } = inbox.linesOf(ask.title, room, off ? 0 : ICON + GAP),
    says = settled
      ? SETTLES[settled]
      : gone
        ? "No longer needed"
        : done
          ? "Done"
          : open
            ? ""
            : ask.more.replace(/\s+/g, " "),
    ends = settled && !leaves && !gone ? "Undo" : !open && first?.short,
    endsPx = ends
      ? Math.max(textPx(ends, TEXT), first?.id === "copy" ? textPx(COPIED, TEXT) : 0) +
        22 +
        (!settled && first?.out ? 16 : 0)
      : 0;
  const circle = svg(CIRCLE).size(ICON).text_color(t.muted);
  // It looks like one to tick, so it is. Its Undo comes in the button's place.
  const ticks = (t) =>
    h_flex()
      .id(`${name}-tick`)
      .size(24)
      .m(-(24 - ICON) / 2)
      .items_center()
      .justify_center()
      .cursor_pointer()
      .text_color(t.muted)
      .hover((s) => s.text_color(t.foreground))
      .map(tipOn(t, `${name}-tick`, "Mark as done"))
      .on_click((e, cx) => {
        cx.stop_propagation();
        if (!isTwice(e)) inbox.pressed(t, cx, (cx) => inbox.settleRequest(ask, "done", cx));
      })
      .child(svg(CIRCLE).size(ICON));
  const head = (t) => {
    const end = !ends
      ? null
      : settled
        ? textButton(
            `${name}-undo`,
            "Undo",
            t,
            (cx) => inbox.pressed(t, cx, (cx) => inbox.undoRequest(ask, cx)),
            null,
            true,
          )
        : ends
          ? textButton(`${name}-end`, ends, t, (cx, e) => {
              // The second click of a double one on Undo lands here.
              if (!isTwice(e)) inbox.pressed(t, cx, first.does);
            })
              .children(first.out ? [outArrow(t)] : [])
              .map(tipOn(t, `${name}-end`, first.tip))
          : null;
    const row = h_flex()
      .id(`${name}-row`)
      .px(8)
      .pt(6)
      .pb(open ? 4 : END_UNDER)
      .gap(6)
      .items_start()
      .rounded(lookOf(t).corner)
      .when(!off, (el) =>
        el
          .cursor_pointer()
          .map(lights(t, `${name}-row`))
          .on_click((_e, cx) => inbox.pressed(t, cx, (cx) => inbox.openRequest(ask, cx))),
      )
      .child(inbox.start(t, name, off ? circle : ticks(t), done || settled === "done"))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .when(off, (el) => el.text_color(t.muted))
          .child(
            h_flex()
              .items_start()
              .gap(GAP)
              .child(inbox.oneLine(line).flex_1().min_w(0))
              .when(!off, (el) =>
                el.child(
                  h_flex()
                    .h(LINE_PX)
                    .flex_none()
                    .items_center()
                    .text_color(lookOf(t).faint)
                    .child(foldArrow(t, `${name}-arrow`, open)),
                ),
              ),
          )
          .when(Boolean(rest), (el) =>
            el.child(open ? div().line_height(`${LINE_PX}px`).child(pretty(rest)) : inbox.oneLine(rest)),
          )
          .child(
            // Shut, what to do comes before who asked, which its card says.
            inbox.says(t, name, open || off || !says ? owner : { name: "" }, says, room, {
              ends: endsPx,
              end:
                end &&
                end
                  .h(END_PX)
                  .min_w(settled ? 0 : endsPx)
                  .mr(settled ? -8 : 0) // It has no fill, so its words end where the others' fills do.
                  .justify_center()
                  .my((LINE_PX - END_PX) / 2),
            }),
          ),
      );
    const card = () =>
      questionCard(t, {
        ask: { id: null, title: ask.title, options: [] },
        lead: cardIcon(svg(CIRCLE).size(ICON).text_color(t.muted)),
        owner,
        task: ask.more,
        when: `Since ${day(ask.went, { within: true })}`,
      });
    return open || off || inbox.card.open
      ? row
      : inbox.cards.card(name, t, row, card, { beside: true, lights: `${name}-row` });
  };
  const looks = [ask, owner, says, ends, room, open, off, done, line, rest];
  return v_flex()
    .id(name)
    .flex_none()
    .child(inbox.apart(t, name, head, looks))
    .children(inbox.unfolds(t, `${name}-open`, open, () => [body(inbox, t, ask, presses)]));
}
