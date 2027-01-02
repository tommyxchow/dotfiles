// What's in the Kitchen sink, in order. To add a part, give its section a line: a name, then what draws its states as [what it shows, the
// element]. `v` is the part's view (main.js), whose `held` draws one at rest, pointed at and pressed: an id that ends in @over or @down is
// drawn as if the pointer were on it. Its `picks` and `turns` keep what a press changes, which only the made-up Herdr's live page does
// (../tc-live, where `isLive` is true): in a photo it's always what it starts as. `real` is how many of it are drawn at once on my own
// screens, for how long all of them take.
// parts.test.mjs fails for a shared part that isn't here.

import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, ScrollHandle, Textarea, TextareaState } from "gpui-base";
import { setShared, theme } from "herdr";
import { ICONS } from "./sink-icons.js";
import {
  AGENT,
  AGENTS,
  ASK,
  CLAUDE,
  CODEX,
  DECIDED,
  DOC,
  DOCS,
  GIST,
  ITEMS,
  KIND_DOCS,
  LONG,
  NOW,
  OPEN,
  OPENCODE,
  REVIEW,
  SENTENCE,
  SHORT,
  ROW_ENDS,
  STEPS,
  TASK,
  LONG_PARTS,
  PARTS,
  VITALS,
  WRONG,
  ago,
  limitsAt,
  pastAt,
} from "./made-up.js";
import { JOBS } from "./colors.js";
import { SECTIONS as PAGE_SECTIONS } from "./pages.js";
import { SMALL_THINGS } from "./small.js";
import { base, within } from "./sink-world.js";
import { ROOM, placed } from "./zoom.js";
import DocsMod from "./docs/main.js";
import { docChart } from "./docs/doc-chart.js";
import { parseDoc } from "./docs/docs.js";
import { aboutOf } from "./docs/about.js";
import { Clips } from "./docs/clip.js";
import { clipLength } from "./shared/clip-mark.js";
import { playsBig } from "./shared/saved-picture.js";
import { Groups, groupAt, roomOf } from "./docs/groups.js";
import { whatChanged } from "./docs/was.js";
import { goneMarks, gonePart, labelOf, marksIn, notes, notesOf, overMarks, shownAs } from "./docs/was-view.js";
import { Pairs, PlainPairs, divider, pairName, pairRoom } from "./shared/pairs.js";
import { Pictures } from "./docs/pictures.js";
import { HomePage, SECTIONS as ON_HOME } from "./docs/home-page.js";
import { Inbox } from "./side/inbox.js";
import { cardOf, groundUnder } from "./side/hills-strip.js";
import { Usage, inDial } from "./side/usage-foot.js";
import { agents } from "./docs/home-crew.js";
import { needs } from "./docs/home-needs.js";
import { today } from "./docs/home-today.js";
import { shadesOf } from "./docs/home-grid.js";
import { standingRows } from "./docs/home-repos.js";
import { ASK as ASK_PX, HEADLINE, LEAD, SMALL } from "./docs/home-style.js";
import { DOT_PX, HEADING_BOTTOM, LINE_PX, dayHeading, headRoom, heading, railCell } from "./side/parts.js";
import { SECTION_ICONS } from "./side/section-icons.js";
import { dial, meter } from "./side/meters.js";
import { SHIPPED_WIDTH, shippedCard } from "./side/shipped-card.js";
import { ACTIONS, actionWidth, actionButton } from "./shared/actions.js";
import { landing, landingSlot } from "./shared/landing.js";
import { textPx } from "./shared/lines.js";
import { linkTip } from "./shared/link-says.js";
import { credit, joint, kindIcon, linkRow, linkTo, sinceLine, story } from "./shared/activity-view.js";
import { KINDS } from "./shared/activity.js";
import { agentCard, cardMeter, stands } from "./shared/agent-card.js";
import { agentIcon } from "./shared/plays.js";
import { fullBar } from "./shared/full-bar.js";
import { SPENT, spentLine } from "./shared/spent.js";
import { harnessIcon } from "./shared/app-icon.js";
import {
  hung,
  iconButton,
  lowButton,
  sendArrow,
  sendWords,
  shortButton,
  solidButton,
  switcher,
  textButton,
  tickBox,
  toggleButton,
  BUSY,
} from "./shared/buttons.js";
import { CHANGED, changeCard, changedDot, onHeading, railChange } from "./shared/changed.js";
import { cornerDot, quietDot, ringedDot, unreadDot } from "./shared/news-dot.js";
import { LETTER, SMALL_LETTER, letterBox } from "./shared/choice-letter.js";
import { BUBBLE, WORDS, commentBox, commentRow, removedWords } from "./shared/comments.js";
import { answerMark, answersStory, choiceRow } from "./shared/decided-view.js";
import { bothButton, heldTip } from "./shared/deliver.js";
import { dialog, ringed } from "./shared/dialog.js";
import { field, fieldDoor } from "./shared/field.js";
import { FoldField } from "./shared/fold-field.js";
import { figures, lineCounts } from "./shared/figures.js";
import { rolling } from "./shared/rolling.js";
import { bead, shine } from "./shared/finish.js";
import { FLOAT_TALL, findSteps, floatBar, floatCorner, floatRow, floatRule, floatSteps } from "./shared/float-bar.js";
import { clock, compact, count, day, duration, moment, thousands } from "./shared/format.js";
import { gistLines } from "./shared/gist-view.js";
import { NEEDS, WORK, homeData } from "./shared/home-data.js";
import { CARD_ENDS, CARD_ROOM, CARD_SIDE, CardParts, HoverCards } from "./shared/hover-card.js";
import { limitBars } from "./shared/limit-bars.js";
import { answeredCard, cardIcon, cardTop, docCard, questionCard } from "./shared/inbox-cards.js";
import { FOOT_IN, FOOT_OPEN, FOOT_SIDE } from "./shared/folded.js";
import { FRAME, ROUND } from "./shared/frame.js";
import { pageEdge } from "./shared/page-edge.js";
import { at } from "./shared/shapes.js";
import { windowLight } from "./shared/window-light.js";
import {
  ICON,
  LINE_TALL,
  ROW,
  TEXT,
  WORDS_TALL,
  cardWidth,
  isDark,
  lookOf,
  nested,
  raised,
  shortCorner,
  onGround,
  distance,
} from "./shared/look.js";
import { cloudCard, cloudMark } from "./shared/cloud-row.js";
import { CODE_LINE, codeMark, lineShape } from "./shared/soft-marks.js";
import { codeFont } from "./shared/code-font.js";
import { slotsIn } from "./shared/chart-math.js";
import {
  Pointed,
  barRows,
  dayCells,
  dayColumns,
  dayDots,
  dayNames,
  emptyChart,
  hue,
  partNames,
  seriesPlot,
  tickNames,
  usualLine,
  waitingColumns,
} from "./shared/charts.js";
import { taught } from "./shared/lessons.js";
import { pageOf as docOf } from "./shared/markdown.js";
import { runsOn } from "./shared/model-name.js";
import { Menu } from "./shared/menu.js";
import { checkOver, foldArrow, folderIcon, gapArrow, lifted, lit, swap } from "./shared/motion.js";
import { outArrow } from "./shared/outward.js";
import { CHECKOUTS } from "./shared/open-pull.js";
import { Clicks, pageArrow } from "./shared/work-rows.js";
import { failed, notice, quoted, trouble, withSign } from "./shared/notice.js";
import { CodeButtons, SectionLinks, copyButton, drawPiece, pictureBlock } from "./shared/page.js";
import { codeBars, pageBars, rowBars } from "./shared/waits.js";
import { PageBar } from "./shared/page-bar.js";
import { wordsBox } from "./shared/own-words.js";
import { navCorner } from "./shared/nav-button.js";
import { pageColumn, pageLine, pageRow } from "./shared/page-buttons.js";
import { leaveCard, leaveControl, leaveWords } from "./shared/leave.js";
import { PAGES } from "./shared/pages.js";
import { MANY, SETTLED, WAITING, manyRow, pickRow } from "./shared/pick-rows.js";
import { APART, askedLine, cameLine, speaker } from "./shared/two-parts.js";
import { pasted, stepList } from "./shared/request-parts.js";
import { askIn } from "./shared/red-card.js";
import { DONE, WHY } from "./shared/failures.js";
import { dismissMark, failureCard, failureFoot, failureLine, failureStory, rowButton } from "./shared/failure-view.js";
import { tell, tellKept } from "./shared/tell.js";
import { reviewCard } from "./shared/review-card.js";
import { row } from "./shared/row.js";
import { BAR_ROOM, scrollBar, sideThumb, withBar } from "./shared/scroll-bar.js";
import { UNDER } from "./shared/close-check.js";
import { SHADE } from "./shared/open-menu.js";
import { foldedSays } from "./shared/folded-says.js";
import { PIN, trade } from "./shared/row-end.js";
import { copyMark } from "./shared/select.js";
import { sendFailure } from "./shared/send.js";
import { named, namedLines, tipNaming } from "./shared/session-line.js";
import { SessionPicker } from "./shared/session-picker.js";
import { formatShortcut } from "./shared/shortcut.js";
import { PALETTE, markFill } from "./shared/space-colors.js";
import { statusColor } from "./shared/status.js";
import { STATUS_PX, namedSteps, rowEnd, statusWords, stepLine } from "./shared/steps-view.js";
import { TabAsks } from "./shared/tab-asks.js";
import { markedPicture, picture, pinnedPicture, tabMark } from "./shared/tab.js";
import { thumbSize, thumbnail } from "./shared/thumbs.js";
import { tipOn } from "./shared/tip.js";
import { faceOf, pathTip } from "./shared/tip-face.js";
import { CHANGES, pullMark } from "./shared/titles.js";
import { tookLine } from "./shared/took-view.js";
import { WORK_STATES, headColor, rowMark, stateMark, stateName, stepState } from "./shared/work-states.js";
import { pretty } from "./shared/pretty.js";

// How the sidebar's face was and is, as two pictures of the same size.
const WAS_AND_IS = ["needs-dark", "settled-dark"].map((name) => ({
  file: "",
  path: `mods/tc-docs/light-${name}.svg`,
  size: { width: 1600, height: 900 },
}));
// A group's pictures, out of the pictures of the window's light: three wide ones and a tall one.
const SKIES = [
  ["calm-dark", 1600, 900, "The light while nothing needs you"],
  ["settled-dark", 1600, 900, "Just after the last thing was settled"],
  ["needs-dark", 700, 1200, "While something needs you, taller than the others"],
  [
    "needs-light",
    1600,
    900,
    "The same in a light theme, where the color is thinner and the page around it does most of the work",
  ],
];
// What `hc send` says of a session at a permission prompt.
const BLOCKED = { stderr: '{"error":{"kind":"blocked"}}', stdout: "" };
// A push that CI failed, each with a run of its own, since that's what it's known by.
const failureOf = (n, more = {}) => ({
  runs: [`https://github.com/example/shop/actions/runs/${n}`],
  url: `https://github.com/example/shop/actions/runs/${n}`,
  state: "failed",
  title: "Round each line before adding them up",
  branch: "main",
  main: true,
  repo: "shop",
  folder: null,
  number: null,
  where: ["Windows"],
  by: ["round-totals"],
  from: [],
  testing: false,
  ...more,
});
const REASON = {
  job: "test (windows)",
  step: "Run pnpm test",
  others: 1,
  lines: ["src/total.test.js: a total of three lines", "Expected: 24.99", "Received: 25"],
  more: 2,
};
const none = () => {},
  own = (name) => `mods/tc-docs/${name}.svg`,
  FILE = own("file-text");
const words = (says) => div().child(pretty(says)),
  wide = (px, el) => div().w(px).child(el);
// What a card floats on, with the room and the line a hover card has.
// A tooltip as it is over a control and without one, since only one shows at a time.
const LESSON = { title: "Read later", lesson: { name: "parts-lesson", under: "It waits at the end of the list" } };
const face = (t, words, opts) => div().map(faceOf(t, words, opts).boxed(true));
const surface = (t, el, w = cardWidth.card) =>
  v_flex()
    .w(w)
    .px(CARD_SIDE - 1)
    .py(CARD_ENDS)
    .rounded(lookOf(t).box)
    .border_1()
    .border_color(lookOf(t).rim)
    .bg(t.popover)
    .map(raised.menu)
    .line_height(LINE_TALL)
    .child(el instanceof CardParts ? el.whole() : el);
const part = (name, draw, more) => ({ name, draw, ...more });

// ---- colors, type and room

const swatch = (t, [name, job]) =>
  h_flex()
    .w(255)
    .gap(8)
    .items_center()
    .child(
      div()
        .size(28)
        .flex_none()
        .rounded(6)
        .border_1()
        .border_color(lookOf(t).line)
        .bg(t[name] ?? "#ff00ff"),
    )
    .child(
      v_flex()
        .min_w(0)
        .child(
          h_flex()
            .gap(6)
            .child(div().font_medium().child(name))
            .child(
              div()
                .text_color(t.dim)
                .child(t[name] ?? ""),
            ),
        )
        .child(div().text_size(12).text_color(t.muted).child(job)),
    );
// What each is for, in a few words. look.js says the rest, and parts.test.mjs fails for a name with none.
export const DISTANCE_JOBS = {
  set: "buttons that are one set, a name and its line",
  near: "a word and its number, a heading and its rows",
  icon: "an icon and its words",
  ends: "over and under a row of two lines",
  next: "facts on a line, parts of a card",
  side: "a row's side",
  blocks: "blocks with lines of their own",
  box: "the side of a box in a page",
  groups: "groups",
  sections: "over a section of a page",
  page: "the edge of a page",
};
const TOKENS = {
  id: "colors",
  name: "Colors, type and room",
  parts: [
    part("Distances, by the job each does", (t) =>
      Object.entries(distance).map(([name, px]) => [
        `${name}, ${px}: ${DISTANCE_JOBS[name]}`,
        h_flex()
          .h(28)
          .child(div().w(40).h_full().bg(lookOf(t).key))
          .child(div().w(px).h_full().bg(t.unread))
          .child(div().w(40).h_full().bg(lookOf(t).key)),
      ]),
    ),
    ...JOBS.map(([group, colors]) => part(group, (t) => colors.map((color) => ["", swatch(t, color)]))),
    part("The look's own", (t) => {
      const look = lookOf(t);
      return Object.entries({ ...look, ...look.steps })
        .filter(([, value]) => typeof value === "string" && value.startsWith("#"))
        .map(([name, color]) => [name, div().w(74).h(28).rounded(6).border_1().border_color(look.line).bg(color)]);
    }),
    part("Terminal's own", (t) =>
      Array.from({ length: 16 }, (_, i) => [String(i), div().w(54).h(20).rounded(5).bg(t[`ansi${i}`])]),
    ),
    part("Spaces", (t) => PALETTE.map(([color]) => [color, div().size(10).rounded(3).bg(markFill(t, color))])),
    part("Text sizes", () =>
      [
        [HEADLINE, "Home's headline"],
        [ASK_PX, "what a card asks"],
        [LEAD, "under the headline"],
        [WORDS, "a comment"],
        [TEXT, "everything else"],
        [SMALL, "under a chart"],
      ].map(([px, job]) => [`${px}, ${job}`, div().text_size(px).line_height(1.3).child("Invoice 1,204")]),
    ),
    part("Weights", (t) => [
      ["Normal", words("Invoice 1,204")],
      ["Medium", div().font_medium().child("Invoice 1,204")],
      ["Semibold", div().font_semibold().child("Invoice 1,204")],
      ["Quieter", div().text_color(t.muted).child("Invoice 1,204")],
      ["Quietest", div().text_color(t.dim).child("Invoice 1,204")],
      ["Still over a fill", div().text_color(lookOf(t).faint).child("Invoice 1,204")],
    ]),
    part("Corners", (t) => {
      const { corner, box } = lookOf(t);
      return [
        [corner, "a control or a row"],
        [box, "what holds them"],
        [nested(box, 5), "a control 5 inside a box"],
        [shortCorner(t, 24), "a chip or a button 24 tall"],
        [shortCorner(t, 20), "one 20 tall"],
      ].map(([px, job]) => [`${px}, ${job}`, div().w(96).h(44).rounded(px).bg(lookOf(t).key)]);
    }),
    part("How high it stands", (t) =>
      Object.entries(raised).map(([name, lift]) => [
        name,
        div().m(8).w(96).h(44).rounded(lookOf(t).box).bg(t.popover).border_1().border_color(lookOf(t).rim).map(lift),
      ]),
    ),
  ],
};

