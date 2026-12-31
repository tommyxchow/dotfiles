// What a push or a pull request CI failed looks like wherever it shows, over failures.js: the line that says who has it, the buttons,
// and the card with why it failed.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { COLUMN, cardHead } from "./agent-card.js";
import { linkTo } from "./activity-view.js";
import { LOW, hung, iconButton, lowButton, solidButton, textButton } from "./buttons.js";
import { CODE_TEXT, codeFont, codeWords } from "./code-font.js";
import { lineCounts } from "./figures.js";
import { goToSession } from "./doc-session.js";
import { dismiss, isAsked, restsOnUndo, startFix, takerOf, undismiss, whatFailed, whoHas, whyOf } from "./failures.js";
import { CARD_ROOM, CardParts, STEP, tooLong } from "./hover-card.js";
import { drawnPx, textPx } from "./lines.js";
import { putOut } from "./motion.js";
import { ICON, TEXT, lookOf, textStyle } from "./look.js";
import { menuTall, openMenu } from "./open-menu.js";
import { openOut } from "./outward.js";
import { selectable } from "./select.js";
import { inProject } from "./projects.js";
import { goingTo, named, namedLines, programAt } from "./session-line.js";
import { bar } from "./skeleton.js";
import { tipOn } from "./tip.js";
import { Waits } from "./waits.js";
import { failSign } from "./notice.js";
import { pretty } from "./pretty.js";
import { called } from "./session-name.js";
import { pullSize } from "./work-rows.js";
import { spaced } from "./spaced.js";

const FIX = "Fix it";
// Shorter than a row, so its fill has the row's highlight around it.
export const FIX_TALL = LOW;
export const fixPx = () => Math.ceil(textPx(FIX, TEXT)) + 22;

const whoIn = (id, { to }, linked) =>
  !to?.address ? [] : [linked ? goingTo(id, to.name, to.address) : { name: to.name, app: programAt(to.address) }];
// "Nobody's on it", then "CI failed on Windows, on main", in the pieces of one line. Who has it leads, since the end is what gets cut.
// `what` is said in place of what failed, where the row's own words are that.
export const failureLine = (t, failure, has = whoHas(failure), what = placed(failure)) => [
  ...(has.failed ? [failSign(t).mr(6)] : []),
  ...named(t, spaced(has.says, what), whoIn("", has, false)).map((el) =>
    has.failed ? el.text_color(t.foreground) : el,
  ),
];
const placed = (failure) => [whatFailed(failure), inProject(failure.repo, true)].filter(Boolean).join(" ");

// Where Fix it sends it, for its tooltip, since that's not the same each time.
const goesTo = (failure, { name, address } = takerOf(failure)) =>
  address ? `Gives it to ${name}, with what failed` : `Starts a session in ${failure.repo} that has what failed`;
// The same in the card, where there's room to say it, unless the words before name who gets it already.
function andFix(failure, has) {
  const to = takerOf(failure);
  return !has.can || has.to
    ? { words: "", to: null }
    : to.address
      ? { words: `. Fix it gives it to ${to.name}.`, to }
      : { words: `. Fix it starts a session in ${failure.repo}.`, to: null };
}
const undoButton = (t, id, failure, low = false) => {
  const back = () => undismiss(failure),
    button = low ? lowButton(`${id}-undo`, "Undo", t, back) : textButton(`${id}-undo`, "Undo", t, back);
  return button.on_hover((over) => restsOnUndo(failure, over));
};
// The one thing to press on a row: Fix it, then Undo for a moment on one you dismissed, or nothing while someone has it.
export function rowButton(t, id, failure, leaving = (_cx) => {}) {
  const has = whoHas(failure);
  if (has.undo) return undoButton(t, id, failure, true);
  return has.can
    ? lowButton(`${id}-fix`, FIX, t, (cx) => {
        leaving(cx);
        startFix(failure, cx);
      }).map(tipOn(t, `${id}-fix`, goesTo(failure)))
    : null;
}
// Dismiss as an icon, for a row whose card can't open, like one in a card.
export const dismissMark = (t, id, failure) =>
  whoHas(failure).undo
    ? null
    : iconButton(`${id}-dismiss`, "mods/tc-docs/x.svg", true, t, (cx) => dismiss(failure, cx), "Dismiss");

