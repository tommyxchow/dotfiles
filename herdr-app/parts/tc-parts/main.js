// Every part our panels share (herdr-app/shared), in each state it has, drawn by the part itself with made-up words.
// For development only: `photos.sh parts` puts it in its private window, and the installer never sees it. Pages turn with
// `herdr-app do tc-parts.page=<name>`, one at a time, since Herdr stops a draw at about 50ms.
//
// An id that ends in @over or @down is held as if the pointer were on it or pressing it (../probe.js). To add a part,
// give its page a line: a name, then its states. parts.test.mjs fails for a shared file that draws and isn't here.

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Textarea, TextareaState } from "gpui-base";
import { nextCommand, theme } from "herdr";
import { ACTION_WIDTH, actionButton } from "./shared/actions.js";
import { answersStory, choiceRow } from "./shared/decided-view.js";
import { agentCard } from "./shared/agent-card.js";
import { reviewCard } from "./shared/review-card.js";
import { harnessIcon } from "./shared/app-icon.js";
import { kindIcon, linkTo } from "./shared/activity-view.js";
import { gistLines } from "./shared/gist-view.js";
import { KINDS } from "./shared/activity.js";
import { tookLine } from "./shared/took-view.js";
import { iconButton, solidButton, switcher, textButton, toggleButton } from "./shared/buttons.js";
import { followCodeFont } from "./shared/code-font.js";
import { BUBBLE, FILLED, WORDS, commentBox, commentRow, removedWords } from "./shared/comments.js";
import { field } from "./shared/field.js";
import { figures } from "./shared/figures.js";
import { clock, compact, count, day, duration, moment, thousands } from "./shared/format.js";
import { HoverCards } from "./shared/hover-card.js";
import { ICON, TEXT, UI_FONT, dress, lookOf } from "./shared/look.js";
import { pageOf as docOf } from "./shared/markdown.js";
import { Menu } from "./shared/menu.js";
import { Motion, checkOver, foldArrow, gapArrow } from "./shared/motion.js";
import { failed, notice, quoted } from "./shared/notice.js";
import { CodeButtons, SectionLinks, copyButton, drawPiece } from "./shared/page.js";
import { PAGES } from "./shared/pages.js";
import { askIn } from "./shared/red-card.js";
import { row } from "./shared/row.js";
import { named, namedLines, tipNaming } from "./shared/session-line.js";
import { formatShortcut } from "./shared/shortcut.js";
import { PALETTE, markFill } from "./shared/space-colors.js";
import { statusColor } from "./shared/status.js";
import { STATUS_PX, namedSteps, stepLine } from "./shared/steps-view.js";
import { stepsOf } from "./shared/steps.js";
import { picture } from "./shared/tab.js";
import { Tips, tipOn } from "./shared/tip.js";
import { faceOf, pathTip } from "./shared/tip-face.js";
import { lamp } from "./shared/lamp.js";
import { widthButton } from "./shared/width-switch.js";
import { WORK_STATES, stateMark, stepState } from "./shared/work-states.js";

const LONG = "customer-email-address-verification-banner",
  SENTENCE = "Which date goes on an invoice that was sent, came back, and went out again a week later?";
const HELD = "It goes once you send or clear what you typed there.",
  STORY =
    "The PC is ready. You describe a scene, and a session builds it from code and shows it to you, with nothing left to set up.";
const FILE = "mods/tc-docs/file-text.svg",
  CLAUDE = { name: "Claude Code", icon: "icons/claude.svg", tint: false };
const GIST = {
    title: "",
    says: ["The list keeps its place now"],
    points: [
      { lead: "Rows", words: "stay under the pointer while you read them, however many come in above" },
      { lead: "The count opens the list", words: "" },
    ],
    more: 0,
    state: null,
  },
  WRONG = {
    ...GIST,
    says: [],
    points: [{ lead: "Keep the list's place", words: "" }],
    more: 2,
    state: { words: "It hasn't passed since", good: false },
  };
const none = () => {},
  HOLD = ["", "@over", "@down"],
  WIDE = 640,
  NOW = Date.now();
const ago = (minutes) => ({ at: Date.now() - minutes * 60_000, by: "push" }),
  TOOK = { asked: ago(300), started: ago(180), ready: ago(60), live: ago(5) };