const ICON_SET = {
  id: "icons",
  name: "Icons",
  parts: [
    ...Object.entries(Object.groupBy(ICONS, (path) => path.split("/")[1])).map(([mod, icons]) =>
      part(mod, (t) =>
        icons.map((path) => [
          path.split("/").pop().replace(".svg", ""),
          h_flex().h(20).items_center().child(svg(path).size(ICON).text_color(t.foreground)),
        ]),
      ),
    ),
    part("Harnesses", (t) =>
      [CLAUDE, CODEX, OPENCODE].flatMap((app) => [
        [app.name, h_flex().children(harnessIcon(t, app.name, app, true))],
        ["Closed", h_flex().children(harnessIcon(t, `${app.name}-shut`, app, false))],
      ]),
    ),
    part("The five pages", (t) => PAGES.map(({ name, icon }) => [name, picture({ icon, tint: true }, t.muted)])),
    part("Kinds of entry", (t) => KINDS.map(({ id, says }) => [says, kindIcon(t, id)])),
    part("Kinds of change", (t) =>
      [...CHANGES.map(({ icon, words }) => [Object.keys(words)[0], icon]), ["None said", pullMark({ title: "" })]].map(
        ([says, icon]) => [says, svg(icon).size(ICON).text_color(t.muted)],
      ),
    ),
  ],
};

// ---- the Inbox, which answers for a made-up session: "a" is picked everywhere, and 8 couldn't be sent

function inboxOf(cx) {
  const inbox = new Inbox(cx, false),
    group = { id: "t1", to: { name: "nav-flicker", address: "t1" }, title: "", asks: [] };
  const why = `Couldn't send to nav-flicker: ${sendFailure(BLOCKED)}. Your answer is still here.`;
  Object.assign(inbox, {
    lead: ICON,
    answers: () => ({ groups: [group], left: [] }),
    owner: () => ({ name: "nav-flicker", address: null, app: CLAUDE, goal: TASK, project: null }),
    linked: (id, { name }) => ({ name, app: CLAUDE, link: { id: `${id}-session`, go: none } }),
  });
  Object.assign(inbox.answering, {
    kept: () => ({ pick: "a" }),
    failure: (_group, { id }) => (id === "8" ? why : null),
  });
  return { inbox, group };
}

// ---- buttons

const BUTTONS = {
  id: "buttons",
  name: "Buttons and links",
  parts: [
    part("Main button", (t, v) => [
      ...v.held((end) => solidButton(`solid${end}`, "Answer", t, none), { key: "solid" }),
      ["Missing", solidButton("solid-missing", "Send", t, none, () => {})],
      ["Sending", solidButton("solid-sending", "Sending…", t, none, BUSY)],
      ["Off, all done", solidButton("solid-off", "Sent", t, none, true)],
    ]),
    part(
      "Main button that sends",
      (t) => [
        ["To a session", solidButton("send", sendWords(t, "nav-flicker", true, CLAUDE), t, none)],
        ["One-color icon", solidButton("send-codex", sendWords(t, "tax", true, OPENCODE), t, none)],
        ["The longest name", solidButton("send-long", sendWords(t, LONG, true, CLAUDE), t, none)],
        ["No icon known", solidButton("send-none", sendWords(t, "nav-flicker"), t, none)],
        ["Off", solidButton("send-off", sendWords(t, "nav-flicker", false, CLAUDE), t, none, true)],
      ],
      { not: { chosen: "it's pressed once" } },
    ),
    part("Main button that ends work", (t, v) => [
      ...v.held((end) => solidButton(`ends${end}`, "Close", t, none, false, true), { key: "ends" }),
      ["Under way", solidButton("ends-off", "Closing…", t, none, BUSY, true)],
    ]),
    part("Plain button", (t, v) => [
      ...v.held((end) => textButton(`text${end}`, "Try again", t, none)),
      ["With an icon", textButton("text-icon", "Reload", t, none, "mods/tc-files/refresh-cw.svg")],
      [
        "Long",
        textButton("text-long", div().max_w(200).truncate().child(LONG), t, none).map(
          tipOn(t, "text-long", LONG, { cut: TEXT }),
        ),
      ],
    ]),
    part("Icon button", (t, v) => [
      ...v.held((end) => iconButton(`icon${end}`, own("copy"), true, t, none, "Copy")),
      ["Off", iconButton("icon-off", own("copy"), false, t, none, "Copy")],
    ]),
    part("HQ's advice", (t) => {
      const line = (id, leave) => {
        const can = leaveWords(leave);
        return leaveControl(t, id, can, div().id(id).truncate().child(`${can.lead} ${can.rest}`), {});
      };
      return [
        ["Working", line("leave-working", { go: true, names: ["Nav"], away: true })],
        ["Blocked", line("leave-blocked", { go: false, names: ["Menu"] })],
        ["All done", line("leave-done", { go: true, names: [] })],
        ["Off", leaveCard(t, "pilot-off", false, null, none)],
        ["On", leaveCard(t, "pilot-on", true, null, none)],
        ["Sending", leaveCard(t, "pilot-sending", false, { busy: true }, none)],
        ["Waiting", leaveCard(t, "pilot-waiting", false, { busy: true, sent: true }, none)],
        ["Failed", leaveCard(t, "pilot-failed", true, { error: "Couldn't send to HQ: the session closed." }, none)],
      ];
    }),
    part("Icon that stays lit", (t, v) => [
      ...v.held((end) =>
        v.turns(`toggle${end}`, false, (on, turn) =>
          toggleButton(`toggle${end}`, own("wrap-text"), on, "Wrap", t, turn),
        ),
      ),
      [
        "On",
        v.turns("toggle-on", true, (on, turn) => toggleButton("toggle-on", own("wrap-text"), on, "Wrap", t, turn)),
      ],
      ["On, pointed at", toggleButton("on@over", own("wrap-text"), true, "Wrap", t, none)],
      ["Nothing to act on", toggleButton("toggle-faded", own("wrap-text"), false, "Wrap", t, none, true)],
    ]),
    part("Arrow that sends", (t, v) => [
      ...v.held((end) => sendArrow(t, `arrow${end}`, none, { tip: "Send to HQ" })),
      ["Off", sendArrow(t, "arrow-off", none, { off: true, tip: "Nothing to send yet" })],
    ]),
    part("Button with words in a row, 24 tall", (t, v) => [
      ...v.held((end) => lowButton(`low${end}`, "Fix it", t, none)),
      ["Quiet", lowButton("low-quiet", "Undo", t, none, true)],
    ]),
    part("Quiet button", (t, v) => [
      ...v.held((end) => textButton(`quiet${end}`, "Mark as done", t, none, null, true)),
      ["With an icon", textButton("quiet-icon", "Comment", t, none, BUBBLE, true)],
      ["Hung on a list's edge", hung(textButton("quiet-hung", "Show 4 more", t, none, null, true))],
    ]),
    part("Short button, in a line of words", (t, v) => [
      ...v.held((end) => shortButton(t, `short${end}`, 20, { pad: 6 }).child("End all 4")),
      [
        "Pressed once",
        shortButton(t, "short-armed", 20, { pad: 6, color: t.error_words }).child("Press again to end 4"),
      ],
      ...v
        .held((end) => shortButton(t, `short-icon${end}`, 20).child(svg(own("x")).size(12)))
        .map(([says, el]) => [`An icon, ${says.toLowerCase()}`, el]),
      ["24 tall", shortButton(t, "short-24@over", 24).child(svg(own("pin")).size(ICON))],
    ]),
    part("Box to tick", (t, v) => {
      // What it's in takes the press.
      const box = (id, start) =>
        v.turns(id, start, (on, turn) =>
          div()
            .id(`${id}-press`)
            .on_click((_e, cx) => turn(cx))
            .map(tipOn(t, `${id}-press`, on ? "Untick it" : "Tick it"))
            .child(tickBox(t, id, on)),
        );
      return [
        ["Empty", box("tick-off", false)],
        ["On, ticked", box("tick-on", true)],
      ];
    }),
    part("Only button of a box", (t, v) =>
      v.held((end) => textButton(`filled${end}`, "Copy", t, none, null, false, true)),
    ),
    part("Main button of a card", (t, v) => [
      ...v.held((end) => actionButton(t, `act${end}`, "answer", none), { key: "act", w: actionWidth() }),
      ...Object.keys(ACTIONS).map((kind) => [FOR[kind], actionButton(t, `act-${kind}`, kind, none)]),
      ["To a session", actionButton(t, "act-to", "session", none, { to: { name: "nav-flicker", app: CLAUDE } })],
      [
        "The longest name",
        actionButton(t, "session-long", "session", none, { to: { name: LONG, app: CLAUDE }, room: 240 }),
      ],
      ["Under another", actionButton(t, "act-quiet", "session", none, { quiet: true })],
      ["Just pressed", actionButton(t, "act-now", "copy", none, { now: "Copied" })],
    ]),
    part("Switch of a few", (t, v) => [
      [
        "Two, the first picked",
        switcher(
          "two",
          [
            { id: "a", label: "Cards" },
            { id: "b", label: "Steps" },
          ],
          ...v.picks("two", "a", t),
        ),
      ],
      [
        "Three, one pointed at",
        switcher(
          "three",
          [
            { id: "a", label: "Branch" },
            { id: "b@over", label: "Uncommitted" },
            { id: "c", label: "Last commit" },
          ],
          ...v.picks("three", "c", t),
        ),
      ],
      [
        "Three, one pressed",
        switcher(
          "pressed",
          [
            { id: "a", label: "Branch" },
            { id: "b@down", label: "Uncommitted" },
            { id: "c", label: "Last commit" },
          ],
          ...v.picks("pressed", "c", t),
        ),
      ],
      [
        "Icons",
        switcher(
          "icons",
          [
            { id: "a", label: "", icon: own("list"), tip: "List" },
            { id: "b", label: "", icon: FILE, tip: "Reader" },
          ],
          ...v.picks("icons", "b", t),
        ),
      ],
      [
        "Sharing a width, the keys on the second and the last one off",
        switcher(
          "shares",
          ["app-window", "panel-bottom", "panel-right"].map((name, i) => ({
            id: name,
            label: "",
            icon: own(name),
            tip: ["In its own tab", "Below", "This space has nothing to put it next to"][i],
            off: i === 2,
          })),
          ...v.picks("shares", "app-window", t),
          { wide: 234, aimed: "panel-bottom" },
        ),
      ],
    ]),
    part("Copy, and arrows", (t) => [
      ["Copy", copyButton(t, "copy", { on: true, done: false, click: none }, "Copy")],
      ["Copy, pointed at", copyButton(t, "copy@over", { on: true, done: false, click: none }, "Copy")],
      ["Copied", copyButton(t, "copied", { on: true, done: true, click: none }, "Copy")],
      ["In a card", h_flex().children(copyMark(t, "mark", "words"))],
      ["Check over an icon", checkOver(t, "over", FILE, true)],
      ["Shut", foldArrow(t, "shut", false)],
      ["Open", foldArrow(t, "open", true)],
      ["Lines hidden", gapArrow(t, "gap", false)],
      ["Lines shown", gapArrow(t, "gap-open", true)],
      ["Folder shut", folderIcon(t, "folder", false)],
      ["Folder open", folderIcon(t, "folder-open", true)],
      ["Mark as done", swap(t, "swap", false, own("check"), own("undo"))],
      ["Undo", swap(t, "swapped", true, own("check"), own("undo"))],
    ]),
    part("Link", (t, v) => [
      ...v.held((end) => linkTo(t, `link${end}`, "7f417ed", "Open the commit", none)),
      [
        "Several",
        linkRow(linkTo(t, "row-report", "Report", "", none), {
          stays: ["Session", "Reply"].map((says) => linkTo(t, `row-${says}`, says, "", none)),
          leaves: [linkTo(t, "row-commit", "7f417ed", "", none, { quiet: true, out: true })],
        })[0],
      ],
      [
        "One too long",
        div()
          .max_w(200)
          .child(linkTo(t, "link-long", SENTENCE, "Open the report", none)),
      ],
      ["Leaves the app", linkTo(t, "leaves", "CI run", "", none, { out: true })],
      ["The arrow alone", outArrow(t)],
    ]),
    part("Over a draft", (t) => [["", bothButton(t, "both", "t9", 0)]]),
    part("A card that lifts", (t, v) =>
      ["", "@over"].map((end) => {
        if (end) v.motion.over.add(`lifts${end}-lift`);
        const card = div().w(230).p(12).rounded(lookOf(t).box).bg(lookOf(t).card).child("Opens as you press it");
        return [end ? "Pointed at" : "Resting", lifted(t, `lifts${end}`, card, none)];
      }),
    ),
  ],
};

// ---- what you type in, and what floats