// A right click on its row, on any page: where it's read, and Dismiss until it is, and for a pull request's the way to hide its `repo`'s. `leaving` is done before the menu opens.
export const failureMenu =
  (t, failure, leaving = (_cx) => {}, repo = null) =>
  (el) =>
    el.on_mouse_down("right", (e, cx) => {
      cx.stop_propagation();
      leaving(cx);
      putOut(t, cx);
      const stays = Boolean(whoHas(failure).undo);
      openMenu(e.position, repo ? pullSize(repo, stays ? 1 : 2) : { width: 190, height: menuTall(stays ? 1 : 2) }, {
        tab: "failure",
        target: { failure, stays, repo },
      });
    });

// To where it's read: a run of GitHub's, the pull request itself, or the page of another service that checks it.
function runLink(t, id, { url }) {
  const [says, tip] = /\/actions\/runs\//.test(url)
    ? ["CI run", "Open it on GitHub"]
    : /\/pull\/\d+/.test(url)
      ? ["Pull request", "Open it on GitHub"]
      : ["Failed check", "Open its page"];
  return linkTo(t, `${id}-run`, says, tip, (cx) => openOut(url, cx), { out: true }).flex_none();
}

// Under all it says: who has it, and what you can do. `reads` is whether it links to the run, for a place that doesn't do so itself.
export function failureFoot(t, id, failure, { leaving = (_cx) => {}, reads = true } = {}) {
  const has = whoHas(failure),
    go = has.to?.address && has.on,
    { words, to } = andFix(failure, has),
    says = namedLines(t, `${has.says}${words}`, [...whoIn(id, has, true), ...whoIn(id, { to }, false)]);
  const does = has.undo
    ? undoButton(t, id, failure)
    : has.can
      ? solidButton(`${id}-fix`, FIX, t, (cx) => {
          startFix(failure, cx);
          cx.notify();
        }).map(tipOn(t, `${id}-fix`, goesTo(failure)))
      : go
        ? hung(
            textButton(
              `${id}-go`,
              "Go to session",
              t,
              (cx) => {
                leaving(cx);
                goToSession(has.to.address);
              },
              null,
              true,
            ),
          )
        : null;
  const dismissal = textButton(`${id}-dismiss`, "Dismiss", t, (cx) => dismiss(failure, cx), null, true);
  const read = reads && runLink(t, id, failure);
  // Two words and a button are one line.
  if (has.undo) return h_flex().gap(8).items_center().children([says, does, div().flex_1(), read].filter(Boolean));
  return v_flex()
    .gap(8)
    .child(says)
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .children([does, does ? dismissal : hung(dismissal), div().flex_1(), read].filter(Boolean)),
    );
}

// Why it failed, or bars for it while GitHub is asked, as tall as it mostly is: its job and step, and the end of its log.
const asked = new Map(); // By its run, since each place that shows one draws it again.
const LINE = Math.round(TEXT * 1.6),
  LOG_LINE = Math.round(CODE_TEXT * 1.6);
const whyBars = (t, why) =>
  v_flex()
    .gap(STEP)
    .child(
      v_flex()
        .child(bar(t, why?.job ? drawnPx(`${why.job} failed`, TEXT) : 120, TEXT, LINE))
        .child(bar(t, why?.step ? drawnPx(why.step.replace(/^Run /, ""), TEXT) : 210, TEXT, LINE)),
    )
    .child(
      v_flex()
        .px(10)
        .py(8)
        .gap(4)
        .rounded(lookOf(t).corner)
        .bg(t.hover)
        .children(
          [220, 280, 180, 300, 240].map((wide, i) =>
            bar(t, (why?.lines?.[i]?.length ?? 0) * CODE_TEXT * 0.6 || wide, CODE_TEXT, LOG_LINE),
          ),
        ),
    );
