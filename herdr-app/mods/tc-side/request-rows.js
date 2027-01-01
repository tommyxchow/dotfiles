// What you asked for that now needs you to do something, as a row in the Inbox: words to paste somewhere, a page to open, a session to go to.
// Home lists the same ones under Your requests. There's nothing to pick, so it has a circle where a question has its number, its button ends the
// row, and what to do in full opens under it. What you settle here is said in its place for a moment with an Undo, as on Home
// (shared/asked-settled.js).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { ASK_LINKS_MOST } from "./shared/activity.js";
import { fileOf, follow, linkName } from "./shared/activity-view.js";
import { lowButton, textButton } from "./shared/buttons.js";
import { day } from "./shared/format.js";
import { sentences } from "./shared/gist.js";
import { called } from "./shared/session-name.js";
import { cardIcon, questionCard } from "./shared/inbox-cards.js";
import { linkTip } from "./shared/link-says.js";
import { textPx } from "./shared/lines.js";
import { buttonSide, distance, ICON, TEXT, lookOf } from "./shared/look.js";
import { pressOf, stands } from "./shared/meant.js";
import { foldArrow, lights } from "./shared/motion.js";
import { nameWeight } from "./shared/names.js";
import { isOut, outArrow } from "./shared/outward.js";
import {
  DID,
  MISSED,
  checkSays,
  missedSays,
  NOT_NEEDED,
  NOT_NOW,
  isStarted,
  mayOpen,
  startOf,
} from "./shared/request-do.js";
import { pasted, stepList } from "./shared/request-parts.js";
import { pretty } from "./shared/pretty.js";
import { linkLabels } from "./shared/request-links.js";
import { tipOn } from "./shared/tip.js";
import { GAP, LINE_PX, ROW_PAD } from "./parts.js";
import { firstIcon, inkFirst, inkLast } from "./shared/ink.js";

const CIRCLE = "mods/tc-side/circle.svg";
// The button at a closed row's end, a little less tall than one under the words, as a question's Send is there.
const END_PX = 20,
  COPIED = "Copied";
export const requestKey = ({ id }) => `request ${id}`;