const FLOATS = {
  id: "fields",
  name: "Fields, menus and what floats",
  parts: [
    part(
      "Text box",
      (t, v) => {
        const box = (name) => v.made[name],
          el = (id, input, on, more) => wide(230, field(t, id, input, on, more));
        return [
          ["Empty", el("f1", box("empty"), false)],
          ["Pointed at", el("f2@over", box("over"), false)],
          ["Has the keyboard", el("f3", box("focus"), true)],
          ["Typed, one found", el("f4", box("typed"), true, { note: "1 of 12", clear: none })],
          ["Long", el("f6", box("long"), false, { clear: none })],
          [
            "A door to the search",
            wide(380, fieldDoor(t, "f11", "Search requests, docs and agents", "Ctrl ⇧ P", none)),
          ],
          ["A door, short of room", wide(150, fieldDoor(t, "f12", "Search", "", none))],
          ["For a name", el("f7", box("name"), false, { search: false })],
          ...[
            ["Folded", "f8", "folded", false, ""],
            ["Folded, pressed", "f9", "pressed", true, ""],
            ["Folded, with words in it", "f10", "kept", false, "invoice"],
          ].map(([says, id, input, focused, words]) => [
            says,
            wide(
              210,
              h_flex()
                .justify_end()
                .child(
                  new FoldField(box(input)).draw(t, id, {
                    wide: 210,
                    focused,
                    words,
                    tip: "Search docs",
                    note: words && "12",
                    clear: words ? none : undefined,
                  }),
                ),
            ),
          ]),
        ];
      },
      {
        make: () => {
          const box = (value) => InputState.new({ placeholder: "Search docs", ...(value && { value }) });
          return {
            empty: box(),
            over: box(),
            focus: box(),
            typed: box("invoice"),
            long: box(`${LONG} ${LONG}`),
            name: box("nav-flicker"),
            folded: box(),
            pressed: box(),
            kept: box("invoice"),
          };
        },
      },
    ),
    part(
      "Box for your own words",
      (t, v) =>
        [
          ["Under choices", "own1", {}],
          ["Pointed at", "own2@over", {}],
          ["Under what's picked", "own3", { answer: { pick: "a", note: "" } }],
          ["With no choices", "own4", { hasChoices: false }],
          ["Send pressed with nothing picked, so it couldn't go", "own9", { lacks: true }],
          ["Under a request's buttons", "own7", { hint: "Add a note" }],
          [
            "Its words, with the box in another",
            "own8",
            { own: null, opens: none, answer: { note: "Only the first" } },
          ],
          ["Typing on a pick", "own5", { answer: { pick: "a" }, own: { input: v.made.typing, focused: true } }],
          [
            "Long, with its Send",
            "own6",
            { end: solidButton("own-end", "Send", t, none), own: { input: v.made.long } },
          ],
        ].map(([says, id, { own = { input: v.made[id] }, ...given }]) => [
          says,
          wide(
            376,
            wordsBox(t, id, own, {
              answer: {},
              hasChoices: true,
              padX: 10,
              padY: 8,
              gap: 10,
              line: 20,
              mark: 20,
              redraw: none,
              ...given,
            }),
          ),
        ]),
      {
        make: () => {
          const box = (value) => TextareaState.new({ value: value ?? "" });
          return {
            own1: box(),
            "own2@over": box(),
            own3: box(),
            own4: box(),
            own7: box(),
            own9: box(),
            typing: box("But only for new ones"),
            long: box(`${LONG} ${LONG}`),
          };
        },
      },
    ),
    part(
      "Box for a comment",
      (t, v) => {
        const box = (id, input, on) =>
          commentBox(div().id(id).relative().w(300).p(10), t, on).child(
            Textarea.new(input).w_full().text_size(WORDS).text_color(t.foreground),
          );
        return [
          ["Empty", box("c1", v.made.empty, false)],
          ["Has the keyboard", box("c2", v.made.written, true)],
        ];
      },
      {
        make: () => ({
          empty: TextareaState.new({ placeholder: "Add a comment" }),
          written: TextareaState.new({ value: "Which one do old ones keep?" }),
        }),
      },
    ),
    part("Comment", (t) => [
      [
        "One you wrote",
        commentRow(h_flex(), BUBBLE, t.foreground)
          .w(340)
          .child(div().flex_1().min_w(0).text_color(t.foreground).child(pretty(SENTENCE))),
      ],
      [
        "Removed",
        commentRow(h_flex(), BUBBLE, t.dim)
          .id("removed")
          .w(340)
          .map(tipOn(t, "removed", removedWords(SENTENCE), { cut: WORDS }))
          .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(removedWords(SENTENCE))),
      ],
    ]),
    part(
      "Menu",
      (t, v) => {
        const lead = () => svg(FILE).size(ICON),
          rows = () => [
            { id: "m1", label: "Open in a tab", lead: lead(), action: none, title: "This doc" },
            { id: "m2", label: LONG, note: "from a session far away", checked: true, lead: lead(), action: none },
            { id: "m3", label: "Mark all read", count: "12", action: none, line: true },
            { id: "m4", label: "Lines are as wide as the page" } /* A row that only says something. */,
            v.turns("m5", true, (on, turn) => ({ id: "m5", label: "Full width", on, action: turn })),
            v.turns("m6", false, (on, turn) => ({ id: "m6", label: "Wrap lines", on, action: turn, line: true })),
            {
              id: "m7",
              label: "Side",
              title: "Page position",
              choices: [
                ["app-window", "In its own tab"],
                ["panel-bottom", "Below"],
                ["panel-right", "To the right"],
              ].map(([id, tip]) => ({ id, label: "", icon: own(id), tip })),
              picked: v.picks("m7", "app-window", t)[0],
              pick: v.picks("m7", "app-window", t)[2],
            },
          ],
          { button, icon, open } = v.made;
        Object.assign(open, { at: 1, rowId: "m2" }); // The menu keeps its place by the row's name.
        return [
          ["Its button", button.render(t, "View", rows(), { width: 240 })],
          ["Its icon button", icon.render(t, svg(own("wrap-text")).size(ICON), rows(), { width: 240, icon: true })],
          ["Open, a long row pointed at", open.list(t, rows(), 260)],
        ];
      },
      {
        make: (cx) => ({
          button: new Menu("menu", cx),
          icon: new Menu("menu-icon", cx),
          open: new Menu("menu-open", cx),
        }),
      },
    ),
    part("Tooltip", (t, v) => {
      // Held up, since one opens only for a real pointer.
      const { tips } = v.motion;
      tips.on = tips.want = "tip";
      tips.up = tips.warm = true;
      tips.over.set("tip", { x: 200, y: 200, width: 150, height: 28 });
      return [
        [
          "",
          h_flex()
            .id("tip")
            .h(34)
            .items_center()
            .text_color(t.muted)
            .map(tipOn(t, "tip", "Copy a link to this section", { below: true }))
            .child("Pointed at: a few words"),
        ],
        ["", div().h(76)],
      ];
    }),
    part("Tooltip, a few words", (t) => [
      ["An icon's name", face(t, "Split right")],
      ["With its keys", face(t, { title: "Search or run", keys: ["Ctrl", "⇧", "P"] })],
      ["Who gets it", face(t, `Sends 41a 42b to ${LONG}`, tipNaming(t, [{ name: LONG, app: CLAUDE }]))],
      [
        "With counts",
        face(t, {
          title: "Not committed yet",
          ends: [
            { text: "+1,204", color: t.added_words },
            { text: "−40", color: t.removed },
          ],
        }),
      ],
      ["A status", face(t, { title: "CI passed on the last push", icon: "mods/tc-docs/check.svg", color: t.finished })],
    ]),
    part("Tooltip, a line and why", (t) => [
      ["What a press does", face(t, { title: "Mark as read", under: "Changed since you read it" })],
      ["What it waits for", face(t, { title: `Waits for ${LONG} to be free`, under: heldTip() })],
      [
        "What's in the way",
        face(t, {
          title: "Can't show this plan",
          icon: "mods/tc-side/triangle-alert.svg",
          color: t.needs,
          under: "No such file. This session named it as its plan.",
        }),
      ],
      [
        "An animal on the hills",
        face(
          t,
          cardOf(t, {
            address: "hills",
            name: "Nav flicker",
            animal: "wolf",
            state: "blocked",
            since: NOW,
            steps: STEPS[1][1],
            making: "Stop the nav flicker on sign-in",
            asks: "Push it to main?",
          }),
        ),
      ],
      ["What it teaches", face(t, taught(LESSON, true))],
      ["Once learned", face(t, taught(LESSON, false))],
    ]),
    part("Tooltip, a link", (t) => {
      const says = (link, how) => face(t, linkTip(t, link, "C:/docs/one/plan.md", how)),
        page = { title: "One", blocks: [{ kind: "h2", text: "Pressing" }] };
      return [
        ["A web page, before its title comes", says("https://nodejs.org/api/http.html")],
        [
          "And after",
          face(t, {
            title: "HTTP | Node.js Documentation",
            icon: "mods/tc-side/globe.svg",
            color: t.muted,
            under: "nodejs.org",
          }),
        ],
        ["A pull request", says("https://github.com/me/shop/pull/12")],
        ["A file on GitHub", says("https://github.com/me/shop/blob/main/src/nav.js#L7")],
        ["A place on this page", says("#pressing", { page })],
        ["A mail address", says("mailto:someone@example.com")],
      ];
    }),
    part("Tooltip, in full", (t) => [
      ["A name", face(t, SENTENCE)],
      ["A file", face(t, pathTip("herdr-app/mods/tc-changes/reader-view.test.mjs"))],
      ["A file that moved", face(t, pathTip("shared/tip-face.js", "shared/tip.js"))],
      ["A command", face(t, { code: "git log --oneline --decorate -- herdr-app/shared/tip.js" })],
      ["A moment", face(t, { title: "8 minutes ago", under: moment(NOW) })],
      [
        "Numbers, over a card",
        surface(
          t,
          h_flex().child(
            face(t, {
              title: "Today, 1pm to 2pm",
              rows: [
                { label: "Used", value: "$1.71" },
                { label: "Of that, by its helpers", value: "$0.94" },
                { label: "Most in 1 hour", value: "$114.08" },
              ],
            }),
          ),
          300,
        ),
      ],
      [
        "Numbers of two kinds",
        face(t, {
          title: "Not a bill",
          under: "What this session would cost at API prices",
          rows: [
            { label: "Today", value: "$1.20 of $4.50" },
            { label: "Time at work", value: "3h 20m" },
          ],
        }),
      ],
      [
        "Facts",
        face(t, {
          title: "Pull request #12",
          rows: [
            { label: "Review", value: "approved", color: t.finished_words, icon: "mods/tc-side/check-bold.svg" },
            { label: "CI", value: "failed", color: t.wrong, icon: "mods/tc-side/circle-x.svg" },
          ],
        }),
      ],
    ]),
    part(
      "Dialog",
      (t, v) => [
        [
          "In the middle of the window",
          div()
            .relative()
            .w(400 + SHADE.left + SHADE.right) // As wide as its overlay, which has room for its shadow.
            .ml(-SHADE.left) // That room goes over what's beside it, as in the window, or the two stood in a hole.
            .mr(-SHADE.right)
            .mt(-SHADE.bottom) // It has as much over it as under it.
            .mb(-SHADE.bottom)
            .child(
              dialog(t, {
                title: "Close nav-flicker?",
                shown: true,
                handle: v.made,
                keys: () => false,
                body: [div().mt(6).text_color(t.muted).child(pretty("It's still working, and closing it ends that."))],
                buttons: [
                  ringed(t, true, textButton("ask-cancel", "Cancel", t, none)),
                  ringed(t, false, solidButton("ask-close", "Close", t, none, false, true)),
                ],
              }),
            ),
        ],
        [
          "Under a ×, with a long name",
          div()
            .relative()
            .w(UNDER.width + SHADE.left + SHADE.right)
            .ml(-SHADE.left)
            .mr(-SHADE.right)
            .mt(-SHADE.top)
            .mb(-SHADE.bottom)
            .child(
              dialog(t, {
                title: "Close tab “Check that the stock is right before checkout”?",
                shown: true,
                handle: v.made,
                keys: () => false,
                under: { shade: SHADE, pad: UNDER.pad },
                body: [div().mt(4).text_color(t.error_words).child("Commits not pushed.")],
                buttons: [
                  ringed(t, true, textButton("ask-under-cancel", "Cancel", t, none)),
                  ringed(t, false, solidButton("ask-under-close", "Close", t, none, false, true)),
                ],
              }),
            ),
        ],
      ],
      { make: (cx) => cx.focus_handle() },
    ),
    part(
      "Scroll bar",
      (t, v) => {
        const list = (id, tall, end) =>
          div()
            .relative()
            .w(230)
            .h(tall)
            .child(
              v_flex()
                .id(id)
                .size_full()
                .overflow_y_scroll()
                .track_scroll(v.made[id])
                .children(
                  ["Home", "Agents", "Docs", "Activity", "Files", "Changes"].map((name) =>
                    row(t).id(`${id}-${name}`).child(name),
                  ),
                ),
            )
            .children(scrollBar(t, id, v.made[id], end));
        return [
          ["More below", list("scrolls", 4 * ROW, { stays: true })],
          ["In what floats, where it fades", list("fades", 4 * ROW, { stays: true, fades: t.background })],
          ["Nothing more", list("fits", 6 * ROW, { stays: true })],
          [
            "More to the right",
            withBar(
              t,
              "across",
              h_flex()
                .id("across")
                .w_full()
                .overflow_scroll()
                .pb(BAR_ROOM)
                .children(
                  ["Home", "Agents", "Docs", "Activity", "Files", "Changes"].map((name) =>
                    div().w(80).flex_none().child(name),
                  ),
                ),
              div().relative().w(230),
              { sideways: true, scroll: v.made.across },
            ),
          ],
          // While one is dragged its cursor covers the whole window, so a live page would take no more presses.
          ...(v.isLive ? [false] : [false, true]).map((held) => [
            held ? "Dragging under the tabs" : "Under the tabs",
            div()
              .relative()
              .w(230)
              .h(BAR_ROOM)
              .child(sideThumb(t, `tabs-${held}`, held ? 100 : 0, 130, held, none)),
          ]),
        ];
      },
      {
        make: () => ({
          scrolls: ScrollHandle.new(),
          fades: ScrollHandle.new(),
          fits: ScrollHandle.new(),
          across: ScrollHandle.new(),
        }),
        not: {
          over: "Herdr widens it under a real pointer",
          down: "it's as wide while it's dragged as pointed at",
          chosen: "nothing picks it",
          off: "a list that fits has none",
        },
      },
    ),
    part("Floating bar", (t) => {
      const step = (id, icon) => iconButton(id, own(icon), true, t, none, "Next", floatCorner(t)),
        bar = (id, rows, tall = FLOAT_TALL + 32) =>
          div()
            .relative()
            .w(420)
            .h(tall)
            .child(floatBar(t, id, rows));
      return [
        [
          "Changes in a doc",
          bar("bar-changes", [
            floatSteps(
              t,
              words("2 of 12 changes"),
              Math.ceil(textPx("2 of 12 changes", TEXT)),
              step("b1", "chevron-up"),
              step("b2", "chevron-down"),
            ),
          ]),
        ],
        [
          "Answers",
          bar("bar-answers", [
            floatRow()
              .child(div().px(8).font_medium().child("2 of 4 answered"))
              .child(
                solidButton("b4", sendWords(t, "nav-flicker", true, CLAUDE), t, none, false, false, floatCorner(t)),
              ),
          ]),
        ],
        [
          "Changes over a longer row",
          bar(
            "bar-both",
            [
              floatSteps(
                t,
                words("1 change since 12:25am"),
                150,
                step("b8", "chevron-up"),
                step("b9", "chevron-down"),
              ).w_full(),
              floatRule(t, true),
              h_flex()
                .h(28)
                .items_center()
                .px(8)
                .whitespace_nowrap()
                .child("All sent to nav-flicker at 12:29am. No other doc needs you."),
            ],
            FLOAT_TALL + 80,
          ),
        ],
        [
          "Find, nothing found",
          bar("bar-find", [
            findSteps(
              t,
              { typed: true, at: 0, count: 0 },
              step("b5", "chevron-up"),
              step("b6", "chevron-down"),
              step("b7", "x"),
            ),
          ]),
        ],
      ];
    }),
    part(
      "Hover card",
      (t, v) => [
        [
          "Pointed at, open under its row",
          v.made.card(
            "hovered",
            t,
            h_flex().id("hovered").h(28).child("A row"),
            () => div().child("What the row has no room for."),
            { below: true },
          ),
        ],
        ["", div().h(110)],
      ],
      { make: () => Object.assign(new HoverCards(), { on: "hovered", warm: true, up: true }) },
    ),
    part(
      "Hover card of a row in a card",
      (t, v) => [
        [
          "The list is a card itself, and stays up beside the row's",
          v.made.outer.list("cell", h_flex().id("cell").h(28).child("A cell"), "top_left", () =>
            v_flex()
              .ml(60)
              .w(200)
              .p(12)
              .rounded(lookOf(t).box)
              .border_1()
              .border_color(lookOf(t).rim)
              .bg(t.popover)
              .map(raised.menu)
              .child(
                v.made.inner.card(
                  "in-list",
                  t,
                  h_flex().id("in-list").h(28).child("A row"),
                  () => div().child("What the row has no room for."),
                  { beside: true },
                ),
              ),
          ),
        ],
        ["", div().h(110)],
      ],
      {
        make: () => {
          const outer = Object.assign(new HoverCards(), { on: "cell", warm: true, up: true }),
            inner = new HoverCards();
          inner.standIn(outer);
          return { outer, inner: Object.assign(inner, { on: "in-list", warm: true, up: true }) };
        },
      },
    ),
  ],
};

// ---- rows, marks and numbers