function failureSays(t, id, failure) {
  const { url } = failure,
    waits = !whyOf(failure)?.job && !isAsked(failure);
  if (!waits && !asked.has(url)) return whyIt(t, id, failure);
  if (!asked.has(url)) asked.set(url, new Waits());
  const held = asked.get(url).look(waits, t.motion.cx);
  if (!held.wait) {
    asked.delete(url);
    return whyIt(t, id, failure);
  }
  return [
    held.wait.around(
      `${id}-why`,
      v_flex()
        .gap(STEP)
        .children(waits ? [whyBars(t).opacity(0)] : whyIt(t, id, failure)),
      (come) => whyBars(t, come && whyOf(failure)),
    ),
  ];
}
// The job, the step in the terminal's font where it's a command, and the last lines of its log, each of them whole.
function whyIt(t, id, failure) {
  const why = whyOf(failure);
  if (!why?.job) return [div().text_color(t.muted).child(pretty("GitHub doesn't say why. The run may."))];
  const { job, others, lines, more, hidden } = why,
    [, command] = /^Run (.+)$/s.exec(why.step ?? "") ?? [],
    quiet = (words) => div().text_color(t.dim).child(pretty(words));
  return [
    v_flex()
      .child(
        div()
          .map(textStyle.label)
          .child(`${job} ${failure.state === "stopped" ? "was cancelled" : "failed"}`),
      )
      .when(Boolean(why.step), (el) =>
        el.child(
          div()
            .text_color(t.muted)
            .when(Boolean(command), (e) => e.map(codeWords()))
            .child(command ?? pretty(why.step)),
        ),
      )
      .when(others > 0, (el) => el.child(quiet(`and ${others} more ${others === 1 ? "job" : "jobs"} failed`))),
    lines.length > 0 &&
      v_flex()
        .px(10)
        .py(8)
        .gap(4)
        .rounded(lookOf(t).corner)
        .bg(t.hover)
        .map(codeFont())
        .text_size(CODE_TEXT)
        .children([
          ...(more ? [quiet(`${more} ${more === 1 ? "line" : "lines"} before these`)] : []),
          ...lines.map((line, i) => selectable(`${id}-line-${i}`, line)),
        ]),
    hidden && quiet("What it said may have a password in it, so it's only on GitHub."),
  ].filter(Boolean);
}

// The same for an entry of the log, which only names what was pushed.
export const failureStory = (t, id, failure, entry) => [
  div()
    .text_color(t.muted)
    .child(pretty(`What was pushed: ${entry.more.split("\n").slice(0, -1).join(", ")}`)),
  ...failureSays(t, id, failure),
];

const pushedBy = ({ by, from }) =>
  !by.length
    ? ""
    : ` by ${by.length > 2 ? `one of ${by.length} sessions` : by.map((name) => called(name)).join(" or ")}${from.length ? "" : ", which has closed"}`;
// The card on its row. `leaving` is done before a press goes elsewhere.
// `rest` is what else its folder holds, as an agent's card lists its work.
export function failureCard(t, { id, icon, kind = null, title, failure, rest = [] }, leaving) {
  const { number, branch, repo, main, by, from } = failure,
    note = number
      ? [kind, `#${number} in ${repo}`, `on ${branch}`].filter(Boolean).join(", ")
      : `Pushed to ${branch} in ${repo}${pushedBy(failure)}`;
  return new CardParts({
    long: tooLong(title, TEXT, CARD_ROOM - COLUMN),
    top: cardHead(
      t,
      {
        id,
        name: title,
        icon: svg(icon)
          .size(ICON)
          .flex_none()
          .text_color(whoHas(failure).on ? t.muted : t.wrong),
        note,
        who: from.map((address, i) => ({ name: called(by[i]), app: programAt(address) })),
      },
      false,
    ),
    body: [
      ...failureSays(t, `why-${id}`, failure),
      rest.length > 0 &&
        v_flex()
          .gap(2)
          .children(
            rest.map((one) =>
              h_flex()
                .gap(8)
                .text_color(t.muted)
                .child(one.counts ? lineCounts(t, one.counts, TEXT) : "")
                .child(pretty(one.says)),
            ),
          ),
      !main &&
        !number &&
        div().text_color(t.muted).child(pretty("Nothing waits on it: its branch has no pull request.")),
    ]
      .filter(Boolean)
      .map((el) => div().pl(COLUMN).child(el)),
    foot: div()
      .pl(COLUMN)
      .child(failureFoot(t, `do-${id}`, failure, { leaving })),
  });
}