const DOC = `## A heading in a doc

Body text with **bold words**, \`code\` in a line and [a link](https://example.com).

### A smaller heading

- A point in a list.
- A second one, long enough to go on to another line, so the space between its lines shows beside the space between points.

1. A numbered one.

> A quote from somewhere else.

| Step | Failed | Time |
|---|---|---|
| Read | 0 | 80 ms |
| Check | 1,204 | 1.4 s |

\`\`\`js
const to = invoice.customer.email.trim();
\`\`\`

\`\`\`js title="src/customers/invoices/verification/email-banner-with-a-retry-and-a-very-long-name.test.js"
await sendTheInvoiceAgain({ to: invoice.customer.email.trim(), from: "billing@example.com", subject: "Your invoice for December" });
\`\`\`

\`\`\`diff
-  const to = invoice.email;
+  const to = invoice.customer.email.trim();
\`\`\`

\`\`\`
A note with no language, long enough to wrap, whose lines run to the box's edge under its buttons and not only beside them.

1. Read the invoices.
2. Check each one.
3. Send the ones that failed.

https://example.com/shop/actions/runs/20418834417/attempts/3/checks/check_suite_focus/20418834417/20418834417/step

Then say how many went out.
Then say how many didn't.
Then stop.
\`\`\`

![A picture that is gone](gone.png)
`;

// The five steps at each point: begun, partway, stuck, shipped with some skipped, and shipped with each thing CI can come to.
const ci = (state, says) => ({ state, says, url: null });
const STEPS = [
  ["Plan", stepsOf({ now: "plan" }), "working"],
  ["Build", stepsOf({ now: "build", done: ["plan"], expected: ["review", "uat"] }), "working"],
  ["Review, needs you", stepsOf({ now: "review", done: ["build"] }), "blocked"],
  ["UAT, went wrong", stepsOf({ now: "uat", done: ["plan", "build", "review"] }), "idle", true],
  [
    "To ship, waits on CI",
    stepsOf({ now: "shipped", done: ["plan", "build", "review"], ci: ci("running", "Waiting on GitHub for CI") }),
    "idle",
  ],
  [
    "Review, CI failed",
    stepsOf({ now: "review", done: ["plan", "build"], ci: ci("failed", "CI failed on Windows") }),
    "idle",
    true,
  ],
  ["Shipped, some skipped", stepsOf({ now: null, done: ["build"] }), "idle"],
  ...[
    ["passed", "CI passed"],
    ["running", "CI running"],
    ["failed", "CI failed on Windows"],
    ["unrun", "GitHub had no Mac for CI"],
  ].map(([state, says]) => [
    says,
    stepsOf({ now: null, done: ["plan", "build", "review", "uat"], ci: ci(state, says) }),
    "idle",
    state === "failed",
  ]),
];
const AGENT = {
  id: "full",
  name: LONG,
  icon: null,
  state: "blocked",
  now: "blocked",
  says: "Needs you since 11:20pm",
  task: "Stop the nav flicker on sign-in",
  steps: STEPS[2][1],
  doing: "Push it to main?",
  said: SENTENCE,
  context: { percent: 91, says: "Context 91% full", high: true },
  model: "Opus 5.6, high",
  work: [
    { icon: "mods/tc-docs/check.svg", color: "#66800b", says: "3 commits to push" },
    {
      icon: "mods/workspace-chrome/square-pen.svg",
      color: "#878580",
      says: "not committed",
      counts: { added: "+1,204", removed: "−40" },
    },
  ],
  did: [{ id: 1, kind: "shipped", title: "The banner asks customers to check their email", at: "3:40pm" }],
};
// `asked` counts back from the real clock, as the card does.
const REVIEW = {
  id: "review",
  name: "Show tax on the order page",
  number: 228,
  repo: "shop",
  by: "Ada Lovelace",
  added: 1204,
  removed: 41,
  files: 12,
  mine: true,
  team: null,
  asked: Date.now() - 50 * 3_600_000,
  ci: { icon: "mods/tc-side/circle-x.svg", hue: "wrong", says: "CI failed" },
};