const ROWS = {
  id: "rows",
  name: "Rows, marks and numbers",
  parts: [
    part("Pull request", (t) => {
      tellKept(CHECKOUTS, { "github.com/ada/shop": { folder: "/code/shop", on: null } });
      return ["shop", "another", "failed"].map((repo) => {
        const clicks = new Clicks();
        const pull = { ...REVIEW, id: `review-${repo}`, url: `https://github.com/ada/${repo}/pull/${REVIEW.number}` };
        if (repo === "failed") clicks.last = { id: pull.id, words: "Couldn't open it" };
        return [
          repo === "shop"
            ? "Open in Changes, with an arrow to GitHub"
            : repo === "failed"
              ? "Couldn't open GitHub"
              : "GitHub without a checkout",
          row(t, repo === "shop")
            .id(pull.id)
            .w(260)
            .on_click((_e, cx) => clicks.press(pull, cx, none))
            .child(
              div()
                .flex_1()
                .truncate()
                .child(clicks.says(pull.id) ?? pull.name),
            )
            .child(pageArrow(t, pull)),
        ];
      });
    }),
    part("Row of a list", (t, v) => {
      const one = (end, on, says = "nav-flicker") =>
        row(t, on)
          .id(`row-${end || "rest"}${on ? "on" : ""}${end}`)
          .w(240)
          .child(svg(FILE).size(ICON).flex_none().text_color(t.muted))
          .child(div().flex_1().min_w(0).truncate().child(says))
          .child(div().flex_none().text_color(t.dim).child(clock(NOW)))
          .map(tipOn(t, `row-${end}${on ? "on" : ""}-name`, says, { cut: TEXT }));
      return [
        ...v.held((end) => one(end, false)),
        ["Selected", one("", true)],
        ["Selected, pointed at", one("@over", true)],
        ["Long", one("-long", false, LONG)],
      ];
    }),
    part("The end of a row", (t, v) => {
      const one = (end, icon, rest, more) => {
        const id = `end-${icon}${end}`;
        return lit(t, id, h_flex())
          .w(240)
          .h(30)
          .px(8)
          .gap(8)
          .items_center()
          .child(div().flex_1().min_w(0).truncate().child("nav-flicker"))
          .child(
            trade(t, id, rest && div().h(18).line_height("18px").text_color(t.dim).child(rest), {
              id: `${id}-does`,
              icon: own(icon),
              tip: PIN,
              line: 18,
              does: none,
              ...more,
            }),
          );
      };
      return [
        ...v.held((end) => one(end, "x", clock(NOW))),
        ["With nothing there at rest", one("", "pin", null)],
        ["With nothing there, pointed at", one("@over", "pin", null)],
        ["Kept there", one("", "check", clock(NOW), { keeps: true })],
      ];
    }),
    part("Heading in the sidebar", (t) => {
      const at = (id, more) =>
        wide(268, heading(t, id, "Agents", { count: 12, closed: false, onClick: none, ...more }));
      return [
        ["Open", at("h1")],
        ["Shut", at("h2", { closed: true })],
        ["Something needs you", at("h3", { dot: true, color: t.needs_words })],
        [
          "Of a day",
          wide(268, dayHeading(t, "h4", "Decided", { count: 22, width: 268, closed: false, onClick: none, all: none })),
        ],
        ...["blocked", "wrong", "working", "done", "idle"].map((state) => [
          `Of a group, ${stateName(state)}`,
          h_flex().h(ROW).items_center().px(8).font_medium().text_color(headColor(t, state)).child(stateName(state)),
        ]),
      ];
    }),
    part("Folded section, with what it's worth opening for", (t) => {
      const at = (id, title, count, rows, more = {}, wide_ = 268) =>
        wide(
          wide_,
          heading(t, `folded-${id}`, title, {
            count,
            closed: true,
            onClick: none,
            ...more,
            says: foldedSays(t, `folded-${id}`, () => rows, {
              open: false,
              room: headRoom(wide_ + 16, title, count, more.dot ? DOT_PX : 0),
              dot: !more.dot,
            }),
          }),
        );
      const crew = (many) =>
        Array.from({ length: many }, (_, i) => ({ moves: true, who: { program: CLAUDE, address: `crew-${i}` } }));
      return [
        ["Who's at work", at("a", "Working", 3, crew(3))],
        ["More than fit", at("b", "Working", 14, crew(14), {}, 200)],
        ["Something needs you", at("c", "Cloud", 2, [{ says: "Tax rules", needs: true }], { dot: true })],
        ["The heading has no dot", at("d", "Spaces", 3, [{ says: "billing", needs: true }])],
        [
          "It failed",
          at("e", "Your PRs", 2, [
            { says: "Round the totals", wrong: true, icon: { path: "mods/tc-side/circle-x.svg", color: t.wrong } },
          ]),
        ],
        ["The newest", at("f", "To review", 3, [{ says: "Sort by date" }])],
        ["A long name", at("g", "Finished", 5, [{ says: LONG }])],
        ["No room left", at("h", "Finished", 5, [{ says: LONG }], {}, 130)],
        ["Nothing worth saying", at("i", "To review", 1, [])],
      ];
    }),
    part("Folded sidebar", (t, v) => {
      v.motion.over.add("page-agents-lift");
      return [
        ["A session", railCell(t, "rail", "nav-flicker", svg(FILE).size(ICON).text_color(t.muted))],
        ["Its pages, Agents pointed at", v_flex().children(pageColumn(t))],
      ];
    }),
    part("The pages' row", (t, v) => {
      v.motion.over.add("page-home-lift");
      const alone = Object.assign(Object.create(t), { motion: undefined }); // Two rows of one view would share how far their names have come.
      return [
        ["430 pixels wide", h_flex().w(430).h(46).pt(6).pl(9).child(pageRow(alone, 430))],
        ["268 pixels wide", h_flex().w(268).h(46).pt(6).pl(9).child(pageRow(alone, 268))],
        ["Over a page, with no sidebar", h_flex().relative().w(268).h(46).pt(6).pl(9).child(pageLine(alone, 268))],
      ];
    }),
    part(
      "The row over a page",
      (t, v) => {
        const doc = (key, title, more) => ({ key, title, name: title, on: false, asks: false, ...more }),
          open = [
            doc("a", "Which date goes on an invoice", { on: true, asks: true, questions: [], ask: "" }),
            doc("b", "Words for the banner", { asks: true, questions: [], ask: "" }),
            doc("c", TASK),
          ],
          kept = [doc("b", TASK, { kept: true }), doc("a", "Which date goes on an invoice", { on: true })],
          held = [doc("a", "Words for the banner", { on: true, kept: true }), doc("b", TASK, { unsent: true })],
          many = [TASK, "Tax rules", "Tea shop hours", "Budget", "Sky"].map((title, i) =>
            doc(`p${i}`, title, { kept: true, on: i === 1, news: i === 2, asks: i === 0, unsent: i === 4 }),
          ),
          tools = { find: false, contents: false, beside: false, wide: false, font: null },
          pile = {
            rows: open.slice(0, 2).map(({ key, title, on }) => ({ key, title, name: LONG, why: "2 questions", on })),
            unread: 4,
            next: { title: open[1].title },
          },
          own = (page, more) => ({ page, back: true, toList: true, forward: false, docs: [], tools: null, ...more });
        return [
          [
            "A doc, with others open",
            1040,
            v.made[0],
            own("docs", { docs: open, tools, pile, front: "All docs", forward: true, today: { phase: "day" } }),
          ],
          [
            "In half a window",
            640,
            v.made[1],
            own("docs", { docs: open, tools, pile, today: { phase: "morning", news: true } }),
          ],
          [
            "In a very narrow pane",
            330,
            v.made[7],
            own("docs", { docs: open, tools: { ...tools, contents: null }, today: { phase: "day" } }),
          ],
          ["Nothing to go back to, and no doc", 420, v.made[2], own("home", { back: false })],
          ["Beside a pinned one", 640, v.made[3], own("docs", { docs: kept, tools })],
          ["On a pinned one, beside a comment not sent", 640, v.made[4], own("docs", { docs: held, tools })],
          ["Five pinned, on the second", 640, v.made[6], own("docs", { docs: [...many, open[2]], tools })],
          ["On Today at night", 420, v.made[5], own("docs", { tools, today: { phase: "night", on: true } })],
        ].map(([says, w, bar, what]) => {
          bar.width = w;
          return [
            says,
            () =>
              div()
                .w(w)
                .h(34)
                .child(bar.draw(t, { pane: "parts", tab: "parts" }, what, v.motion.cx)),
          ];
        });
      },
      {
        make: (cx) => [1, 2, 3, 4, 5, 6, 7, 8].map(() => new PageBar(cx)),
        not: { over: "its buttons are the ones above", down: "its buttons are the ones above" },
      },
    ),
    part(
      "Questions under a tab",
      (t, v) => {
        const row = ({ options, ...ask }) => ({ id: `ask-${ask.id}`, ask: { ...ask, options }, action: none }),
          all = [ASK, { ...SHORT, id: "8" }].map(row);
        v.made.at = 1;
        return [["Two, the keys on the second", surface(t, v.made.drawn(t, { rows: all }, all))]];
      },
      { make: (cx) => new TabAsks(cx), not: { over: "a row the keys are on looks the same" } },
    ),
    part(
      "Which session a panel shows",
      (t, v) => {
        const at = (address, name, status, app) => ({ address, label: name, status, app, root: "/shop" }),
          all = [at("k1", LONG, "blocked", CLAUDE), at("k2", "nav-flicker", "working", CODEX)],
          pick = (i, pinned, here) => () => v.made[i].render(t, all, pinned, here, { width: 400, onPin: none });
        return [
          ["Follows the pane", pick(0, null, { target: "k2", folder: "/shop" })],
          ["The longest name, held", pick(1, "k1", { target: "k2", folder: "/shop" })],
          ["No session there", pick(2, null, { target: null, folder: "/shop" })],
        ];
      },
      { make: (cx) => [1, 2, 3].map(() => new SessionPicker(cx)) },
    ),
    part("New since you looked", (t) => {
      const parts = [
        { number: "1@over", key: "parts", title: "Rows stay put", more: "Press a heading and it stays in place." },
      ];
      setShared(CHANGED, { parts, label: parts });
      return [
        [
          "On a heading",
          h_flex()
            .h(28)
            .px(8)
            .gap(7)
            .items_center()
            .child(svg("mods/tc-docs/file-text.svg").size(14))
            .child(words("Docs"))
            .relative()
            .child(onHeading(t, "parts")),
        ],
        [
          "On the folded sidebar",
          h_flex().w(40).h(32).items_center().justify_center().child(words("27")).map(railChange(t, "parts")),
        ],
        [
          "After reading",
          h_flex()
            .relative()
            .w(40)
            .h(32)
            .items_center()
            .justify_center()
            .child(words("27"))
            .child(ringedDot(t, 34, 6, { quiet: true })),
        ],
        [
          "Without an icon",
          h_flex()
            .h(28)
            .items_center()
            .child(
              div()
                .relative()
                .child(words("Agents"))
                .child(div().absolute().top(-5).right(-19).child(changedDot(t, "label"))),
            ),
        ],
        [
          "On Today",
          h_flex()
            .relative()
            .size(28)
            .items_center()
            .justify_center()
            .child(svg("mods/tc-docs/today-day.svg").size(14))
            .child(cornerDot(t, 14, 14)),
        ],
        ["Open, Activity pointed at", changeCard(t, parts, new Map(), none)],
        ["On a row", h_flex().h(28).gap(6).items_center().child(unreadDot(t)).child(words("3:40pm"))],
        ["Seen", h_flex().h(28).gap(6).items_center().child(quietDot(t)).child(words("3:40pm"))],
      ];
    }),
    part("Meters", (t) =>
      [
        ["chip", 4],
        ["memory", 62],
        ["chip", 93],
        ["memory", null],
      ].map(([icon, used], i) => [
        used === null ? "Not known" : `${used}%`,
        meter(t, { id: `m${i}`, icon: `mods/tc-side/${icon}.svg`, high: 85 }, used),
      ]),
    ),
    part("Folded dials", (t) =>
      [4, 62, 100, null].map((used, i) => {
        const one = { id: `d${i}`, high: 85, used };
        return [used === null ? "Not known" : `${used}%`, dial(t, one, used, inDial(t, one, true))];
      }),
    ),
    part("How an agent stands", (t) => [
      ...WORK_STATES.map(({ id, name }) => [
        name,
        h_flex()
          .h(14)
          .items_center()
          .child(stateMark(t, id, true)),
      ]),
      ...["blocked", "working", "done"].map((state) => [
        `On a tab, ${state === "blocked" ? "needs you" : state}`,
        h_flex()
          .h(20)
          .items_center()
          .child(markedPicture(t, { ...CLAUDE, state }, t.muted, t.background, true)),
      ]),
      ...["blocked", "working", "waiting", "done", null].map((state) => [
        `HQ, pinned, ${state === "blocked" ? "needs you" : (state ?? "idle")}`,
        h_flex()
          .h(ROW)
          .items_center()
          .child(pinnedPicture(t, { name: "HQ", animal: "dragon", state }, t.muted, t.background, { still: true })),
      ]),
      [
        "In the list of tabs, 3 docs",
        h_flex()
          .h(14)
          .items_center()
          .child(tabMark(t, { asks: 3, state: "blocked" })),
      ],
      ["In a crowd", h_flex().h(14).items_center().child(rowMark(t, "blocked"))],
      [
        "Just finished",
        div()
          .relative()
          .size(20)
          .child(bead(t, "bead", "before", 10, 10)),
      ],
      [
        "Answers arrived",
        div()
          .relative()
          .size(20)
          .children(shine(t, "sent", "before", 10, 10))
          .child(checkOver(t, "sent", null, true).absolute().left(3).top(3)),
      ],
    ]),
    part("Letter of a choice", (t) => [
      ["Picked", letterBox(t, "l1", "a", true)],
      ["Not", letterBox(t, "l2", "b", false)],
      ["Small, picked", letterBox(t, "l3", "a", true, SMALL_LETTER)],
      ["Small", letterBox(t, "l4", "b", false, SMALL_LETTER)],
    ]),
    part("Kind of doc", (t) =>
      KIND_DOCS.map((doc) => [
        aboutOf(doc).kind.many,
        DocsMod.prototype.tag.call(DocsMod.prototype, t, doc)?.el ??
          div().text_size(TEXT).text_color(lookOf(t).faint).child("No word, as most docs are one"),
      ]),
    ),
    part("Git", (t) => [
      ...["A", "M", "D", "R", "U"].map((status) => [status, div().text_color(statusColor(status, t)).child(status)]),
      [
        "Lines",
        h_flex()
          .gap(6)
          .child(lineCounts(t, { added: "+1,204", removed: "−40" }, TEXT)),
      ],
    ]),
    part("What you said and what came back", (t) => {
      const at = Date.now() - 3 * 3_600_000,
        by = { whom: "nav-flicker", app: CLAUDE, went: at },
        two = (id, line, words, room = 380) =>
          v_flex()
            .w(room)
            .gap(APART)
            .child(speaker(t, `${id}-you`, askedLine(at - 3_600_000), { room }))
            .child(
              v_flex()
                .child(speaker(t, id, line, { room }))
                .child(div().child(pretty(words))),
            );
      return [
        ["Live", two("two-1", cameLine({ ...by, stands: "live" }), SHORT.title)],
        ["Being worked on", two("two-2", cameLine({ ...by, stands: "working" }), "Nothing has come back yet.")],
        ["With nobody's name", two("two-3", cameLine({ stands: "answered", went: at }), SHORT.title)],
        [
          "Narrow",
          two("two-4", cameLine({ ...by, stands: "working", at: Date.now(), within: "in billing" }), SHORT.title, 200),
        ],
        ["Long", two("two-5", cameLine({ ...by, whom: SENTENCE, stands: "live" }), SENTENCE)],
      ];
    }),
    part(
      "What you picked",
      (t) => {
        const at = { lead: 14, gap: 8, room: 380, high: 18 },
          pick = (row, more) =>
            div()
              .w(420)
              .child(
                pickRow(
                  t,
                  {
                    row,
                    title: SHORT.title,
                    did: "picked",
                    words: "The day it was sent",
                    path: "/d.md",
                    change: "Change your pick",
                    ...more,
                  },
                  at,
                  { doc: none, change: none },
                ),
              );
        return [
          ["Being worked on", pick("p1", { state: "working", turns: true, says: "Closing the threads, 40 of 114" })],
          ["Done", pick("p2", { state: "done", says: "nav-flicker has finished" })],
          [
            "With no doc, and can't be undone",
            pick("p3", { state: "sent", says: "Sent", path: null, change: "Add a comment" }),
          ],
          ["Nobody to hear a change", pick("p5", { state: "none", change: null })],
          ["Long", pick("p4", { title: SENTENCE, words: SENTENCE, state: "working", turns: true, says: SENTENCE })],
          ["With nobody on it", pick("p6", { state: "working", turns: false, says: "Not finished yet" })],
          [
            "On Home, beside each other",
            v_flex()
              .w(860)
              .children(
                [
                  [
                    "w1",
                    "Should a change to a queued comment cancel the one before?",
                    "Only the one you confirmed",
                    "sent",
                  ],
                  ["w2", "Which color?", "Blue", "working"],
                  ["w3", SENTENCE, SENTENCE, "working"],
                ].map(([row, title, words, state]) =>
                  pickRow(
                    t,
                    { row, title, did: "picked", words, state, turns: state === "working", says: "", path: "/d.md" },
                    { ...at, room: 820, beside: 328 }, // As wide as a long one may be at most.
                    { doc: none, change: none },
                  ),
                ),
              ),
          ],
          ["Several", manyRow(t, { key: MANY, count: 3, state: "working", turns: true }, false, at, none)],
          ["Several waiting", manyRow(t, { key: WAITING, count: 3, state: "working" }, false, at, none)],
          ["Several settled", manyRow(t, { key: SETTLED, count: 7, state: "done" }, false, at, none)],
        ];
      },
      { not: { over: "a row lights up as every row does, and its doc as every icon" } },
    ),
    part(
      "What a request asks of you",
      (t) => {
        const steps = ["Open Settings, then Domains", "Paste the words into Value", "Press Save"];
        return [
          ["Steps", wide(320, stepList(t, "do-1", steps, { tall: 18 }))],
          ["Long ones", wide(320, stepList(t, "do-2", [SENTENCE, SENTENCE], { tall: 18 }))],
          ["Words to paste", wide(320, pasted(t, "do-3", "api.example.com", { tall: 18 }))],
          [
            "Many lines, one too long",
            wide(320, pasted(t, "do-4", `${SENTENCE}\n${"one more\n".repeat(9)}`, { tall: 18 })),
          ],
        ];
      },
      { not: { chosen: "only its ground is a chosen row's" } },
    ),
    part("Session in words", (t) => {
      const who = (app) => [{ name: "nav-flicker", app }];
      return [
        ["In a line", h_flex().children(named(t, "Send to nav-flicker", who(CLAUDE)))],
        [
          "The longest name",
          wide(
            230,
            h_flex()
              .id("words-long")
              .children(named(t, `Send to ${LONG}`, [{ name: LONG, app: CLAUDE }]))
              .map(tipOn(t, "words-long", `Send to ${LONG}`, { cut: TEXT })),
          ),
        ],
        ["Not known", h_flex().children(named(t, "Send to nav-flicker", who(null)))],
        [
          "Over two lines",
          wide(
            230,
            namedLines(
              t,
              "nav-flicker has closed, so HQ gets these.",
              ["nav-flicker", "HQ"].map((name) => ({ name, app: CLAUDE })),
            ),
          ),
        ],
        ...[
          ["It didn't go, with the way there", "words-session"],
          ["The way there pointed at", "words-session@over"],
        ].map(([says, id]) => [
          says,
          wide(
            340,
            div()
              .text_color(t.foreground)
              .child(
                withSign(
                  t,
                  namedLines(t, `Couldn't send to nav-flicker: ${sendFailure(BLOCKED)}. Your answer is still here.`, [
                    { name: "nav-flicker", app: CLAUDE, link: { id, go: none } },
                  ]),
                ),
              ),
          ),
        ]),
      ];
    }),
    part("When", () => {
      const now = { now: NOW };
      return [
        ["Today", words(clock(NOW))],
        ["Yesterday", words(day(ago(1440), now))],
        ["With its time", words(day(ago(1440), { ...now, time: true }))],
        ["This week", words(day(ago(4800), now))],
        ["Older", words(day(ago(57_600), now))],
        ["In full", words(moment(NOW))],
        ["Short", words(duration(180_000))],
        ["Hours", words(duration(6_480_000))],
        ["Days", words(duration(200_000_000))],
        ["In a sentence", words(duration(180_000, { words: true }))],
      ];
    }),
    part("How many", (t) => [
      ["One", words(count(1, "file"))],
      ["Thousands", words(count(1204, "file"))],
      ["Alone", words(thousands(1204))],
      ["Tight", words([950, 1204, 12_000, 1_240_000].map(compact).join("  "))],
      ["Even digits", figures("1,111  8,888", TEXT)],
      ["Rolls as it changes", rolling(t, "sample", 1204, TEXT, 20)],
      ["Keys, Windows", words(formatShortcut("ctrl-shift-p", false))],
      ["Keys, macOS", words(formatShortcut("cmd-shift-p", true))],
    ]),
    part(
      "Still loading",
      (t) => [
        ["Loading a list", wide(280, rowBars(t))],
        ["Loading a list with counts", wide(280, rowBars(t, { gap: 8, end: 44 }))],
        ["Loading code", wide(280, codeBars(t, { left: 40, line: 20, size: TEXT, top: 6 }))],
        ["Loading a page", wide(280, pageBars(t, { column: 252, left: 14 }))],
        ["Loading a picture", pictureBlock(t, "sample", 280, 158, true)],
      ],
      { not: { chosen: "its gray is a picked row's" } },
    ),
    part("A list with none", (t) => [
      ["Empty", wide(280, notice("No files here", t.dim))],
      [
        "Nothing matches",
        wide(280, notice(`No docs match ${quoted(LONG)}`, t.dim, textButton("clear", "Clear", t, none))),
      ],
      [
        "Failed",
        wide(
          280,
          trouble(
            t,
            failed("Couldn't load the changes", new Error("Access is denied.")),
            textButton("again", "Try again", t, none),
          ),
        ),
      ],
      ["Failed, in one line", wide(280, trouble(t, "Couldn't list this repository's files"))],
      ["Failed, over what's there", wide(280, withSign(t, "Couldn't send to nav-flicker"))],
    ]),
  ],
};