// What can be pressed for one, the likeliest first: { id, label, short, tip, out, copies, does(cx) }. `short` is what the closed row's button says.
export function pressesOf(inbox, t, ask, owner) {
  const links = ask.links.slice(0, ASK_LINKS_MOST),
    labels = linkLabels(
      links,
      links.map((link) => inbox.titleOf(fileOf(link)) ?? linkName(link)),
      { isStep: true },
    ),
    own = /^hq$/i.test(ask.by || "hq") ? null : owner.address,
    // HQ keeps the list and has nothing more to say about one, unless there's nothing else to press: then only HQ knows what it's about.
    session = own ?? (links.length || ask.copy ? null : inbox.hqAt());
  const first = startOf(ask),
    isOn = isStarted(ask),
    wasCopied = Boolean(ask.copy) && inbox.copied === ask.copy;
  return [
    ...(isOn
      ? [{ id: "did", label: DID, short: DID, tip: null, does: (cx) => inbox.settleRequest(ask, "did", cx) }]
      : []),
    // Once you've started, each of the two is there by itself, to do again.
    ...(first && !isOn
      ? [
          {
            id: "start",
            label: wasCopied ? COPIED : first.label,
            short: wasCopied ? COPIED : first.short,
            tip: first.tip,
            out: Boolean(first.page),
            copies: true, // Its button keeps its width while it says so.
            does: (cx) => inbox.startRequest(ask, first.page, cx),
          },
        ]
      : []),
    ...(ask.copy && isOn
      ? [{ id: "copy", label: wasCopied ? COPIED : "Copy again", tip: null, does: (cx) => inbox.copyOut(ask.copy, cx) }]
      : []),
    ...links.flatMap((link, i) =>
      link === first?.page && !isOn
        ? []
        : [
            {
              id: `link-${i}`,
              label: !mayOpen(link)
                ? inbox.copied === link
                  ? COPIED
                  : "Copy its address"
                : link === first?.page
                  ? `Open ${linkName(link)}`
                  : labels[i],
              copies: !mayOpen(link),
              short: mayOpen(link) ? "Open" : inbox.copied === link ? COPIED : "Copy",
              tip: linkTip(t, link),
              out: isOut(link) && mayOpen(link),
              does: (cx) => (mayOpen(link) ? inbox.leave(cx, () => follow(link, cx)) : inbox.copyOut(link, cx)),
            },
          ],
    ),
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

// The words are all there, each sentence on a line of its own, since this is what you opened it for. While it closes its buttons keep
// their places and do nothing, or a double click would answer twice.
function body(inbox, t, ask, presses, open) {
  const name = `request-${ask.number}`,
    press = (does) => (cx) => open && inbox.pressed(t, cx, does);
  // Where there's more to press, the session is in the quiet line under it, or it would wrap there by itself.
  const isApart = ({ id }, i) => i > 0 && id === "session",
    session = presses.find(isApart);
  const buttons = presses
    .filter((one, i) => !isApart(one, i))
    .map(({ id, label, tip, out, does }, i) =>
      textButton(
        `${name}-${id}`,
        div().min_w(0).truncate().text_ellipsis_middle().child(label),
        t,
        press(does),
        null,
        i > 0, // One of them has a fill.
      )
        .max_w("100%")
        // As wide as before while it says Copied, so what's beside it stays put.
        .when(id === "copy", (el) => el.min_w(textPx("Copy again", TEXT) + 24).justify_center())
        .when(id === "start" && Boolean(ask.copy), (el) =>
          el.min_w(textPx(startOf(ask).label, TEXT) + (out ? 40 : 24)).justify_center(),
        )
        .children(out ? [outArrow(t)] : [])
        .map(tipOn(t, `${name}-${id}`, tip === label ? null : tip)),
    );
  const apart = buttons.length !== 1 || Boolean(session),
    settles = [
      ...(presses[0]?.id === "did" ? [] : [["did", DID, (cx) => inbox.settleRequest(ask, "did", cx)]]),
      [
        "later",
        NOT_NOW,
        (cx) => inbox.settleRequest(ask, "later", cx),
        "Back tomorrow, and till then under what you set aside",
      ],
      ["dropped", NOT_NEEDED, (cx) => inbox.settleRequest(ask, "dropped", cx)],
      ...(session ? [["session", session.label, session.does, session.tip]] : []),
    ].map(([as, label, does, tip = null], i) =>
      textButton(`${name}-${as}`, label, t, press(does), null, true)
        .map(tipOn(t, `${name}-${as}`, tip))
        .when(
          apart && !i,
          (el) => el.ml(-buttonSide.words), // It has no fill, so its words are what lines up.
        ),
    );
  return (
    v_flex()
      .id(`${name}-inside`)
      .pl(8 + inbox.lead + 6)
      .pr(distance.side)
      .pt(ROW_PAD)
      .pb(distance.groups) // Or the list's end fades the box's bottom edge.
      .children(ask.missed ? [div().line_height(`${LINE_PX}px`).text_color(t.muted).child(pretty(MISSED))] : [])
      .children(
        sentences(ask.more).map((one, i) =>
          div().id(`${name}-says-${i}`).line_height(`${LINE_PX}px`).text_color(t.foreground).child(pretty(one)),
        ),
      )
      .children(ask.steps ? [stepList(t, name, ask.steps, { tall: LINE_PX })] : [])
      .children(ask.copy ? [pasted(t, name, ask.copy, { tall: LINE_PX })] : [])
      // Side by side while there's room, or its own words' line starts where theirs do.
      .children(
        (apart ? [buttons, settles] : [[...buttons, ...settles]])
          .filter((some) => some.length)
          .map((some, i) =>
            h_flex()
              .flex_wrap()
              .gap(distance.icon)
              .pt(i ? 4 : 8)
              .children(some),
          ),
      )
      // It's there at the end, since what you type goes with any of the three.
      .child(inbox.noteBox(t, name, ask).mt(distance.ends))
  );
}

// What a request's steps open and close as (motion.js).
export const foldOf = (number) => `request-${number}-open`;

// `settled` is what you did with it, while its row still says so, `gone` one that was taken off and only
// keeps its place, and `leaves` one on its way out. `check` is who checks one you did your part of, and `away` one you put away.
export function requestRow(
  inbox,
  t,
  ask,
  room,
  { done = false, gone = false, leaves = false, check = null, away = false } = {},
) {
  // A note that may have arrived can be about a request that has a row of its own again.
  const name = `request-${check?.unsure === ask.id ? ask.id : ask.number}`,
    { settled } = ask,
    off = done || gone || leaves || away || Boolean(settled || check),
    open = !off && inbox.todo === ask.number,
    owner = inbox.owner(null, ask.by || "HQ"),
    presses = off ? [] : pressesOf(inbox, t, ask, owner),
    [first] = presses,
    { first: line, rest, last } = inbox.linesOf(ask.title, room, off ? 0 : ICON + GAP),
    draft = off || open ? "" : inbox.notes.wordsOf(ask).replace(/\s+/g, " "),
    says = settled
      ? ask.says
      : gone
        ? "No longer needed"
        : done
          ? "Done"
          : check
            ? checkSays(check)
            : open
              ? ""
              : draft // It goes only from its box, which a press on the row opens.
                ? `Unsent note: ${draft}`
                : missedSays(ask).replace(/\s+/g, " "),
    // With nobody there to check it, you can say yourself that it's right.
    quiet =
      done || leaves || gone
        ? null
        : settled
          ? { id: "undo", label: "Undo", does: (cx) => inbox.undoRequest(ask, cx) }
          : check?.unsure
            ? {
                id: "send-again",
                label: "Send again",
                does: (cx) => inbox.sendsAgain(check.unsure, cx),
                also: { id: "is-there", label: "It's there", does: (cx) => inbox.isThere(check.unsure, cx) },
              }
            : check && !check.who
              ? { id: "done", label: "Mark as done", does: (cx) => inbox.settleRequest(ask, "done", cx) }
              : away
                ? { id: "back", label: "Bring back", does: (cx) => inbox.bringBack(ask, cx) }
                : null,
    ends = quiet ? quiet.label : !open && first?.short,
    endsPx = ends
      ? Math.max(textPx(ends, TEXT), first?.copies ? textPx(COPIED, TEXT) : 0) +
        22 +
        (!quiet && first?.out ? 16 : 0) +
        (quiet?.also ? textPx(quiet.also.label, TEXT) + 22 : 0)
      : 0;
  // What one settles puts another in its place, where the second click of a double one lands.
  const meant = (e, id) => pressOf(e, `${name}-${id}`) === "meant",
    here = (id, says) => stands(`${name}-${id}`, says);
  const circle = (t) => firstIcon(CIRCLE).text_color(t.muted);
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
      .map(tipOn(t, `${name}-tick`, DID))
      .on_click((e, cx) => {
        cx.stop_propagation();
        if (meant(e, "tick")) inbox.pressed(t, cx, (cx) => inbox.settleRequest(ask, "did", cx));
      })
      .map(inkFirst(CIRCLE))
      .child(svg(CIRCLE).size(ICON));
  const head = (t) => {
    if (!off) here("tick");
    if (ends) here("end", quiet?.id ?? ""); // One place for them all, so one that's back in it is new there.
    const low = ({ id, label, does }) =>
      lowButton(
        `${name}-${id}`,
        label,
        t,
        (cx, e) => {
          if (meant(e, "end")) inbox.pressed(t, cx, does);
        },
        true,
        END_PX,
      );
    const end = !ends
      ? null
      : quiet?.also
        ? h_flex().flex_none().child(low(quiet.also)).child(low(quiet))
        : quiet
          ? low(quiet).when(quiet.id === "undo", (el) => el.on_hover((over) => inbox.settled.rests(ask, over)))
          : ends
            ? lowButton(
                `${name}-end`,
                ends,
                t,
                (cx, e) => {
                  if (meant(e, "end")) inbox.pressed(t, cx, first.does);
                },
                false,
                END_PX,
              )
                .children(first.out ? [outArrow(t)] : [])
                .map(tipOn(t, `${name}-end`, first.tip))
            : null;
    const row = h_flex()
      .id(`${name}-row`)
      .px(distance.side)
      .pt(ROW_PAD)
      .pb(open ? 4 : ROW_PAD)
      .gap(distance.icon)
      .items_start()
      .rounded(lookOf(t).corner)
      .when(!off, (el) =>
        el
          .cursor_pointer()
          .map(lights(t, `${name}-row`))
          .on_click((_e, cx) => inbox.pressed(t, cx, (cx) => inbox.openRequest(ask, cx))),
      )
      .child(
        inbox.start(t, name, off ? circle(t) : ticks(t), done || Boolean(check) || ["done", "did"].includes(settled)),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .when(off, (el) => el.text_color(t.muted))
          .child(
            h_flex()
              .items_start()
              .gap(GAP)
              .child(nameWeight(inbox.oneLine(line)).flex_1().min_w(0))
              .when(!off, (el) =>
                el.child(
                  h_flex()
                    .h(LINE_PX)
                    .flex_none()
                    .items_center()
                    .text_color(lookOf(t).faint)
                    .map(inkLast("chevron-down.svg"))
                    .child(foldArrow(t, `${name}-arrow`, open)),
                ),
              ),
          )
          .when(Boolean(rest), (el) =>
            el.child(nameWeight(open ? div().line_height(`${LINE_PX}px`).child(pretty(rest)) : inbox.oneLine(last))),
          )
          .child(
            // Shut, what to do comes before who asked, which its card says.
            inbox.says(t, name, open || off || !says ? owner : { name: "" }, says, room, {
              ends: endsPx,
              end:
                end &&
                end
                  .min_w(quiet ? 0 : endsPx)
                  .mr(quiet ? -8 : 0) // It has no fill, so its words end where the others' fills do.
                  .justify_center()
                  .my((LINE_PX - END_PX) / 2),
            }),
          ),
      );
    const card = () =>
      questionCard(t, {
        ask: { id: null, title: ask.title, options: [] },
        lead: cardIcon(circle(t)),
        owner,
        task: ask.more,
        when: `Since ${day(ask.went, { within: true })}`,
      });
    return open || off ? row : inbox.cards.card(name, t, row, card, { beside: true, lights: `${name}-row` });
  };
  const looks = [ask, inbox.copied, owner, says, ends, room, open, off, done, line, rest, check, isStarted(ask)];
  return v_flex()
    .id(name)
    .flex_none()
    .child(inbox.apart(t, name, head, looks))
    .children(
      inbox.unfolds(t, foldOf(ask.number), open, () => [
        body(inbox, t, ask, open ? presses : pressesOf(inbox, t, ask, owner), open),
      ]),
    );
}