export default class Parts extends View {
  init(_props, cx) {
    this.motion = new Motion();
    this.page = "controls";
    this.menu = new Menu("menu", cx);
    this.icons = new Menu("menu-icon", cx);
    this.open = new Menu("menu-open", cx);
    this.open.at = 1;
    this.cards = new HoverCards();
    this.links = new SectionLinks(() => "");
    this.codes = new CodeButtons(this.links);
    const box = (value) => InputState.new({ placeholder: "Search docs", ...(value && { value }) });
    this.empty = box();
    this.typed = box("invoice");
    this.long = box(`${LONG} ${LONG}`);
    this.note = TextareaState.new({ placeholder: "Add a comment" });
    this.written = TextareaState.new({ placeholder: "", value: SENTENCE });
    cx.spawn(async (cx) => {
      for (;;) {
        this.page = String(await nextCommand()).replace(/^.*=/, "");
        cx.notify();
      }
    });
  }

  // A part's name, then its states in a line that wraps, each under what it is.
  part(t, name, states) {
    return h_flex()
      .items_start()
      .gap(16)
      .child(div().w(150).flex_none().pt(7).text_color(t.dim).child(name))
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .flex_wrap()
          .items_start()
          .gap_x(18)
          .gap_y(10)
          .children(
            states.map(([says, el]) =>
              v_flex().gap(3).child(div().text_size(11).text_color(t.dim).child(says)).child(el),
            ),
          ),
      );
  }
  // The same thing at rest, pointed at and pressed. `draw` takes the end of its id.
  held(draw, says = ["Resting", "Pointed at", "Pressed"]) {
    return HOLD.map((end, i) => [says[i], draw(end)]);
  }

  controls(t) {
    // A main button is told where the pointer is on it by the pointer itself (metal.js), so these are given it.
    for (const [id, w] of [
      ["solid", 72],
      ["ends", 72],
      ["act", ACTION_WIDTH],
    ])
      for (const end of ["@over", "@down"])
        Object.assign(this.motion.key(`${id}${end}`), { x: 20, w, lit: true, down: end === "@down" });
    const icon = (name) => `mods/tc-docs/${name}.svg`,
      wide = (el) => div().w(230).child(el);
    const rows = [
      { id: "m1", label: "Open in a tab", lead: svg(FILE).size(ICON), action: none, title: "Where pages open" },
      {
        id: "m2",
        label: LONG,
        note: "from a session far away",
        checked: true,
        lead: svg(FILE).size(ICON),
        action: none,
      },
      { id: "m3", label: "Mark all read", count: "12", action: none, line: true },
      { id: "m4", label: "Only says something" },
      { id: "m5", label: "Full width", on: true, action: none },
      { id: "m6", label: "Wrap lines", on: false, action: none },
    ];
    return [
      this.part(t, "Icon button", [
        ...this.held((end) => iconButton(`icon${end}`, icon("copy"), true, t, none)),
        ["Off", iconButton("icon-off", icon("copy"), false, t, none)],
      ]),
      this.part(t, "Icon that stays lit", [
        ...this.held((end) => toggleButton(`toggle${end}`, icon("wrap-text"), false, "", t, none)),
        ["On", toggleButton("toggle-on", icon("wrap-text"), true, "", t, none)],
        ["On, pointed at", toggleButton("toggle-on@over", icon("wrap-text"), true, "", t, none)],
        ["Nothing to act on", toggleButton("toggle-faded", icon("wrap-text"), false, "", t, none, true)],
      ]),
      this.part(t, "Width switch", [
        ["Readable", widthButton(t, false, none, "width")],
        ["Full", widthButton(t, true, none, "width-on")],
      ]),
      this.part(t, "Button with words", [
        ...this.held((end) => textButton(`text${end}`, "Copy for chat", t, none)),
        ["With an icon", textButton("text-icon", "Copy", t, none, icon("copy"))],
        ["Long", textButton("text-long", LONG, t, none)],
      ]),
      this.part(
        t,
        "Quiet one",
        this.held((end) => textButton(`quiet${end}`, "Mark as done", t, none, null, true)),
      ),
      this.part(
        t,
        "Filled one",
        this.held((end) => textButton(`filled${end}`, "Open", t, none, null, false, true)),
      ),
      this.part(t, "Solid button", [
        ...this.held((end) => solidButton(`solid${end}`, "Answer", t, none)),
        ["Off", solidButton("solid-off", "Send", t, none, true)],
        ["Long", solidButton("solid-long", "Send to nav-flicker", t, none)],
      ]),
      this.part(t, "Solid button that ends work", [
        ...this.held((end) => solidButton(`ends${end}`, "Close", t, none, false, true)),
        ["Off", solidButton("ends-off", "Closing…", t, none, true)],
      ]),
      this.part(t, "Main button of a card", [
        ...this.held((end) => actionButton(t, `act${end}`, "answer", none)),
        ["Under another", actionButton(t, "act-quiet", "session", none, { quiet: true })],
        ["Just pressed", actionButton(t, "act-now", "copy", none, { now: "Copied" })],
      ]),
      this.part(t, "Switch of a few", [
        [
          "Two",
          switcher(
            "two",
            [
              { id: "a", label: "By day" },
              { id: "b", label: "By kind" },
            ],
            "a",
            t,
            none,
          ),
        ],
        [
          "Three",
          switcher(
            "three",
            [
              { id: "a", label: "Branch" },
              { id: "b@over", label: "Uncommitted" },
              { id: "c", label: "Last commit" },
            ],
            "c",
            t,
            none,
          ),
        ],
        [
          "Icons",
          switcher(
            "icons",
            [
              { id: "a", label: "", icon: icon("list") },
              { id: "b", label: "", icon: FILE },
            ],
            "b",
            t,
            none,
          ),
        ],
      ]),
      this.part(t, "Text box", [
        ["Empty", wide(field(t, "f1", this.empty, false))],
        ["Pointed at", wide(field(t, "f2@over", this.empty, false))],
        ["Has the keyboard", wide(field(t, "f3", this.empty, true))],
        ["Typed, one found", wide(field(t, "f4", this.typed, true, { note: "1 of 12", clear: none }))],
        ["Nothing found", wide(field(t, "f5", this.typed, false, { note: "None", tone: t.error_words, clear: none }))],
        ["Long", wide(field(t, "f6", this.long, false, { clear: none }))],
      ]),
      this.part(t, "Box for a comment", [
        ["Empty", this.box(t, "c1", this.note, false)],
        ["Has the keyboard", this.box(t, "c2", this.written, true)],
      ]),
      this.part(t, "Menu", [
        ["Its button", this.menu.render(t, "View", rows, { width: 240 })],
        ["Its icon button", this.icons.render(t, svg(icon("wrap-text")).size(ICON), rows, { width: 240, icon: true })],
        ["Open, on the second row", this.open.list(t, rows, 260)],
      ]),
      this.part(t, "Tooltip", [
        [
          "",
          h_flex()
            .id("tip-short")
            .h(28)
            .items_center()
            .text_color(t.muted)
            .map(tipOn(t, "tip-short", "Copy a link to this section"))
            .child("Pointed at: a few words"),
        ],
      ]),
    ];
  }
  // Every kind of tooltip, drawn as it is over a control and without one, since only one shows at a time.
  tips(t) {
    const tip = (words, opts) => div().map(faceOf(t, words, opts).boxed(true)),
      app = [{ name: "nav-flicker", app: CLAUDE }];
    return [
      this.part(t, "A few words", [
        ["An icon's name", tip("Split right")],
        ["With its keys", tip({ title: "Search or run", keys: ["Ctrl", "⇧", "P"] })],
        ["Who gets it", tip("Sends 41a 42b to nav-flicker", tipNaming(t, app))],
        [
          "With counts",
          tip({
            title: "Not committed yet",
            ends: [
              { text: "+1,204", color: t.added_words },
              { text: "−40", color: t.removed },
            ],
          }),
        ],
        ["A status", tip({ title: "CI passed on the last push", icon: "mods/tc-docs/check.svg", color: t.finished })],
      ]),
      this.part(t, "A line and why", [
        ["What a press does", tip({ title: "Mark as read", under: "Changed since you read it" })],
        ["What it waits for", tip({ title: "Waits for nav-flicker to be free", under: HELD })],
        [
          "What's in the way",
          tip({
            title: "Can't show this plan",
            icon: "mods/tc-side/triangle-alert.svg",
            color: t.needs,
            under: "No such file. This session named it as its plan.",
          }),
        ],
      ]),
      this.part(t, "In full", [
        ["A name", tip(SENTENCE)],
        ["Two sentences", tip(STORY)],
        ["A file", tip(pathTip("herdr-app/mods/tc-changes/reader-view.test.mjs"))],
        ["A file that moved", tip(pathTip("shared/tip-face.js", "shared/tip.js"))],
        ["A command", tip({ code: "git log --oneline --decorate -- herdr-app/shared/tip.js" })],
      ]),
      this.part(t, "Facts to look up", [
        ["A moment", tip({ title: "8 minutes ago", under: "Wednesday, December 23 at 10:39pm" })],
        [
          "How it stands",
          tip({
            title: "Pull request #12",
            rows: [
              { label: "Review", value: "approved", color: t.finished_words, icon: "mods/tc-side/check-bold.svg" },
              { label: "CI", value: "failed", color: t.error_words, icon: "mods/tc-side/circle-x.svg" },
            ],
          }),
        ],
      ]),
    ];
  }
  box(t, id, input, focused) {
    return commentBox(div().id(id).relative().w(300).p(10), t, focused).child(
      Textarea.new(input).w_full().text_size(WORDS).text_color(t.foreground),
    );
  }

  rows(t) {
    const inRow = (end, on, words = "nav-flicker") =>
      row(t, on)
        .id(`row-${end || "rest"}${on ? "on" : ""}${end}`)
        .w(240)
        .child(svg(FILE).size(ICON).flex_none().text_color(t.muted))
        .child(div().flex_1().min_w(0).truncate().child(words))
        .child(div().flex_none().text_color(t.dim).child("3:40pm"));
    const line = (el) => div().w(280).child(el),
      ago = (hours) => NOW - hours * 3_600_000,
      words = (says) => div().child(says);
    return [
      this.part(t, "Row of a list", [
        ...this.held((end) => inRow(end, false)),
        ["Selected", inRow("", true)],
        ["Selected, pointed at", inRow("@over", true)],
        ["Long", inRow("-long", false, LONG)],
      ]),
      this.part(t, "Line for a list with none", [
        ["Loading", line(notice("Loading changes…", t.dim))],
        ["Empty", line(notice("No files here", t.dim))],
        [
          "Nothing matches",
          line(notice(`No docs match ${quoted(LONG)}`, t.dim, textButton("clear", "Clear the search", t, none))),
        ],
        [
          "Failed",
          line(
            notice(
              failed("Couldn't load the docs", new Error("no such folder")),
              t.error_words,
              textButton("again", "Try again", t, none),
            ),
          ),
        ],
      ]),
      this.part(t, "Harness icon", [
        ["Running", h_flex().children(harnessIcon(t, "h1", CLAUDE, true))],
        ["Closed", h_flex().children(harnessIcon(t, "h2", CLAUDE, false))],
      ]),
      this.part(t, "Session named in words", [
        ["In a line", h_flex().children(named(t, "Send to nav-flicker", [{ name: "nav-flicker", app: CLAUDE }]))],
        [
          "Wraps",
          div()
            .w(230)
            .child(
              namedLines(
                t,
                "nav-flicker has closed, so HQ gets these.",
                ["nav-flicker", "HQ"].map((name) => ({ name, app: CLAUDE })),
              ),
            ),
        ],
        ["Not known", h_flex().children(named(t, "Send to nav-flicker", [{ name: "nav-flicker", app: null }]))],
      ]),
      this.part(
        t,
        "Page icons",
        PAGES.map(({ name, icon }) => [name, picture({ icon, tint: true }, t.muted)]),
      ),
      this.part(
        t,
        "State",
        WORK_STATES.map(({ id, name }) => [name, h_flex().h(14).items_center().child(stateMark(t, id))]),
      ),
      this.part(
        t,
        "Kind of entry",
        KINDS.map(({ id, says }) => [says, kindIcon(t, id)]),
      ),
      this.part(
        t,
        "Space color",
        PALETTE.map(([color]) => [color, div().size(10).rounded(3).bg(markFill(t, color))]),
      ),
      this.part(
        t,
        "Git status",
        ["A", "M", "D", "R", "U"].map((status) => [status, div().text_color(statusColor(status, t)).child(status)]),
      ),
      this.part(t, "Line counts", [
        ["Added", div().text_color(t.added_words).child(figures("+1,204", TEXT))],
        ["Removed", div().text_color(t.removed).child(figures("−40", TEXT))],
        ["Amber words", div().text_color(t.nearly_full_words).child("91% of 200K")],
      ]),
      this.part(
        t,
        "Steps in a row",
        STEPS.map(([says, steps, status, wrong], i) => [
          says,
          stepLine(t, `s${i}`, steps, stepState(status, wrong), STATUS_PX),
        ]),
      ),
      this.part(
        t,
        "Steps with names",
        STEPS.map(([says, steps, status, wrong], i) => [
          says,
          div()
            .w(310)
            .child(namedSteps(t, `n${i}`, steps, stepState(status, wrong), 310)),
        ]),
      ),
      this.part(t, "When", [
        ["Today", words(clock(NOW))],
        ["Yesterday", words(day(ago(24)))],
        ["With its time", words(day(ago(24), { time: true }))],
        ["This week", words(day(ago(80)))],
        ["Older", words(day(ago(24 * 40)))],
        ["In full", words(moment(NOW))],
      ]),
      this.part(t, "How long", [
        ["Short", words(duration(180_000))],
        ["Hours", words(duration(6_480_000))],
        ["Days", words(duration(200_000_000))],
        ["In a sentence", words(duration(180_000, { words: true }))],
      ]),
      this.part(t, "How many", [
        ["One", words(count(1, "file"))],
        ["Thousands", words(count(1204, "file"))],
        ["Alone", words(thousands(1204))],
        ["Tight", words([950, 1204, 12_000, 1_240_000].map(compact).join("  "))],
        ["Tabular", figures("1,111  8,888", TEXT)],
      ]),
      this.part(t, "Keys", [
        ["Windows", words(formatShortcut("ctrl-shift-p", false))],
        ["macOS", words(formatShortcut("cmd-shift-p", true))],
      ]),
      this.part(t, "Check, and arrows", [
        ["Before", checkOver(t, "k1", FILE, false)],
        ["Done", checkOver(t, "k2", FILE, true)],
        ["Copy", copyButton(t, "k3", { on: true, done: false, click: none }, "")],
        ["Copied", copyButton(t, "k4", { on: true, done: true, click: none }, "")],
        ["Shut", foldArrow(t, "k5", false)],
        ["Open", foldArrow(t, "k6", true)],
        ["Lines hidden", gapArrow(t, "k7", false)],
        ["Lines shown", gapArrow(t, "k8", true)],
      ]),
      this.part(
        t,
        "Link",
        this.held((end) => linkTo(t, `link${end}`, "7f417ed", "", none)),
      ),
    ];
  }

  boxes(t) {
    const surface = (el) =>
      v_flex()
        .w(340)
        .px(14)
        .py(12)
        .rounded(lookOf(t).box)
        .border_1()
        .border_color(lookOf(t).line)
        .bg(t.popover)
        .line_height(1.45)
        .child(el);
    const facts = {
        ...AGENT,
        icon: picture(CLAUDE),
        did: AGENT.did.map((one) => ({ ...one, icon: kindIcon(t, one.kind) })),
      },
      bare = { id: "bare", name: "nav-flicker" };
    const said = (text) => div().line_height("19px").child(text),
      at = { wide: 16, high: 19, gap: 6 },
      pick = { letter: "a", words: "The day it was first sent", won: true },
      lost = { letter: "b", words: "The day it was sent again", won: false };
    const entry = {
      title: "Stop the nav flicker on sign-in",
      more: "20. What shows while it waits? Picked a, the nav's own shape. Over b, an empty bar; c, the old links.",
      answers: [
        { id: "20", key: "20", title: "What shows while it waits?", pick: "a", says: "the nav's own shape", note: "" },
      ],
    };
    const ask = (words) =>
      v_flex()
        .w(340)
        .children(askIn(t, words, 340).lines);
    const light = (id, hue, waiting) =>
      div()
        .relative()
        .w(200)
        .h(60)
        .overflow_hidden()
        .child(lamp(t, id, { hue, waiting, x: 40, reach: 100 }))
        .child(div().p(8).child("Words on it"));
    return [
      this.part(t, "Card about an agent", [
        ["Everything known", surface(agentCard(t, facts))],
        ["Only a name", surface(agentCard(t, bare))],
        [
          "At work",
          surface(
            agentCard(t, {
              id: "work",
              name: "nav-flicker",
              state: "working",
              says: "Working",
              doing: "Running the tests",
              context: { percent: 12, says: "Context 12% full" },
            }),
          ),
        ],
      ]),
      this.part(t, "Card about a review", [
        ["Asked of you", surface(reviewCard(t, REVIEW))],
        [
          "Of a team, with no CI",
          surface(
            reviewCard(t, { ...REVIEW, id: "team", removed: 0, files: 1, ci: null, mine: false, team: "Payments" }),
          ),
        ],
      ]),
      this.part(t, "Hover card", [
        [
          "Held open, under its row",
          this.cards.card("hovered", t, h_flex().h(28).child("A row"), div().child("What the row has no room for."), {
            below: true,
          }),
        ],
      ]),
      div().h(60),
      this.part(t, "What a red card asks", [
        ["Short", ask("Push it to main?")],
        [
          "Two lines, then cut",
          ask(
            "Should the export stop at the first invoice it can't read, or skip it, write its number down and go on to the next one until it has been through all 1,204?",
          ),
        ],
      ]),
      this.part(t, "What you picked", [
        [
          "One that won",
          div()
            .w(300)
            .child(choiceRow(t, pick, at, said)),
        ],
        [
          "One that lost",
          div()
            .w(300)
            .child(choiceRow(t, lost, at, said)),
        ],
      ]),
      this.part(t, "Its story", [["In Activity", div().w(340).child(answersStory(t, entry))]]),
      this.part(t, "Its gist", [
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
      ]),
      this.part(t, "How long it took", [["What shipped", v_flex().children(tookLine(t, "took", { took: TOOK }))]]),
      this.part(t, "Comment", [
        [
          "One you wrote",
          commentRow(h_flex(), FILLED, t.focus)
            .w(340)
            .child(div().flex_1().min_w(0).text_color(t.foreground).child(SENTENCE)),
        ],
        [
          "Removed",
          commentRow(h_flex(), BUBBLE, t.dim)
            .w(340)
            .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(removedWords(SENTENCE))),
        ],
      ]),
      this.part(t, "The light over a page", [
        ["One waits", light("lamp-one", "needs", 1)],
        ["Five wait", light("lamp-five", "needs", 5)],
        ["Nothing does", light("lamp-none", "clear")],
      ]),
    ];
  }

  reading(t, cx) {
    const { blocks } = docOf(DOC),
      act = { label: "Type into hq", tip: "", click: none },
      code = (block) => ({ ...this.codes.at("parts", block), act: block.text.startsWith("```\n") ? act : null });
    return [
      div()
        .relative()
        .w(WIDE)
        .ml(166)
        .child(this.codes.ruler(cx))
        .children(
          blocks.map((block, i) =>
            drawPiece(
              t,
              `doc-${i}`,
              blocks,
              i,
              { column: WIDE, left: 40, height: 1000 },
              {
                onLink: none,
                picture: () => ({}),
                code: block.kind === "code" ? code(block) : null,
                copy: { on: i === 0, done: false, over: none, click: none },
              },
            ),
          ),
        )
        // As Activity and Changes draw one, with nothing to press.
        .child(
          drawPiece(
            t,
            "doc-shown",
            blocks,
            blocks.findLastIndex((block) => block.kind === "code"),
            { column: WIDE, left: 40, height: 1000 },
            { onLink: none, picture: () => ({}) },
          ),
        ),
    ];
  }

  render(cx) {
    return this.motion.drawing(cx, () => {
      const t = dress(this.motion.on(theme(), cx));
      // Its tooltip is held up, since one opens only for a real pointer.
      const tips = (this.motion.tips ??= new Tips());
      tips.on = tips.want = "tip-short";
      tips.up = tips.warm = true;
      tips.drawn.add("tip-short");
      followCodeFont(cx);
      for (const id of globalThis.partsProbe?.drawn.keys() ?? [])
        if (/@(over|down)$/.test(id)) this.motion.over.add(id);
      const page = this[this.page] ? this.page : "controls";
      return v_flex()
        .id("parts")
        .size_full()
        .overflow_y_scroll()
        .bg(t.background)
        .p(24)
        .gap(18)
        .font_family(UI_FONT)
        .text_size(TEXT)
        .text_color(t.foreground)
        .children(this[page](t, cx));
    });
  }
}