// ---- the five steps, and agents

const MINUTE = 60_000,
  USED = "used",
  // What a real session used by quarter hours, and what `cost` makes of its life, up to `ago` minutes ago.
  QUARTERS = [
    4.58, 4.54, 4.71, 7.17, 5.79, 10.71, 6.48, 9.45, 5.28, 1.66, 8.05, 7.86, 7.09, 6.58, 5.84, 7.57, 7.15, 3.32, 2.83,
    1.92, 6.73, 7.27, 2.72, 1.05, 0.22, 2.19, 3.15, 4.53, 0.2, 0, 0, 0, 0, 0, 0, 0, 2.72, 2.82, 3.81, 6.59, 7.28, 2.55,
  ],
  life = (step, cost, ago = 0) => {
    const until = Date.now() - ago * MINUTE,
      start = Math.floor(until / step - cost.length + 1) * step;
    return { from: start, until, start, step, cost, helpers: cost.map((one) => one / 5) };
  };
const WORKERS = {
  id: "agents",
  name: "Steps and agents",
  parts: [
    part("Steps in a row", (t) =>
      STEPS.map(([says, steps, status, wrong], i) => [
        says,
        stepLine(t, `s${i}`, steps, stepState(status, wrong), STATUS_PX),
      ]),
    ),
    part(
      "The end of an agent's row",
      (t) =>
        ROW_ENDS.map(([says, state, steps], i) => [
          says,
          rowEnd(t, `e${i}`, { state, steps, now: stepState(state, state === "wrong") }),
        ]),
      { real: [12 / ROW_ENDS.length, "12 agents in the sidebar"] },
    ),
    part("Steps with names", (t) =>
      STEPS.map(([says, steps, status, wrong], i) => [
        says,
        wide(310, namedSteps(t, `n${i}`, steps, stepState(status, wrong), 310)),
      ]),
    ),
    part("In the cloud", (t) => {
      const now = Date.now(),
        row = {
          id: "cloud-1",
          name: "Type check",
          stands: "working",
          state: "working",
          seen: now - 60_000,
          started: now - 2_400_000,
          goal: "The type check runs one package at a time",
          note: { step: "build", says: "Splitting the check by package", at: now - 60_000, since: now - 600_000 },
          repo: { repo: "shop" },
        };
      return [
        ["At work", cloudMark(t, row)],
        ["Another system's", cloudMark(t, { ...row, other: true })],
        ["Its card", surface(t, cloudCard(t, row, now))],
      ];
    }),
    // The same parts in the same order, each without what its program can't give.
    part("The card of each kind", (t) => {
      const now = Date.now(),
        branch = {
          icon: "mods/tc-docs/git-branch.svg",
          color: t.muted,
          says: "ada/receipt-reminders",
          code: "ada/receipt-reminders",
        },
        lines = {
          icon: "mods/tc-docs/square-pen.svg",
          color: t.muted,
          says: "not committed",
          counts: { added: "+390", removed: "−133" },
        },
        card = (id, state, animal, model, more) =>
          surface(
            t,
            agentCard(t, {
              id: `kind-${id}`,
              name: id,
              icon: agentIcon(t, { ...CLAUDE, animal }, { state, since: now }, () => null),
              state,
              ...stands(state, { since: now - 2_400_000 }),
              now: stepState(state),
              model: runsOn(model),
              ...more,
            }),
          );
      return [
        [
          "Claude Code",
          card(
            "receipt-reminders",
            "working",
            "panda",
            { model: "Opus 5.6", effort: "medium", program: "Claude Code" },
            {
              task: "Customers get one reminder for a receipt they never opened",
              steps: STEPS[1][1],
              time: "Build since 9:50am, at work for 2m, usually 5 to 10m",
              doing: "Running the tests",
              work: [branch, lines],
              context: { percent: 62, says: "Context 62% full" },
            },
          ),
        ],
        [
          "OpenCode",
          card(
            "receipt-emails",
            "working",
            "wolf",
            { model: "gpt-6.3-astra", effort: "high", program: "OpenCode" },
            {
              task: "Customers get one reminder for a receipt they never opened",
              steps: STEPS[1][1],
              time: "Build since 9:50am, at work for 2m, usually 5 to 10m",
              work: [branch, lines],
              context: { percent: 12, says: "Context 12% full, ~183K to summary" },
            },
          ),
        ],
        [
          "HQ",
          card(
            "hq",
            "done",
            "dragon",
            { model: "Opus 5.6", effort: "high", program: "Claude Code" },
            { said: "Nothing needs you; nine agents are at work.", context: { percent: 68, says: "Context 68% full" } },
          ),
        ],
        [
          "In the cloud",
          surface(
            t,
            cloudCard(
              t,
              {
                id: "kind-cloud",
                name: "receipt-reminders",
                state: "working",
                seen: now - 60_000,
                started: now - 2_400_000,
                branch: "ada/receipt-reminders",
                goal: "Customers get one reminder for a receipt they never opened",
                note: { step: "build", says: "Running the tests", at: now - 60_000, since: now - 600_000 },
                repo: { repo: "shop" },
              },
              now,
            ),
          ),
        ],
        [
          "Nothing new",
          card(
            "tab-resize",
            "idle",
            "tiger",
            { model: "gpt-6.2-sol", effort: "high", program: "OpenCode" },
            {
              task: "Tabs keep their width while the sidebar folds",
              steps: STEPS[1][1],
              time: "Build since 4:56pm",
              work: [branch],
              context: { percent: 37, says: "Context 37% full" },
            },
          ),
        ],
      ];
    }),
    part("Where it stands, in a word", (t) =>
      [
        ["At a step", "working", STEPS[1][1]],
        ["At work, no steps", "working", null],
        ["Needs you", "blocked", null],
        ["Went wrong", "wrong", null],
        ["Waiting", "waiting", null],
        ["Finished", "done", null],
        ["Shipped", "shipped", STEPS[7][1]],
        ["Less room", "blocked", null, 60],
      ].map(([says, state, steps, width], i) => [says, statusWords(t, `sw${i}`, { state, steps }, { width })]),
    ),
    part(
      "Card about an agent",
      (t) => {
        const facts = {
          ...AGENT,
          icon: picture(CLAUDE),
          did: AGENT.did.map((one) => ({ ...one, icon: kindIcon(t, one.kind) })),
        };
        return [
          ["Everything known", surface(t, agentCard(t, facts))],
          // Two at once only here, to see how close they come, and that only what leaves Herdr has the arrow.
          [
            "Its lines pointed at",
            surface(
              t,
              agentCard(t, {
                id: "lines",
                name: "nav-flicker",
                icon: picture(CLAUDE),
                work: [
                  { ...AGENT.work[0], change: {} },
                  { ...AGENT.work[1], id: "lines@over", change: {} },
                  {
                    id: "ci@over",
                    icon: "mods/tc-docs/circle-check.svg",
                    color: t.finished,
                    says: "CI passed",
                    url: "https://example.com",
                  },
                ],
              }),
            ),
          ],
          ["Only a name", surface(t, agentCard(t, { id: "bare", name: "nav-flicker" }))],
          [
            "What it used, over how full it is",
            surface(
              t,
              agentCard(t, { ...facts, icon: picture(CLAUDE), id: USED, steps: null, work: [], did: [], said: null }),
            ),
          ],
          ...[
            [
              "With its doc",
              {
                title: "The nav waits for the session",
                says: "Building it: the nav waits for the sign-in check. Next, the test that opens it twice.",
              },
            ],
            [
              "Its doc, just started",
              {
                title: "The nav no longer flickers when you sign in",
                says: "Just started, reading what you asked for.",
              },
            ],
            ["Its doc, which says nothing", { title: "The nav no longer flickers when you sign in", says: "" }],
          ].map(([says, doc], i) => [
            says,
            surface(
              t,
              agentCard(t, {
                id: `doc${i}`,
                name: "nav-flicker",
                icon: picture(CLAUDE),
                state: "working",
                says: "Working",
                task: "The nav no longer flickers when you sign in",
                doing: "Running the tests",
                doc: { path: "/docs/nav-flicker/plan.md", at: Date.now() - 240_000, ...doc },
                context: { percent: 12, says: "Context 12% full" },
              }),
            ),
          ]),
          ...[
            ["Finished", "done", "Finished at 10:18am, 12 minutes ago, after 1h 5m of work"],
            ["Shipped", "shipped", "Shipped yesterday at 11:20pm, 11 hours ago"],
          ].map(([says, state, when]) => [
            says,
            surface(
              t,
              agentCard(t, { id: state, name: "nav-flicker", icon: picture(CLAUDE), state, when, task: AGENT.task }),
            ),
          ]),
          // Its animal, still here, as it is before and after its move.
          ...[
            ["At work, with its animal", "working", "panda", 0],
            ["Needs you", "blocked", "wolf", 0],
            ["Asleep", "idle", "tiger", 3_600_000],
            ["HQ", "done", "dragon", 60_000],
          ].map(([says, state, animal, ago]) => [
            says,
            surface(
              t,
              agentCard(t, {
                id: `with-${animal}`,
                name: animal === "dragon" ? "hq" : "nav-flicker",
                icon: agentIcon(t, { ...CLAUDE, animal }, { state, since: Date.now() - ago }, () => null),
                ...stands(state, { since: Date.now() - ago }),
                state,
                task: animal === "dragon" ? null : AGENT.task,
              }),
            ),
          ]),
          [
            "At work",
            surface(
              t,
              agentCard(t, {
                id: "work",
                name: "nav-flicker",
                state: "working",
                when: "Working since 9:50am",
                doing: "Running the tests",
                context: { percent: 12, says: "Context 12% full" },
              }),
            ),
          ],
        ];
      },
      {
        // As the sidebar tells it (tc-side/spent.js).
        make: () =>
          within(base, () =>
            tell(SPENT, {
              by: {
                [USED]: {
                  name: "nav-flicker",
                  all: 52,
                  today: 51.6,
                  helpers: 4.6,
                  worked: 12_600_000,
                  when: life(15 * MINUTE, QUARTERS),
                },
              },
              others: [37.4, 35.9, 8.6],
              due: [],
              total: 133.5,
            }),
          ),
        real: [1 / 3, "one at a time"],
        not: { over: "only its links answer, as the ones above do" },
      },
    ),
    part(
      "What an agent used",
      (t) => {
        const room = 288,
          sessions = [51.6, 37.4, 35.9, 34.8, 32.3, 31.9, 30.6, 24.9, 19.3, 8.6, 7.5, 3.5, 3.2, 1.4, 1.3, 0.9].map(
            (today, i) => ({ address: `s${i}`, name: ["smooth-next", "nav-flicker", LONG, "hq"][i], today }),
          ),
          total = sessions.reduce((sum, { today }) => sum + today, 0),
          now = Date.now(),
          // And another by half minutes.
          quick = [
            0.32, 0.6, 0.34, 0.22, 0, 0.08, 0.32, 0.25, 0.11, 0, 0.16, 0.51, 0.21, 0.3, 0.15, 0.11, 0.2, 0.09, 0.32,
            0.09, 0, 0.08, 0.26, 0.19, 0.35, 0.21, 0.05, 0.26, 0.26, 0.44, 0.55, 0.11, 0.9, 0.04, 0.32, 0.55, 0, 0.45,
            0.12, 0, 0.06,
          ],
          used = (i, more) => ({
            ...sessions[i],
            all: sessions[i].today,
            helpers: 4.6,
            worked: 12_600_000,
            total,
            sessions,
            when: life(15 * MINUTE, QUARTERS),
            ...more,
          }),
          draw = (id, own) => spentLine(t, id, room, own, now);
        return [
          ["The most of 16, ten hours old", draw("s0", used(0))],
          ["Twenty minutes old", draw("s9", used(9, { when: life(MINUTE / 2, quick) }))],
          [
            "In the middle, days old",
            draw("s3", used(3, { all: 1284, when: life(120 * MINUTE, [...QUARTERS, ...QUARTERS.slice(0, 5)]) })),
          ],
          ["Next to nothing, just begun", draw("s15", used(15, { when: life(MINUTE / 6, [0.2, 0, 0.7]) }))],
          [
            "Nothing today",
            draw("old", used(0, { address: "old", today: 0, all: 58, when: life(5 * MINUTE, quick, 2900) })),
          ],
          [
            "The only one",
            draw(
              "s0",
              used(0, {
                sessions: sessions.slice(0, 1),
                total: 51.6,
                when: life(60 * MINUTE, QUARTERS.slice(0, 27), 60),
              }),
            ),
          ],
          ["Nothing used yet", draw("s1", used(1, { when: null }))],
          ["Still loading", draw("new", "waits")],
        ].map(([says, el]) => [says, wide(room, el)]);
      },
      { not: { over: "a column pointed at only lights up faintly, and what it says is a tooltip" } },
    ),
    part("How full", (t) => [
      ["At the start", fullBar(t, { percent: 0 })],
      ["Full", fullBar(t, { percent: 100, high: true })],
      ["No reading", wide(300, cardMeter(t, { id: "meter-unknown", context: null, model: AGENT.model }))],
      ["Some", fullBar(t, { percent: 12 })],
      ["Nearly", fullBar(t, { percent: 91, high: true })],
      ["With its model", wide(300, cardMeter(t, { id: "meter", context: AGENT.context, model: AGENT.model }))],
      [
        "A long model, less room",
        wide(200, cardMeter(t, { id: "meter-long", context: AGENT.context, model: { ...AGENT.model, model: LONG } })),
      ],
    ]),
    part(
      "Card about usage",
      (t, v) => {
        const now = Date.now();
        const { full, high, first } = v.made,
          limits = limitsAt(now);
        Object.assign(full, { vitals: { ...VITALS, at: now }, tried: true, past: pastAt(now), parts: PARTS });
        Object.assign(high, {
          vitals: {
            ...VITALS,
            at: now,
            cpu: 88,
            network: { down: 118_000_000, up: 910_000 },
            ram: { used: 29.4 * 2 ** 30, total: 32 * 2 ** 30 },
            disk: { free: 21 * 2 ** 30, total: 1862 * 2 ** 30, ours: 1024 * 2 ** 30, week: -108 * 2 ** 30 },
            own: { cpu: 41, of: [LONG, "node", "powershell"].map((name) => ({ name, cpu: 9 })) },
            programs: [
              { name: "Taskbar and File Explorer", file: "explorer", cpu: 22 },
              { name: "Commands that just ended", cpu: 16 },
              { name: `${LONG} by a maker with a long name`, file: LONG, cpu: 9 },
            ],
            most: [{ name: LONG, bytes: 12.4 * 2 ** 30 }],
          },
          parts: LONG_PARTS,
          tried: true,
          past: pastAt(now, true),
        });
        for (const one of [full, high]) {
          one.heavy.held = { at: now, swap: { used: 2.9 * 2 ** 30, total: 22 * 2 ** 30 }, by: [] };
          one.leftovers.found = { at: now, all: [] };
        }
        // Three are left where its last opening had room for two.
        high.leftovers.found.consoles = 120;
        high.leftovers.found.all = ["vite", LONG, "jq"].map((what, i) => ({
          pid: i + 1,
          at: now - (i + 1) * 3_600_000,
          what,
          folder: "shop",
          bytes: 0.4 * 2 ** 30,
        }));
        high.leftovers.cards = { asOpened: (_id, what, value) => (what === "leftover-room" ? 2 : value) };
        // As it opens the first time, with its bars up.
        Object.assign(first, { machine: { busy: 23, memory: 71 }, tried: true, last: null });
        for (const wait of [first.rates, first.first, first.heavy.wait, first.leftovers.wait])
          Object.assign(wait, {
            bars: 1,
            // Under names of its own, or Herdr hides what they stand for in the cards beside it too.
            around: (id, ...more) => Object.getPrototypeOf(wait).around.call(wait, `first-${id}`, ...more),
          });
        return [
          ["The plan, from Claude's ring", surface(t, full.plan(t, limits, now))],
          ["The computer's, from CPU and RAM", surface(t, full.card(t, now))],
          ["RAM nearly full, with programs left", surface(t, high.card(t, now))],
          ["Nothing measured yet", surface(t, first.card(t, now))],
        ];
      },
      { make: (cx) => ({ full: new Usage(cx, false), high: new Usage(cx, false), first: new Usage(cx, false) }) },
    ),
    // Beside a page, so the check sees that the two have one corner (../corners.mjs).
    part("The sidebar's bottom, beside a page", (t) =>
      [
        ["On the hills by day", 300, "#5d7a45"],
        ["At night", 300, "#424647"],
        ["With the hills folded", 300, null],
      ].map(([name, wide, ground]) => {
        const on = ground ? onGround(t, ground) : t;
        return [
          name,
          h_flex()
            .gap(FRAME)
            .child(
              v_flex()
                .id("sidebar-panel")
                .w(wide)
                .h(120)
                .justify_end()
                .rounded(ROUND)
                .bg(t.chrome)
                .child(
                  div()
                    .relative()
                    .h(FOOT_OPEN)
                    .children(groundUnder(ground, ground, { wide, high: FOOT_OPEN, free: true }))
                    .child(
                      h_flex()
                        .absolute()
                        .inset_0()
                        .px(FOOT_SIDE)
                        .pb(FOOT_IN)
                        .items_end()
                        .gap(12)
                        .text_size(TEXT)
                        .child(div().text_color(on.dim).child("Claude"))
                        .child(div().text_color(on.muted).child("41%"))
                        .child(div().text_color(on.nearly_full_words).child("97%")),
                    ),
                ),
            )
            .child(div().id("page-beside").w(120).h(120).rounded(ROUND).bg(t.background)),
        ];
      }),
    ),
    part("Charts in a doc", (t) =>
      ["line", "bar", "stacked"].flatMap((kind) => {
        const { blocks } = parseDoc(
          "sample.md",
          `<!-- chart: ${kind}, unit: ms${kind === "line" ? ", event: Wed = One job failed" : ""} -->
| Day | Waiting | Working |
|---|---:|---:|
| Mon | 3 | 6 |
| Tue | 5 | 2 |
| Wed | | 8 |
| Thu | -2 | 4 |
| Friday afternoon with the whole queue | 1 | 5 |`,
        );
        const { chart } = blocks[0];
        return [
          [kind === "line" ? "line, one job failed on Wednesday" : kind, docChart(t, `example-${kind}`, chart, 320)],
          [
            `${kind}, long label, third row picked with one series hidden`,
            seriesPlot(t, `pointed-${kind}`, {
              chart: { ...chart, event: null },
              room: 320,
              tall: 110,
              colors: [t.decided, t.changed],
              hidden: new Set([0]),
              pointed: Object.assign(new Pointed(none), { at: 2 }),
            }),
          ],
        ];
      }),
    ),
    part("Charts by the day", (t) => {
      const room = 280,
        tall = 110,
        slots = slotsIn(7, room, 10),
        names = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Today"],
        had = [
          [212, 268, 158, 176, 231, 305, 174],
          [96, 131, 62, 71, 108, 166, 83],
          [71, 88, 40, 44, 69, 92, 51],
          [18, 22, 31, 27, 14, 20, 11],
        ];
      const parts = ["Workers", "Helpers and reviews", "HQ", "Your chats"].map((name, i) => ({
          name,
          values: had[i],
          color: hue(t, "usage", i),
        })),
        tops = names.map((_, i) => "$" + had.reduce((sum, one) => sum + one[i], 0)),
        ticks = [
          { at: 0.2, says: "10m" },
          { at: 0.5, says: "1h" },
          { at: 0.9, says: "10h" },
        ];
      const rest = new Pointed(none),
        lit = Object.assign(new Pointed(none), { at: 5 });
      const under = (chart, side, pointed) =>
        v_flex()
          .child(h_flex().items_start().gap(10).child(chart).child(side))
          .child(dayNames(t, { slots, names, pointed }));
      const columns = (id, pointed) =>
        under(
          dayColumns(t, id, { room, tall, slots, parts, tops, most: 640, pointed }),
          partNames(t, { room: 80, tall, parts, most: 640 }),
          pointed,
        );
      const days = [40, 100, 20, 0, 60, 118, 50].map((n) => ({
        shares: Array.from({ length: n }, (_, i) => 0.45 + Math.sin(i * 12.9) * 0.18 + (i % 17 ? 0 : 0.3)),
        middle: n ? 0.45 : null,
      }));
      return [
        ["How much, in parts", columns("columns", rest)],
        ["A day pointed at", columns("columns-lit", lit)],
        [
          "Beside it, a part with a long name",
          partNames(t, {
            room: 80,
            tall,
            parts: parts.map((one, i) => (i ? one : { ...one, name: "a-project-with-a-very-long-name" })),
            most: 640,
          }),
        ],
        [
          "A dot for each thing, and a day with none",
          under(
            dayDots(t, "dots", { room, tall, slots, days, ticks, color: hue(t, "shipped", 1), pointed: rest }),
            tickNames(t, { room: 80, tall, ticks }),
            rest,
          ),
        ],
        [
          "One of the dots picked",
          under(
            dayDots(t, "dots-picked", {
              room,
              tall,
              slots,
              days,
              ticks,
              color: hue(t, "shipped", 1),
              pointed: rest,
              picked: { day: 1, nth: 0 },
            }),
            tickNames(t, { room: 80, tall, ticks }),
            rest,
          ),
        ],
        [
          "Which hours",
          under(
            dayCells(t, "cells", {
              room,
              tall,
              slots,
              rows: Array.from({ length: 6 }, (_, row) => names.map((_, i) => ((row * 5 + i * 3) % 9) * 12)),
              most: 96,
              color: hue(t, "you"),
              pointed: rest,
            }),
            div().w(80),
            rest,
          ),
        ],
        ["Not read yet", waitingColumns(t, { room, tall, slots })],
        ["Nothing in it", emptyChart(t, { room, tall, words: "Nothing shipped this week." })],
      ];
    }),
    part("Charts in a list", (t) => {
      const row = (name, value, more) => ({
          name,
          says: "$" + value,
          parts: [{ value, color: hue(t, "usage", 1) }],
          ...more,
        }),
        usual = { low: 80, mid: 100, high: 130 };
      return [
        [
          "Which had the most, one with a long name",
          barRows(t, "bars", {
            room: 340,
            label: 120,
            most: 455,
            rows: [row("hq", 455), row(LONG, 268), row("tax-rules", 4), row("38 others", 1613, { isQuiet: true })],
          }),
        ],
        [
          "With what's usual",
          barRows(t, "bars-usual", {
            room: 340,
            label: 120,
            most: 34,
            rows: [
              { name: "Waiting to start", says: "17m", usual: 30, parts: [{ value: 17, color: hue(t, "work", 2) }] },
              { name: "Building", says: "21m", usual: 24, parts: [{ value: 21, color: hue(t, "shipped", 1) }] },
            ],
          }),
        ],
        [
          "Parts of one thing, each from where the last ended",
          barRows(t, "bars-line", {
            room: 340,
            label: 120,
            most: 38,
            rows: [
              { name: "Waiting to start", says: "17m", parts: [{ value: 17, color: hue(t, "work", 2) }] },
              { name: "Building", says: "20m", from: 17, parts: [{ value: 20, color: hue(t, "shipped", 1) }] },
              { name: "Going live", says: "1m", from: 37, parts: [{ value: 1, color: hue(t, "work", 2) }] },
            ],
          }),
        ],
        ["More than usual", usualLine(t, { room: 300, value: 160, usual, stands: "more" })],
        ["As usual", usualLine(t, { room: 300, value: 90, usual, stands: "usual" })],
        ["Nothing usual yet", usualLine(t, { room: 300, value: 90, usual: null, stands: null })],
      ];
    }),
    part("What the plan has left", (t) => {
      const now = Date.now(),
        hours = (many) => now + many * 3_600_000,
        windows = (used, week) => [
          { id: "5h", name: "5 hours", used, resets: hours(2) },
          { id: "7d", name: "7 days", used: week, resets: hours(80) },
        ],
        bars = (what) =>
          surface(
            t,
            v_flex()
              .gap(12)
              .children(limitBars(t, CARD_ROOM, what, now)),
          ),
        budget = { aim: 300, limit: 500, every: "month" };
      return [
        ["Room to spare", bars({ windows: windows(22, 31) })],
        ["On its way to run out, and used up", bars({ windows: windows(100, 78) })],
        ["No reset known", bars({ windows: [{ id: "7d", name: "7 days", used: 41, resets: null }] })],
        ["A budget", bars({ windows: [], budget, spent: { dollars: 180, at: now } })],
        ["Past what you aim for", bars({ windows: [], budget, spent: { dollars: 410, at: now } })],
        ["Not counted yet", bars({ windows: [], budget })],
      ];
    }),
    part("A push that failed", (t) => {
      const at = Date.now(),
        on = failureOf(2),
        gone = failureOf(3),
        could = failureOf(4);
      setShared(DONE, {
        [on.url]: { at, to: { name: "HQ", address: "closed-hq" }, state: "gone" },
        [gone.url]: { at, dismissed: true, fresh: true },
        [could.url]: { at, to: { name: "round-totals", address: "t9" }, why: "it's at a permission prompt" },
      });
      tellKept(WHY, { [failureOf(1).url]: { ...REASON, at }, [on.url]: { ...REASON, others: 0, more: 0, at } });
      const row = (failure, id) =>
          h_flex()
            .w(420)
            .gap(8)
            .items_center()
            .child(
              h_flex()
                .id(`${id}-line`)
                .flex_1()
                .min_w(0)
                .text_color(t.muted)
                .children(failureLine(t, failure))
                .map(tipOn(t, `${id}-line`, "Its card, which says all of it")),
            )
            .children([dismissMark(t, id, failure), rowButton(t, id, failure)].filter(Boolean)),
        icon = "mods/tc-side/circle-x.svg";
      return [
        ["Its row", row(failureOf(1), "failure-1")],
        ["Handed off, session closed", row(on, "failure-2")],
        ["Dismissed", row(gone, "failure-3")],
        ["It didn't go", row(could, "failure-4")],
        [
          "Its card",
          surface(
            t,
            failureCard(
              t,
              { id: "f1", icon, title: "Round each line before adding them up", failure: failureOf(1) },
              none,
            ),
          ),
        ],
        [
          "Nothing waits on it, and GitHub isn't asked yet",
          surface(
            t,
            failureCard(
              t,
              { id: "f5", icon, title: "Timing try", failure: failureOf(5, { branch: "timing-try", main: false }) },
              none,
            ),
          ),
        ],
        [
          "In Activity",
          v_flex()
            .w(420)
            .gap(8)
            .children([
              ...failureStory(t, "f6", on, { more: "Round each line before adding them up\nCI failed" }),
              failureFoot(t, "f6", on, { reads: false }),
            ]),
        ],
      ];
    }),
    part("Card about a review", (t) => [
      ["Asked of you", surface(t, reviewCard(t, REVIEW))],
      [
        "Of a team, with no CI",
        surface(
          t,
          reviewCard(t, { ...REVIEW, id: "team", removed: 0, files: 1, ci: null, mine: false, team: "Payments" }),
        ),
      ],
    ]),
  ],
};

// ---- questions

const OWNER = { name: "nav-flicker", address: "k2", app: CLAUDE },
  FAR = { name: LONG, address: "k1", app: CLAUDE },
  GONE = { name: "nav-flicker", address: null, app: CLAUDE };
// What the Inbox answers with when nobody asks anything.
const CALM = {
  ...{
    groups: [],
    requests: [],
    missed: [],
    stopped: [],
    shown: [],
    docs: [],
    settled: [],
    checked: [],
    away: [],
    comments: [],
  },
  ...{ cloud: [], late: [], open: 0, older: 0, aside: new Set(), live: new Set() },
};
const QUESTIONS = {
  id: "questions",
  name: "Questions, answers and entries",
  parts: [
    part(
      "Question in the Inbox",
      (t, v) => {
        const row = (key, title) => {
          const ask = { ...ASK, id: key, key, title, path: DOCS[0].path },
            { inbox, group } = v.made;
          group.asks = [ask];
          return wide(414, inbox.question(t, group, ask, 376));
        };
        return [
          ["Picked, with its Send", row("7", "Which date goes on an invoice?")],
          ["It didn't go", row("8", "What do old ones show?")],
        ];
      },
      { make: inboxOf },
    ),
    part(
      "The Inbox with nothing for you",
      (t, v) => {
        const at = { lead: ICON, high: LINE_PX },
          pick = (width, id, title, words, state, more = {}) =>
            pickRow(
              t,
              { row: id, title, did: "picked", words, state, turns: state === "working", says: "", ...more },
              { ...at, room: width - 54 },
              none,
            ),
          many = (key, count, state, open = false) =>
            manyRow(t, { key, count, state, turns: state === "working" }, open, { ...at, heading: true }, none),
          one = (width) =>
            pick(
              width,
              "p1",
              "History routing: what should worker cards do with replies?",
              "Keep unclear replies in A",
              "working",
            ),
          lists = (width, picks) =>
            wide(
              width,
              v_flex()
                .child(v.made.heading(t, width))
                .child(v_flex().px(8).children(picks))
                .child(
                  dayHeading(t, "decided", "Decided", { count: 20, width, closed: true, icon: SECTION_ICONS.decided })
                    .mx(8)
                    .mb(HEADING_BOTTOM),
                )
                .child(
                  dayHeading(t, "reads", "Reads", { count: 2, width, closed: true, icon: SECTION_ICONS.reads }).mx(8),
                ),
            );
        return [268, 414].flatMap((width) => [
          [`No picks, ${width} wide`, lists(width, [])],
          [`One, ${width} wide`, lists(width, [one(width)])],
          [
            `One that's over, ${width} wide`,
            lists(width, [
              pick(width, "p2", "Which date goes on an invoice?", "The day it was sent", "done", {
                came: "Built and tested",
              }),
            ]),
          ],
          [
            `Several, ${width} wide`,
            lists(width, [
              many(MANY, 2, "working", true),
              one(width),
              pick(width, "p3", "Which color?", "Blue", "working"),
              many(SETTLED, 7, "done"),
            ]),
          ],
        ]);
      },
      {
        make: (cx) =>
          Object.assign(new Inbox(cx, false), {
            answers: () => CALM,
            quiet: () => ({ kind: "clear", says: "Nothing needs you" }),
          }),
      },
    ),
    part("Card of a question", (t) =>
      [
        ["To answer", { ask: ASK, owner: OWNER, doc: "Which date goes on an invoice", when: clock(NOW) }],
        ["The longest name", { ask: SHORT, owner: FAR, doc: "Which date goes on an invoice", when: clock(NOW) }],
        ["Picked, with a note", { ask: ASK, owner: OWNER, answer: { pick: "b", note: "Only for new ones" } }],
        ["Sent", { ask: ASK, owner: GONE, answer: { pick: "a", sent: NOW }, when: clock(NOW) }],
        ["No choices, no session", { ask: OPEN, when: clock(NOW) }],
      ].map(([says, given]) => [says, () => surface(t, questionCard(t, given))]),
    ),
    part("Card of a doc", (t) => [
      [
        "Two questions",
        () =>
          surface(
            t,
            docCard(t, {
              title: "Which date goes on an invoice",
              owner: FAR,
              task: TASK,
              when: clock(NOW),
              why: "You asked on 12/23.",
              ask: "7 and 8",
              questions: [ASK, { ...SHORT, id: "8" }],
            }),
          ),
      ],
      [
        "Nothing to pick",
        () =>
          surface(
            t,
            docCard(t, {
              title: "Words for the banner",
              when: clock(NOW),
              ask: "Read the draft",
              points: ["It asks for one thing.", "It fits one line."],
            }),
          ),
      ],
    ]),
    part("Answered", (t) => [
      ["At a heading", answerMark(t, "A")],
      ["Two picks", answerMark(t, "A and B")],
      ["A note", answerMark(t, null)],
      ["From the log", surface(t, answeredCard(t, DECIDED.answers[0], { owner: OWNER, when: clock(NOW) }))],
      ["In Activity", surface(t, answersStory(t, DECIDED))],
      [
        "A choice that won",
        wide(
          280,
          choiceRow(
            t,
            { letter: "a", words: "The day it was first sent", won: true },
            { wide: 16, high: 19, gap: 6 },
            words,
          ),
        ),
      ],
      [
        "One that lost",
        wide(
          280,
          choiceRow(
            t,
            { letter: "b", words: "The day it was sent again", won: false },
            { wide: 16, high: 19, gap: 6 },
            words,
          ),
        ),
      ],
    ]),
    part("What a red card asks", (t) => {
      const ask = (says) => {
        const { lines, tip } = askIn(t, says, 340);
        return wide(
          340,
          v_flex()
            .id(`says-${says}`)
            .children(lines)
            .map(tipOn(t, `says-${says}`, tip)),
        );
      };
      return [
        ["Short", ask("Push it to main?")],
        [
          "Two lines, then cut",
          ask(
            "Should the export stop at the first invoice it can't read, or skip it, write its number down and go on to the next one until it has been through all 1,204?",
          ),
        ],
      ];
    }),
    part("An entry in Activity", (t) => {
      const now = Date.now(),
        entry = { id: "e1", kind: "shipped", title: TASK, more: "", at: ago(20), by: "nav-flicker", links: [] },
        text = (el) => div().w(308).text_color(t.dim).child(el);
      return [
        ["Whose it is", text(credit(t, entry, now, "claude", true))],
        [
          "Days ago, closed",
          text(credit(t, { ...entry, id: "e2", at: ago(60 * 24 * 4), by: "move-saved-cards-to-new-checkout" }, now)),
        ],
        [
          "The longest name",
          div()
            .w(200)
            .text_color(t.dim)
            .child(credit(t, { ...entry, id: "e3", by: LONG }, now, "claude", true)),
        ],
        [
          "Its story",
          v_flex()
            .w(308)
            .gap(8)
            .children(story(t, "story", entry, GIST, { room: 308 })),
        ],
        [
          "New since you looked",
          div()
            .w(308)
            .child(sinceLine(t, ago(35), { now })),
        ],
        [
          "New since another day",
          div()
            .w(308)
            .child(sinceLine(t, ago(60 * 30), { now })),
        ],
        [
          "Decided in your words",
          v_flex()
            .w(308)
            .children(
              story(
                t,
                "own",
                { ...entry, kind: "decided", more: "Keep the old links until March, when the new page is ready." },
                null,
                {
                  room: 308,
                },
              ),
            ),
        ],
        [
          "Joined down a day",
          v_flex()
            .line_height(WORDS_TALL)
            .children(
              ["shipped", "decided", "wrong"].map((kind, i) =>
                h_flex()
                  .relative()
                  .h(28)
                  .gap(8)
                  .items_center()
                  .children(joint(t, { last: i === 2, top: 7 }))
                  .child(kindIcon(t, kind))
                  .child(["Shipped the nav", "Kept the old links", "The deploy failed"][i]),
              ),
            ),
        ],
      ];
    }),
    // Drawings of ours stand in for a saved picture, since a panel draws only what's in Herdr's folder.
    part("The thumbnail on an entry's card", (t) => {
      const drawing = { image: "mods/tc-docs/light-needs-dark.png", width: 398, height: 224, ground: null },
        saved = (more) => ({
          dark: { big: drawing, small: { ...drawing, width: 135, height: 76 }, ...more },
          light: null,
        });
      const card = (id, title, picture) =>
        surface(
          t,
          cardTop(
            t,
            cardIcon(kindIcon(t, "shipped")),
            title,
            div().text_color(t.dim).child("Shipped 8:36pm by nav-flicker"),
            undefined,
            picture && thumbnail(t, id, picture, none),
          ),
          400,
        );
      const cut = (width, height) => ({ thumb: { image: drawing.image, ...thumbSize({ width, height }) } });
      return [
        ["Filled by a part of it", card("thumb-part", "The menu waits for the session", saved(cut(398, 224)))],
        ["Pointed at", card("thumb@over", "The menu waits for the session", saved(cut(398, 224)))],
        ["One too small to fill it, whole", card("thumb-tiny", "The menu waits for the session", saved(cut(61, 34)))],
        ["Before its own copy is cut, whole", card("thumb-uncut", "The menu waits for the session", saved())],
        ["The longest title", card("thumb-long", LONG, saved(cut(398, 224)))],
        ["With no picture", card("thumb-none", "The menu waits for the session", null)],
      ];
    }),
    part("An entry's gist", (t) => [
      [
        "What shipped",
        v_flex()
          .w(308)
          .gap(8)
          .children(gistLines(t, "gist", GIST, { room: 308 })),
      ],
      [
        "What went wrong",
        v_flex()
          .w(308)
          .gap(8)
          .children(gistLines(t, "wrong", WRONG, { room: 308 })),
      ],
      [
        "How long it took",
        wide(
          320,
          v_flex().children(
            tookLine(t, "took", {
              took: {
                asked: { at: ago(300) },
                started: { at: ago(180) },
                ready: { at: ago(60) },
                live: { at: ago(5) },
              },
            }),
          ),
        ),
      ],
    ]),
    part(
      "A before and an after that came with a request",
      (t, v) => [
        ["", v.made.one(t, "sample", WAS_AND_IS, { wide: 420, high: 240 })],
        ["Still reading them, so still loading", v.made.one(t, "sample-reads", [], { wide: 420, high: 240 })],
      ],
      { make: () => new PlainPairs() },
    ),
    part("Shipped", (t) => [
      [
        "",
        surface(
          t,
          shippedCard(
            t,
            {
              requests: 2,
              count: 22,
              yours: [
                { id: 1, words: "The menu stays still as you sign in.", at: ago(5), entry: {}, links: [] },
                {
                  id: 2,
                  words: "Customers confirm their email before their first order.",
                  at: ago(80),
                  entry: {},
                  links: [],
                },
              ],
              rest: [...Array(20)].map((_, id) => ({ entry: { id } })),
              places: new Map([...Array(20)].map((_, id) => [id, id < 12 ? "Orders" : "Checkout"])),
              picture: null,
              since: ago(30),
            },
            { day: { beats: true, more: 8 }, rocket: { isUp: true, again: none }, go: none },
          ),
          SHIPPED_WIDTH,
        ),
      ],
    ]),
  ],
};

// ---- Home's own cards, drawn by Home

const HOME_PX = 884,
  WITH_SIDE = 1080; // Wide enough for a column beside the rest.
// Only what a part is about, so it's timed alone.
const make = (log) => {
  const page = new HomePage({ entries: [], asks: [], ready: true, ...log });
  page.views.settle = none;
  page.skeleton.hasNeeds = true; // Docs says so once the sidebar has shared it. Till then what needs you is left out.
  page.said = (key) => homeData(key); // What's shared here.
  return page;
};
const home = (t, v, cx, sections, given) => {
  const it = v.made;
  const was = { ...ON_HOME },
    at = Date.now();
  Object.assign(ON_HOME, { main: sections, side: given?.side ?? [] });
  tell(NEEDS, {
    at,
    open: ITEMS.length,
    older: 0,
    quiet: null,
    light: { hue: null, waiting: 0 },
    items: ITEMS,
    went: [],
    ...given?.needs,
  });
  tell(WORK, { at, agents: AGENTS, loose: [], reviews: [], ...given?.work });
  try {
    return it.draw(
      t,
      "home",
      {
        width: given?.width ?? HOME_PX,
        height: 2000,
        top: 12,
        motion: v.motion,
        docs: DOCS,
        show: none,
        actionOn: () => null,
        follow: none,
        cheer: () => "Nothing waits, and nobody is stuck.",
      },
      cx,
    );
  } finally {
    Object.assign(ON_HOME, was);
  }
};
// A project's line, with who is at work there by the animal each is.
const stood = (name, more = {}) => ({ name, repo: name, week: null, needs: 0, working: [], push: null, ...more });
const atWork = (...animals) =>
  animals.map((animal) => ({
    address: `w-${animal}`,
    name: `${animal}-task`,
    app: { ...CLAUDE, animal },
    state: "working",
  }));
const pushed = (minutes, passed = true) => ({
  at: ago(minutes),
  passed,
  link: "https://github.com/shop/shop/actions/runs/1",
});
const standingIn = (t, its, side = 360) =>
  div()
    .w(side)
    .child(standingRows({ shown: [], quiet: [], ...its }, side, shadesOf([{ days: [{ count: 240 }] }]))(t));
// What a day came to: twelve decisions, three docs and a thing that went live.
function aDay() {
  const at = new Date().setHours(0, 0, 0, 0),
    entry = (id, kind, more) => ({ id, at, kind, title: id, more: "", by: "", links: [], ...more });
  return {
    entries: [
      entry("live", "shipped", { took: { asked: { at: at - 42 * 60_000 }, live: { at } } }),
      ...["one", "two", "three"].map((id) => entry(id, "read", { links: [`/docs/${id}.md`] })),
    ],
    decisions: Array.from({ length: 12 }, (_, i) => ({ at, id: String(i), back: false })),
  };
}
// A day as the log has it, up to `now`, and six before it: { live, decided } are how many each hour of today had, and of a usual day.
function daysTo(now, { live = [], decided = [], docs = 0, took = 44 }, usual = null) {
  const entries = [],
    decisions = [],
    WORDS = ["The nav waits for the session", "Refunds say when they arrive", "The export keeps its columns"];
  const put = (ago, its) => {
    const at = (hour, i) => new Date(now).setHours(hour, i % 60, 0, 0) - ago * 24 * 60 * MINUTE,
      each = (counts, make) => counts.forEach((n, hour) => Array.from({ length: n }, (_, i) => make(at(hour, i), i)));
    each(its.live ?? [], (at, i) =>
      entries.push({
        id: `${at} ${i}`,
        at,
        kind: "shipped",
        title: `${WORDS[i % 3]}, part ${new Date(at).getHours() * 60 + i + 1}`,
        links: [],
        took: { asked: { at: at - (its.took ?? 67) * MINUTE }, live: { at } },
      }),
    );
    each(its.decided ?? [], (at, i) =>
      decisions.push({ id: `${at} ${i}`, at, title: "Which date goes on a resent invoice?", back: false }),
    );
    for (let i = 0; i < (its.docs ?? 0); i++)
      entries.push({ id: `${ago} doc ${i}`, at: at(0, i), kind: "read", title: "Read it", links: [`/d/${i}.md`] });
  };
  put(0, { live, decided, docs, took });
  if (usual) for (let ago = 1; ago <= 6; ago++) put(ago, usual);
  return { entries, decisions, asks: [], ready: true };
}
const USUAL_DAY = {
    live: [2, 3, 2, 1, 1, 0, 1, 1, 0, 2, 3, 4, 3, 1, 4, 2, 3, 2, 3, 4, 2, 3, 5, 3],
    decided: [3, 4, 2, 0, 0, 0, 0, 0, 0, 2, 3, 2, 1, 2, 0, 3, 2, 1, 2, 3, 4, 2, 5, 2],
    docs: 3,
  },
  MORNING = {
    live: [2, 3, 5, 2, 4, 0, 1, 2, 0, 2, 2, 5],
    decided: [4, 4, 10, 3, 0, 0, 0, 0, 0, 0, 3],
    docs: 2,
  },
  FULL_DAY = {
    live: [5, 6, 7, 8, 1, 2, 0, 1, 3, 6, 14, 5, 2, 3, 4, 1, 7, 6, 5, 6, 4, 8, 17, 4],
    decided: [7, 6, 5, 0, 0, 0, 0, 0, 0, 5, 22, 9, 4, 3, 4, 5, 12, 6, 7, 4, 3, 8, 5, 2],
    docs: 6,
  };
// Each once, since a week of entries takes longer to make up than a draw has.
const madeDays = new Map();
const theDay = (t, { cards, rest }, [hour, minute], its, usual, { side = 360, day = null } = {}) => {
  const now = new Date(2026, 11, 26, hour, minute).getTime(),
    key = JSON.stringify([now, its, usual]);
  if (!madeDays.has(key)) madeDays.set(key, daysTo(now, its, usual));
  return div()
    .w(side)
    .child(
      today(
        {
          at: { two: true, side, board: false },
          log: madeDays.get(key),
          cards,
          rest,
          scope: "",
          day: () => day,
          point: none,
        },
        now,
      )(t),
    );
};
const HOMES = {
  id: "home",
  name: "Cards and lists on Home",
  parts: [
    part(
      "What needs you",
      (t, v, cx) => [
        [
          "Five kinds, the longest name, two questions in one doc",
          div()
            .w(HOME_PX)
            .h(400)
            .child(home(t, v, cx, [needs])),
        ],
      ],
      { make: () => make(), real: [1, "5 cards"] },
    ),
    part(
      "Today over the side column",
      (t, v, cx) => [
        [
          "",
          div()
            .w(WITH_SIDE)
            .h(260)
            .child(
              home(t, v, cx, [needs], {
                needs: { open: 0, items: [], quiet: { kind: "clear", says: "Nothing needs you" } },
                work: { agents: [] },
                side: [today],
                width: WITH_SIDE,
              }),
            ),
        ],
      ],
      { make: () => make(aDay()) },
    ),
    part(
      "The day",
      (t, v) => [
        ["A morning, with a usual day's hours still to come", theDay(t, v.made, [11, 24], MORNING, USUAL_DAY)],
        ["Late on a full day", theDay(t, v.made, [23, 10], FULL_DAY, USUAL_DAY)],
        ["Just after midnight, nothing yet", theDay(t, v.made, [0, 20], {}, USUAL_DAY)],
        ["One you weren't here", theDay(t, v.made, [15, 5], { live: MORNING.live }, USUAL_DAY)],
        ["Nothing usual yet", theDay(t, v.made, [10, 40], { live: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], took: 95 }, null)],
        ["The pointer on an hour", theDay(t, v.made, [11, 24], MORNING, USUAL_DAY, { day: "hour-2" })],
        ["In the narrowest column", theDay(t, v.made, [11, 24], { ...MORNING, took: 610 }, USUAL_DAY, { side: 280 })],
      ],
      { make: () => make() },
    ),
    part(
      "Agents",
      (t, v, cx) => [
        [
          "Three, and an idle one with no steps",
          div()
            .w(HOME_PX)
            .h(420)
            .child(home(t, v, cx, [agents])),
        ],
      ],
      { make: () => make(), real: [3, "12 agents"] },
    ),
    part("Where things stand", (t) => {
      const weeks = [
        [31, 72, 40, 44, 90, 62, 25],
        [0, 0, 0, 3, 9, 39, 4],
        [0, 0, 0, 1, 4, 3, 0],
      ];
      const busy = ["shop", "billing", "notes", "mail", "search", "phone", "docs", "site"].map((name, i) =>
        stood(name, {
          week: weeks[i % 3],
          needs: [2, 0, 0, 1, 0, 12, 0, 0][i],
          working: atWork(...["tiger", "dog", "wolf", "panda", "fox"].slice(0, [5, 1, 0, 2, 0, 1, 4, 0][i])),
          push: i === 6 ? null : pushed([4, 200, 1500, 9, 2900, 61, 0, 5000][i], i !== 2),
        }),
      );
      return [
        [
          "Some with something to say, and the quiet ones",
          standingIn(t, { shown: busy.slice(0, 3), quiet: [stood("sleight"), stood("Everyday")] }),
        ],
        ["Eight with work", standingIn(t, { shown: busy })],
        ["All quiet", standingIn(t, { quiet: ["shop", "billing", "notes", "Everyday"].map((name) => stood(name)) })],
        [
          "One that only needs you, and one that's no repo",
          standingIn(t, {
            shown: [
              stood("billing", { needs: 1, week: [0, 0, 0, 0, 0, 0, 0] }),
              stood("Everyday", { working: atWork("koala") }),
            ],
          }),
        ],
        [
          "The longest name, in the narrowest column",
          standingIn(t, { shown: [stood(LONG, { ...busy[0], name: LONG }), busy[1]], quiet: [stood(LONG)] }, 280),
        ],
      ];
    }),
    part(
      "All clear",
      (t, v, cx) => [
        [
          "",
          div()
            .w(HOME_PX)
            .h(110)
            .child(
              home(t, v, cx, [needs], {
                needs: { open: 0, items: [], quiet: { kind: "clear", says: "Nothing needs you" } },
              }),
            ),
        ],
      ],
      { make: () => make() },
    ),
  ],
};

// ---- light and metal, and a doc

const READING = 640;
const LIGHT = {
  id: "reading",
  name: "Light, and a page to read",
  parts: [
    part("Where a tab would land", (t) => {
      const to = (side, half) =>
          div()
            .relative()
            .w(360)
            .h(220)
            .rounded(ROUND)
            .bg(t.background)
            .child(
              landing(t, {
                id: `sink-${side}`,
                to: { side, half: { left: 0, right: 360, top: 0, bottom: 220, ...half } },
                open: true,
                face: { name: side === "right" ? "Nav flicker" : LONG, icon: `mods/tc-docs/file-text.svg`, tint: true },
                zoom: 1,
                px: (n) => n,
              }),
            ),
        slot = () =>
          div()
            .relative()
            .w(150)
            .h(ROW)
            .child(landingSlot(t, navCorner(t)).inset_0());
      return [
        ["On the right", to("right", { left: 180 })],
        ["Below, with a long name", to("bottom", { top: 110 })],
        ["In a row of tabs", slot()],
      ];
    }),
    part(
      "The light behind the window: red while something needs you, green for a moment once it's settled, then calm",
      (t) => {
        const light = (stands, says) =>
          div()
            .relative()
            .w(270)
            .h(110)
            .overflow_hidden()
            .rounded(lookOf(t).corner)
            .bg(t.canvas)
            .child(windowLight(t, {}, stands))
            .child(
              div()
                .absolute()
                .top(FRAME)
                .left(FRAME)
                .w(270)
                .h(110)
                .rounded(ROUND)
                .bg(at(t.chrome, 0.6))
                .px(16)
                .pt(14)
                .font_medium()
                .child(says),
            );
        return [
          ["Something needs you", light("needs", "Inbox 2")],
          ["Just settled", light("settled", "Nothing needs you")],
          ["Calm", light("calm", "Nothing needs you")],
          [
            "The top of a scrolled page",
            div()
              .relative()
              .w(270)
              .h(40)
              .overflow_hidden()
              .child(div().absolute().left(10).top(-6).child("A line on its way under the row"))
              .child(pageEdge(t, true, 270)),
          ],
        ];
      },
      { not: { chosen: "its color is its state" } },
    ),
    part(
      "A doc",
      (t, v, cx) => {
        const { blocks, codes } = v.made,
          act = { label: "Type into hq", tip: "", click: none },
          at = { column: READING, left: 40, height: 1000 };
        const half = blocks.findIndex((block) => block.kind === "code"),
          image = blocks.findIndex((block) => block.kind === "image"),
          column = (from, to, id = "doc", picture = {}) =>
            div()
              .relative()
              .w(READING)
              .ml(40)
              .children(from ? [] : [codes.ruler(cx)])
              .children(
                blocks.slice(from, to).map((block, k) =>
                  drawPiece(t, `${id}-${from + k}`, blocks, from + k, at, {
                    onLink: none,
                    picture: () => picture,
                    code:
                      block.kind === "code"
                        ? { ...codes.at("parts", block), act: block.text.startsWith("```\n") ? act : null }
                        : null,
                    copy: { on: from + k === 0, done: false, over: none, click: none },
                  }),
                ),
              );
        return [
          ["Words", column(0, half)],
          ["Code with lines too long for it, and a picture that's gone", column(half)],
          ["A picture, still loading", column(image, image + 1, "doc-loading", { loading: true })],
        ];
      },
      {
        make: () => {
          return {
            blocks: docOf(DOC).blocks,
            codes: new CodeButtons(new SectionLinks(() => "")),
          };
        },
        not: { chosen: "its button for long lines is the icon that stays lit" },
      },
    ),
    part("What changed in a doc", (t) => {
      const at = { column: 460, left: 180, height: 1000 },
        { fresh, small, found, now } = lookOf(t).marks,
        inPlace = (one) => div().relative().w(at.column).ml(at.left).child(one),
        line = (text, kind = "text") => ({ kind, text });
      // A piece as a doc shows it that was read when it said `before`.
      const says = (id, before, text, { kind = "text", wet = true } = {}) => {
        const key = `changed-${id}`,
          block = line(text, kind),
          was = whatChanged([line(before, kind)], [block]),
          { woven } = shownAs(was, 0, block),
          parts = woven?.parts ?? was.marks[0] ?? [],
          size = was.marks[0]?.map(({ from, to }) => [from, to]) ?? [],
          label = labelOf(was, 0, block);
        return inPlace(
          drawPiece(t, key, [woven?.block ?? block], 0, at, {
            onLink: none,
            marks: marksIn(t, parts, size, wet).concat(woven ? goneMarks(woven.olds) : []),
            was: Object.assign(
              (boxes, tall) =>
                notes(t, key, [...(label ? [{ y: 0, tall, label }] : []), ...notesOf(boxes)], 130, { wet }),
              { over: overMarks(t.background) },
            ),
          }),
        );
      };
      const plain = (id, text, words) =>
        inPlace(
          drawPiece(t, `changed-${id}`, [line(text)], 0, at, {
            onLink: none,
            marks: words.map(([its, look]) => [text.indexOf(its), text.indexOf(its) + its.length, look.fill, look]),
          }),
        );
      const gone = [line("- **Rain jackets** for all"), line("- Two stoves, from the [shed](a.md)")],
        section = [line("Weekends", "h2"), ...Array.from({ length: 5 }, (_, i) => line(`They count, part ${i}.`))],
        takenOut = (id, all, more = {}) =>
          inPlace(gonePart(t, `changed-${id}`, all, at, { margin: 130, fold: { open: false, press: none }, ...more })),
        [was, said] = [
          "Orders after 5pm wait, and weekends count.",
          "Orders after 3pm wait, and weekends don't count.",
        ];
      return [
        ["What changed, with what stood there crossed out before it", says("now", was, said)],
        ["The same, once you've read it", says("read", was, said, { wet: false })],
        ["A number in a list, and a box that was ticked", says("price", "- It costs $40", "- It costs $65")],
        ["", says("box", "- [ ] Book it", "- [x] Book it")],
        ["A small change", plain("small", said, [["wait,", small]])],
        ["Taken out, as it was", takenOut("gone", gone)],
        ["Taken out, with no margin beside it", takenOut("narrow", gone, { margin: 0 })],
        ["A lot taken out, folded", takenOut("long", section)],
        ["The same, open", takenOut("open", section, { fold: { open: true, press: none } })],
        [
          "Found, over what's new",
          plain("found", said, [
            ["3pm wait", fresh],
            ["wait", now],
            ["count", found],
          ]),
        ],
      ];
    }),
    part("Marks on lines of code", (t) => {
      const { found, now, lines } = lookOf(t).marks,
        word = (kind) => ({ fill: lines[kind].word });
      // Each line is [its sign, its fill's look, ...its words], where words in a pair have the mark that comes with them.
      const code = (...rows) =>
        v_flex()
          .w(420)
          .map(codeFont())
          .text_size(14)
          .children(
            rows.map(([sign, fill, ...words], i) =>
              h_flex()
                .relative()
                .h(20)
                .pl(12)
                .when(Boolean(fill), (e) =>
                  e.child(
                    lineShape(div(), { above: Boolean(rows[i - 1]?.[1]), below: Boolean(rows[i + 1]?.[1]) })
                      .absolute()
                      .top(0)
                      .bottom(0)
                      .left(CODE_LINE.side)
                      .right(CODE_LINE.side)
                      .bg(fill.fill),
                  ),
                )
                .child(div().w(16).flex_none().text_color(t.dim).child(sign))
                .children(
                  words.map((one) =>
                    typeof one === "string"
                      ? div().flex_none().whitespace_nowrap().child(one)
                      : div().relative().flex_none().child(codeMark(one[1])).child(one[0]),
                  ),
                ),
            ),
          );
      return [
        [
          "Changed lines, as one shape",
          code(
            ["", null, "export function deliveryDay(order) {"],
            ["\u2212", lines["-"], "  const last = ", ["17", word("-")], ";"],
            ["+", lines["+"], "  const last = ", ["15", word("+")], ";"],
            ["+", lines["+"], "  const day = nextMorning(order);"],
            ["", null, "}"],
          ),
        ],
        [
          "Found, the first being the one you're on",
          code(
            ["", null, "  if (", ["order", now], ".hour > last)"],
            ["+", lines["+"], "  return addDays(", ["order", found], ".at, 1);"],
          ),
        ],
        ["Picked", code(["\u2212", lines.picked, "  const icon = null;"], ["+", lines.picked, "  const icon = van;"])],
      ];
    }),
    part(
      "A group of pictures in a doc",
      (t, v, cx) => {
        const at = { column: READING, left: 40, height: 1000 };
        return [
          ["The first one", 0, []],
          ["The last one, with a comment on the first and news on the next", 3, [{ comment: true }, { fresh: true }]],
        ].map(([says, nth, marks]) => {
          const { doc, groups, pictures } = v.made(nth),
            group = groupAt(doc, 0),
            room = roomOf(
              pictures.map(({ size }) => size),
              at,
            );
          return [
            says,
            div()
              .w(READING)
              .ml(40)
              .child(
                drawPiece(t, `doc-group-${nth}`, doc.blocks, nth, at, {
                  onLink: none,
                  picture: () => pictures[nth],
                  group: groups.parts(
                    t,
                    {
                      doc,
                      group,
                      index: nth,
                      room,
                      column: READING,
                      picture: (i) => pictures[i],
                      marks: (i) => marks[i] ?? {},
                    },
                    cx,
                  ),
                }),
              ),
          ];
        });
      },
      {
        make: () => {
          const group = [0, 3].map((nth) => {
            const groups = new Groups(),
              pictures = SKIES.map(([name, width, height]) => ({
                path: `mods/tc-docs/light-${name}.svg`,
                size: { width, height },
              }));
            for (const { path } of pictures) groups.small.set(path, path);
            const doc = {
              key: `skies-${nth}`,
              blocks: docOf(SKIES.map(([name, , , says]) => `![${says}](${name}.svg)`).join("\n")).blocks,
            };
            groups.show(doc, nth);
            return { doc, groups, pictures };
          });
          return (nth) => group[nth ? 1 : 0];
        },
      },
    ),
    part(
      "A before and an after in a doc",
      (t, v) => {
        const { doc, pairs, pictures, frames } = v.made,
          at = { column: READING, left: 40, height: 1000 },
          group = groupAt(doc, 0);
        const framed = Object.assign(
          (t, el, i, more) => frames.frame(t, el, { id: `pair-${i}`, path: pictures[i].path, file: "" }, more),
          { ask: none },
        );
        return [
          [
            "Half way",
            div()
              .w(READING)
              .ml(40)
              .child(
                drawPiece(t, "doc-pair", doc.blocks, 0, at, {
                  onLink: none,
                  picture: () => pictures[0],
                  group: pairs.parts(t, {
                    doc,
                    group,
                    room: pairRoom(
                      pictures.map(({ size }) => size),
                      at,
                    ),
                    picture: (i) => pictures[i],
                    came: () => true,
                    away: false,
                    framed,
                    pinned: (_t, el) => el,
                    rest: none,
                    open: none,
                    words: () => ({}),
                  }),
                }),
              ),
          ],
          [
            "Handle pressed at the left edge, only After shown",
            div()
              .relative()
              .w(320)
              .h(180)
              .ml(40)
              .child(image(pictures[1].path).size_full())
              .child(pairName(t, "edge", "Before", 0, 0))
              .child(pairName(t, "edge", "After", 1, 320))
              .children(divider("edge", 0, 320, 180, true, none)),
          ],
        ];
      },
      {
        make: (cx) => ({
          doc: {
            key: "pair",
            blocks: docOf(
              "![Before: An agent's dot while it waits for you. It's red, and stays until you answer.](red.svg) ![After: The same dot once you did. It's green, so nothing is left to do.](green.svg)",
            ).blocks,
          },
          // Each sample is a view already, and Herdr stops one that makes more of them as it draws.
          pairs: Object.assign(new Pairs(none), { views: { prepare: none, part: (t, _key, draw) => draw(t) } }),
          frames: new Pictures(cx, none),
          pictures: WAS_AND_IS,
        }),
        not: { over: "only its handle lights up, as every button does", off: "it's never off" },
      },
    ),
    part(
      "A video in a doc, before it plays",
      (t, v) => {
        const [[name, width, height]] = SKIES,
          wide = READING / 2,
          high = Math.round((wide * height) / width),
          path = `mods/tc-docs/light-${name}.svg`;
        return [
          ["With less motion asked for, as this sheet always has it", { seconds: 8, sound: true, file: "sky.mp4" }],
          ["With no ffmpeg on the computer, so its length isn't known", { seconds: null, file: "sky.mov" }],
        ].map(([says, clip], i) => [
          says,
          v.made.frame(
            t,
            div()
              .w(wide)
              .h(high)
              .child(
                image(path)
                  .rounded(lookOf(t).corner - 1)
                  .w(wide)
                  .h(high),
              ),
            { id: `sky-${i}`, path, wide, high, clip },
          ),
        ]);
      },
      { make: () => new Clips() },
    ),
    part("A video where nothing plays it in place: a press opens it big", (t) => {
      const [[name, width, height]] = SKIES,
        path = `mods/tc-docs/light-${name}.svg`,
        small = (wide, clip) => {
          const high = Math.round((wide * height) / width);
          return div()
            .relative()
            .w(wide)
            .h(high)
            .child(image(path).w(wide).h(high).rounded(6))
            .child(clipLength(clip, wide, 6, 0));
        };
      const wide = READING / 2,
        high = Math.round((wide * height) / width),
        clip = { seconds: 72, file: "sky.mp4" };
      return [
        [
          "On a question, a request or a page of Files",
          h_flex().child(
            playsBig(
              t,
              "sky-big",
              div()
                .w(wide)
                .h(high)
                .child(image(path).w(wide).h(high).rounded(lookOf(t).corner)),
              {
                path,
                size: { width, height },
                clip,
                wide,
              },
            ),
          ),
        ],
        ["In a group", small(64, clip)],
        ["With no ffmpeg", small(64, { seconds: null })],
      ];
    }),
  ],
};

// ---- the small things again, with room beside each that kitchen-sink.mjs fills with the same pixels four times as big

const ZOOM = {
  id: "small",
  name: "Small things, four times as big",
  alone: true,
  parts: Object.entries(SMALL_THINGS).map(([kind, cells]) =>
    part(
      kind,
      (t, v) => {
        const { at, tall } = placed(cells, ROOM.wide);
        return [
          [
            "",
            div()
              .relative()
              .w(ROOM.wide)
              .h(tall)
              .children(
                cells.flatMap(({ says, w, h, draw }, i) => [
                  div()
                    .absolute()
                    .left(at[i].caption.x)
                    .top(at[i].caption.y)
                    .text_size(11)
                    .text_color(t.dim)
                    .whitespace_nowrap()
                    .child(says),
                  h_flex()
                    .absolute()
                    .left(at[i].small.x)
                    .top(at[i].small.y)
                    .w(w)
                    .h(h)
                    .justify_center()
                    .items_center()
                    .overflow_hidden()
                    .child(draw(t, v)),
                ]),
              ),
          ],
        ];
      },
      { cells },
    ),
  ),
};

// What each of a card's main buttons is for.
const FOR = {
  answer: "A question",
  open: "A doc to read",
  send: "A doc's only question",
  fill: "All its questions",
  type: "Words to type there",
  session: "A session",
  copy: "A command",
};
export const SECTIONS = [
  TOKENS,
  ICON_SET,
  BUTTONS,
  FLOATS,
  ROWS,
  WORKERS,
  QUESTIONS,
  HOMES,
  LIGHT,
  ZOOM,
  ...PAGE_SECTIONS,
];
