// What moves in our UI, a line for each, for film.mjs to press and look at. A new thing that moves is a line here: film.test.mjs fails for a call
// to our motion that no line has in its `moves`, unless `STILL` says why it isn't filmed.
//
// { name, scene, open, close, half, moves } where `open`, `close` and `half` (pressed again halfway, as `close` unless it says, or null) are lists of
// [id, how, event, ms later]: the pointer goes where that id is drawn and presses, or with "hover" only stays there. "run" is a window command. In an
// id, `{nav-flicker}` is that session's terminal and a * any words. In place of one, `at:x,y` presses there, for a list that hears it as a whole, `to:x,y` only goes there, `key:escape` is a key, and `board:ten` has HQ's board say that (BOARDS). And what's so on purpose:
//   waits    it starts by itself a while after the press     atOnce   it changes at once, which is no jump
//   stays    it isn't as before once it's closed             panel    another part of the window than its scene's may move
//   isOpen   the first press closes it                       wide     all beside it gets another width, so nothing there stays put
//   swaps    [x, y, width, height] where all is another thing once it's picked, in place of all under what's pressed
//   follows  the list has next to no room under it, so what's over it goes up
//   still    nothing at all may move, also not under it
//   full     ms until it's at rest, when that's over 700     view     [x, y, width, height] of the window for a clip of it
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const page = (name, ...more) => ({ panel: "page", before: [[`tc-docs.${name}`], ...more] }),
  panel = (child) => ({
    panel: "right",
    before: [
      ["tc-docs.page=home"],
      ["layout.show", "--id", "panel"],
      ["layout.resize", "--id", "panel", "--px", "600"],
      ["layout.select", "--stack", "panel-body", "--child", child],
    ],
    after: [["layout.hide", "--id", "panel"]],
    settles: 2500,
  });
const GUIDE = "~/docs/releases/guide.md";
// How the window stands for the lines in it. `before` and `after` are window commands, `ready` does what takes more, and `each`
// comes before every line of it.
export const SCENES = {
  // `pets` is for a page they're on, which are never at rest.
  home: { ...page("page=home"), pets: true },
  // Home's requests, which are under its first screen.
  requests: { ...page("page=home"), pets: true, ready: ({ wheel }) => wheel("840 600", -12) },
  board: {
    ...page("page=home"),
    pets: true,
    async ready({ wheel, press, sleep }) {
      await wheel("840 600", -12);
      await sleep(600);
      await press("asked-as-board");
    },
  },
  agents: page("page=agents"),
  activity: page("page=activity"),
  analytics: page("page=analytics"),
  docs: page("home"),
  doc: page("open=nav-flicker/plan.md"),
  // Today, down where the line over the rest of the day is.
  today: {
    ...page("page=docs", ["tc-docs.press=open=~/docs/today/plan.md"]),
    ready: ({ wheel }) => wheel("840 600", -60),
  },
  comments: {
    ...page("open=releases/guide.md"),
    // A comment on its first lines, with an answer, so what opens there has the rest of the doc under it.
    async ready({ press, type, app, shared, sleep }) {
      await app("do", "tc-docs.comment=open 0");
      await sleep(600);
      await type("Why first?");
      await press("comment-add");
      await sleep(500);
      const [first] = shared("tc.docs.comments")?.[GUIDE]?.list ?? [];
      if (!first) throw new Error("parts/moves.js: the comment to answer wasn't kept");
      await app("do", `tc-docs.reply=${first.id}@{nav-flicker} Since the note waits for it.`);
    },
  },
  files: panel("files"),
  changes: panel("changes"),
  // Late, since a press here that misses opens an agent. Its list back at its top each time, since a press on a heading at its foot scrolls to that.
  side: { ...page("page=analytics"), panel: "side", each: ({ wheel }) => wheel("220 700", 40) },
  // The sidebar with more in its Inbox than there's room for.
  decided: {
    ...page("page=analytics"),
    panel: "side",
    ready: ({ board }) => board(10),
    each: ({ wheel }) => wheel("220 700", 40),
  },
};

// What HQ's board says for the lines that need more than the made-up home's: numbers of one, two and three digits together, a name of two lines,
// and more under one line than there's room for.
const asked = (n, who, says) => `- **${n}.** ${who}: ${says}`,
  decided = (many) => [
    "# Board\n\n## Needs you\n",
    asked(
      41,
      "invoice-export",
      "which date goes on a resent invoice? (a, pick: the day it was first sent / b: the day it was sent again).",
    ),
    ...Array.from({ length: many }, (_, i) => {
      const n = [8, 98, 104][i] ?? 200 + i,
        long = i === 1 ? " when it goes out again to somebody who has moved in the meantime" : "";
      return asked(
        n,
        "invoice-export (live now)",
        `which paper does letter ${n} go on${long}? a (pick) cream / b white.`,
      );
    }),
  ];
export const BOARDS = Object.fromEntries([9, 10, 99, 100].map((many) => [many, `${decided(many).join("\n")}\n`]));

const hover = (id) => ({ open: [[id, "hover"]], close: [["to:1590,990"]], half: null, waits: true, full: 1200 }),
  menu = (id) => ({ open: [[id]], close: [["key:escape"]], half: null }),
  run = (...open) => [open[0], "run", open[1] ?? {}],
  either = (a, b) => ({ open: [[a]], close: [[b]] });
export const MOVES = [
  // What HQ writes, under a line of the Inbox and as it writes another
  {
    name: "decided-for-you",
    scene: "decided",
    open: [["section-decided"]],
    close: [["section-decided"]],
    moves: [],
  },
  {
    name: "decided-ten",
    scene: "decided",
    open: [["board:9"]],
    close: [["board:10"]],
    half: null,
    still: true,
    full: 2500,
    moves: [],
  },
  {
    name: "decided-hundred",
    scene: "decided",
    open: [["board:100"]],
    close: [["board:99"]],
    half: null,
    still: true,
    full: 2500,
    moves: [],
  },
  // The sidebar
  {
    name: "sidebar-group",
    isOpen: true,
    scene: "side",
    open: [["agent-section-status-blocked"]],
    moves: ["mods/tc-side/agents.js fold `rows-${id}`", "mods/tc-side/agents.js fold `rows-${group.id}`"],
  },
  {
    name: "sidebar-agents",
    view: [0, 440, 444, 520],
    isOpen: true,
    scene: "side",
    open: [["section-agents"]],
    moves: ["mods/tc-side/main.js fold this.part"],
  },
  {
    name: "sidebar-cloud", // Unpushed and Activity fold as it does.
    scene: "side",
    open: [["section-cloud"]],
    half: null,
    moves: [
      "mods/tc-side/sections.js fold `rows-${id}`",
      "mods/tc-side/main.js sprung block.h(under.off ? this.goes.from - und",
    ],
  },
  { name: "sidebar-unpushed", scene: "side", open: [["section-folder*"]], half: null, moves: [] },
  { name: "sidebar-activity", scene: "side", open: [["section-activity*"]], half: null, moves: [] },
  { name: "sidebar-working", isOpen: true, scene: "side", open: [["agent-section-status-working"]], moves: [] },
  {
    name: "sidebar-fold",
    scene: "side",
    open: [["sheet-sidebar-toggle"]],
    panel: "all",
    atOnce: true,
    wide: true,
    moves: ['shared/nav-button.js transition "opacity"', "shared/nav-button.js transition side"],
  },
  {
    name: "inbox",
    isOpen: true,
    scene: "side",
    open: [["at:120,75"]],
    half: null,
    moves: ["mods/tc-side/inbox.js fold ALL"],
  },
  {
    name: "inbox-decided",
    scene: "side",
    open: [["section-decided"]],
    half: null,
    moves: [
      "mods/tc-side/inbox.js fold PAST",
      "mods/tc-side/reads-row.js fold READS_FOLD",
      'mods/tc-side/sections.js transition "height"',
    ],
  },
  {
    name: "inbox-question",
    scene: "side",
    open: [["question-row-41"]],
    moves: [
      "mods/tc-side/inbox.js fold name",
      "mods/tc-side/inbox.js fold shut",
      "mods/tc-side/inbox.js fold this.drawnFolds",
      "mods/tc-side/inbox.js fold `choices-${name}`",
    ],
  },
  // Cards, tooltips and menus
  {
    name: "card-agent",
    scene: "side",
    ...hover("agent-{nav-flicker}"),
    panel: "all",
    moves: ["shared/hover-card.js pop v_flex("],
  },
  { name: "card-plan", scene: "side", ...hover("ring-limit"), panel: "all", moves: [] },
  { name: "card-computer", scene: "side", ...hover("ring-computer"), panel: "all", moves: [] },
  {
    name: "card-next-ring",
    scene: "side",
    ...hover("ring-limit"),
    half: null,
    open: [
      ["ring-limit", "hover"],
      ["ring-computer", "hover"],
    ],
    panel: "all",
    moves: [],
  },
  { name: "tooltip", scene: "side", ...hover("sheet-search"), panel: "all", moves: ["shared/tip.js pop div("] },
  { name: "menu-date", scene: "activity", ...menu("activity-date-button"), moves: ["shared/menu.js pop v_flex("] },
  { name: "menu-session", scene: "files", ...menu("session-menu-button"), moves: [] },
  { name: "menu-tabs", scene: "activity", ...menu("tab-list"), panel: "all", moves: ["shared/open-menu.js pop el"] },
  {
    name: "search",
    scene: "activity",
    open: [run("mod.open", { name: "tc-search" })],
    close: [run("overlay.close")],
    panel: "all",
    atOnce: true,
    moves: [],
  },
  // Home
  {
    name: "home-by-project",
    scene: "home",
    ...either("agents-by-project", "agents-by-together"),
    atOnce: true,
    moves: [],
  },
  {
    name: "home-needs",
    scene: "home",
    open: [["needs-question 41*-card"]],
    close: [["needs-agent {nav-flicker}-card"]],
    // One closes as the other opens, so all between the two moves.
    swaps: [470, 180, 800, 820],
    half: null,
    moves: ["mods/tc-docs/home-needs.js swap `open-${own.open}`"],
  },
  {
    name: "home-group",
    isOpen: true,
    scene: "requests",
    open: [["asked-group-working"]],
    moves: ["mods/tc-docs/home-asked.js fold name"],
  },
  // One whose title is a line, shut and open: nothing of it may move.
  { name: "home-request-short", scene: "requests", open: [["asked-3"]], moves: [] },
  {
    name: "home-request",
    view: [470, 640, 780, 350],
    scene: "requests",
    open: [["asked-2"]],
    moves: [
      "mods/tc-docs/home-asked.js fold by",
      "mods/tc-docs/asked-one.js fold part",
      "mods/tc-docs/asked-one.js eases `${id}-title`",
    ],
  },
  {
    name: "home-requests-as",
    scene: "requests",
    ...either("asked-as-board", "asked-as-list"),
    atOnce: true,
    moves: ["shared/buttons.js slid h_flex(", "shared/buttons.js slid div(", 'shared/buttons.js transition "opacity"'],
  },
  { name: "board-card", scene: "board", open: [["asked-2"]], moves: ["mods/tc-docs/board-view.js fold id"] },
  // Agents, Activity and Analytics
  {
    name: "agents-by-project",
    scene: "agents",
    ...either("agents-by-project", "agents-by-together"),
    atOnce: true,
    moves: [],
  },
  {
    name: "activity-as",
    scene: "activity",
    ...either("activity-view-week", "activity-view-day"),
    atOnce: true,
    moves: [],
  },
  {
    name: "activity-find",
    scene: "activity",
    open: [["activity-find-open"]],
    close: [["key:escape"]],
    half: null,
    moves: ['shared/fold-field.js transition "width"'],
  },
  {
    name: "activity-entry",
    scene: "activity",
    open: [["entry-2026*tax-rules@shop"]],
    moves: ["mods/tc-docs/activity-page.js eases `${id}-details`"],
  },
  {
    name: "activity-month",
    scene: "activity",
    ...either("activity-view-month", "activity-view-day"),
    atOnce: true,
    moves: [],
  },
  {
    name: "analytics-view",
    scene: "analytics",
    ...either("analytics-view-models", "analytics-view-overview"),
    atOnce: true,
    moves: [],
  },
  {
    name: "analytics-range",
    scene: "analytics",
    ...either("analytics-period-month", "analytics-period-week"),
    atOnce: true,
    moves: [],
  },
  {
    name: "requests-timeline",
    scene: "requests",
    ...either("asked-as-timeline", "asked-as-list"),
    swaps: [470, 480, 780, 520],
    atOnce: true,
    moves: [],
  },
  {
    name: "analytics-split",
    scene: "analytics",
    ...either("analytics-split-project", "analytics-split-who"),
    atOnce: true,
    moves: [],
  },
  // Docs
  { name: "docs-group", scene: "docs", open: [["more-working"]], moves: ["mods/tc-docs/main.js fold path"] },
  // In the ⋯ of the row over the page, which is a view of its own.
  {
    name: "docs-by",
    scene: "docs",
    open: [run("tc-docs.press=view=kind")],
    close: [run("tc-docs.press=view=day")],
    atOnce: true,
    moves: [],
  },
  {
    name: "today-tab",
    scene: "docs",
    // The tab lives in the page header's own view, outside the probe. Send the same command it does.
    open: [run("tc-docs.press=open=~/docs/today/plan.md")],
    close: [run("tc-docs.home")],
    atOnce: true,
    moves: [],
  },
  {
    name: "page-turns",
    scene: "docs",
    open: [run("tc-docs.open=tax-rules/plan.md")],
    close: [run("tc-docs.home")],
    atOnce: true,
    moves: ["mods/tc-docs/main.js arrives way"],
  },
  {
    name: "forward-comes",
    scene: "doc",
    open: [run("tc-docs.press=back")],
    close: [run("tc-docs.press=forward")],
    atOnce: true,
    moves: ['shared/page-bar.js transition "opacity"'],
  },
  {
    name: "doc-contents",
    scene: "doc",
    open: [run("tc-docs.contents")],
    moves: ['mods/tc-docs/main.js aside "contents"', "mods/tc-docs/main.js pop el"],
  },
  {
    name: "doc-choice",
    scene: "doc",
    ...either("choice-*-b", "choice-*-b"),
    atOnce: true,
    stays: true,
    moves: ['shared/choice-letter.js transition "opacity"'],
  },
  {
    name: "love",
    scene: "comments",
    ...either("whole-love", "whole-love"),
    moves: ["mods/tc-docs/quick-marks.js swap t"],
  },
  {
    name: "comment",
    scene: "doc",
    open: [run("tc-docs.comment=open 1")],
    half: null,
    close: [["comment-cancel"]],
    moves: ["mods/tc-docs/comments.js eases isThread && !whole ? inCard(place"],
  },
  {
    name: "reply",
    view: [660, 220, 700, 330],
    scene: "comments",
    open: [["answer-back-*-0"]],
    half: null, // Cancel is still on its way then, and a press that misses leaves it open.
    close: [["comment-cancel"]],
    moves: [],
  },
  // Files and Changes
  { name: "files-as", scene: "files", ...either("view-search", "view-files"), atOnce: true, moves: [] },
  { name: "files-folder", scene: "files", open: [["at:1060,146"]], moves: ["mods/tc-files/main.js fold name"] },
  { name: "changes-as", scene: "changes", ...either("view-list", "view-reader"), atOnce: true, moves: [] },
  {
    name: "changes-line",
    scene: "changes",
    open: [["code-src/invoice.js*|0"]],
    moves: ["mods/tc-changes/deeper.js fold NAME"],
  },
];

// What has no line, by why.
const UNFILMED = {
  "the made-up docs have no older versions, so no doc there has a list of updates to open": [
    'mods/tc-docs/main.js fold "updates-rest"',
  ],
  "the made-up docs have no picture with a long list: it folds as every list does": [
    "mods/tc-docs/comments.js fold `comments-${seat}`",
  ],
  "not filmed yet: the page goes back to Day before it can be pressed": [
    "mods/tc-docs/activity-calendar.js fold `activity-ran-${was}`",
    "mods/tc-docs/activity-calendar.js fold `activity-ran-${day}`",
  ],
  "a number that rolls within its own slot, as HQ ships something, and nothing beside it moves": [
    'shared/rolling.js transition "top"',
  ],
  "it isn't motion: the name of another thing": ["mods/tc-files/editing.js swap old"],
  "it only fades where it stands, or a mark on something fades in, so nothing changes place": [
    'shared/beside.js transition "opacity"',
    'shared/finish.js transition "opacity"',
    'shared/landing.js transition "opacity"',
    "shared/landing.js fadedIn v_flex(",
    'shared/metal.js transition "opacity"',
    'shared/notices.js transition "opacity"',
    "shared/page-bar.js swap t",
    'shared/page-edge.js transition "opacity"',
    'shared/page.js transition "opacity"',
    "shared/page.js loadedIn h_flex(",
    'shared/pairs.js transition "opacity"',
    "shared/pairs.js loadedIn div(",
    "shared/pick-rows.js swap t",
    'shared/plays.js transition "opacity"',
    'shared/plays.js transition "top"',
    'shared/scroll-bar.js transition "opacity"',
    'shared/skeleton.js transition "opacity"',
    'shared/slides.js transition "opacity"',
    'shared/soft-marks.js transition "opacity"',
    "mods/tc-changes/main.js swap t",
    'mods/tc-docs/figure-moves.js transition "opacity"',
    'mods/tc-docs/clip.js transition "opacity"',
    'mods/tc-docs/glow.js transition "opacity"',
    'mods/tc-docs/home-agents.js transition "opacity"',
    'mods/tc-docs/home-needs.js transition "opacity"',
    'mods/tc-docs/home-skeleton.js transition "opacity"',
    'mods/tc-docs/image-view.js transition "opacity"',
    "mods/tc-docs/image-view.js fadedIn div(",
    'mods/tc-docs/main.js transition "opacity"',
    "mods/tc-docs/main.js swap t",
    'mods/tc-docs/pictures.js transition "opacity"',
    'mods/tc-docs/pins.js transition "opacity"',
    'mods/tc-docs/question-pictures.js transition "opacity"',
    "mods/tc-docs/today-front.js loadedIn div(",
    'mods/tc-side/confetti.js transition "opacity"',
    'mods/tc-side/inbox.js transition "opacity"',
    "mods/tc-side/main.js swap t",
    'mods/tc-side/parts.js transition "opacity"',
    'mods/tc-side/hills-alive.js transition "opacity"',
    'mods/tc-side/hills-strip.js transition "opacity"',
    'mods/tc-tabs/strip-notice.js transition "opacity"',
  ],
  "nobody presses it: it's the hills, the pets, what they wear and a session's steps, which move by a clock of their own":
    [
      'mods/tc-docs/figure-moves.js transition "top"',
      "shared/steps-view.js transition side",
      'shared/steps-view.js transition "opacity"',
      'mods/tc-docs/home-agents.js transition "height"',
      'mods/tc-docs/home-agents.js transition "left"',
      'mods/tc-docs/home-agents.js transition "top"',
      'mods/tc-docs/home-land.js transition "left"',
      'mods/tc-docs/home-land.js transition "top"',
      'mods/tc-docs/parade.js transition "left"',
      'mods/tc-side/shipped-card.js transition "top"',
      'mods/tc-side/hills-strip.js transition "left"',
      'mods/tc-side/hills-strip.js transition "top"',
      "mods/tc-side/hills-strip.js pop div(",
    ],
  "it's for something finished, sent or new, which comes by itself or once and can't be closed again": [
    "shared/landing.js sprung div(",
    'shared/limit-bars.js transition "width"',
    "mods/tc-docs/answers.js fold id",
    "mods/tc-docs/asked-one.js fold `${id}-low`",
    "mods/tc-docs/board-view.js fold `${list}-${card.key}`",
    "mods/tc-docs/board-view.js leaving list",
    "mods/tc-docs/home-asked.js fold `asked-group-${NEWS}-gone`",
    "mods/tc-docs/home-asked.js fold `${part}-gone`",
    "mods/tc-docs/home-needs.js leaving PICKS",
    "mods/tc-docs/home-needs.js leaving LEAVING",
    'mods/tc-docs/home-skeleton.js transition "height"',
    'mods/tc-docs/main.js fold "pinned-part-pinned"',
    "mods/tc-docs/main.js fold `pinned-${key}`",
    'mods/tc-docs/main.js leaving "pinned"',
    'mods/tc-docs/main.js fold "waiting"',
    'mods/tc-docs/main.js leaving "needs"',
    'mods/tc-docs/main.js leaving "older"',
    'mods/tc-docs/main.js leaving "section"',
    'mods/tc-docs/main.js leaving "pinned-part"',
    'mods/tc-docs/main.js aside "quote"',
    'mods/tc-docs/main.js aside "float"',
    "mods/tc-docs/said.js pop h_flex(",
    "mods/tc-notice/card.js pop h_flex(",
    "mods/tc-side/agents.js fold `helpers-${a.address}`",
    "mods/tc-side/agents.js opensItself `comes-${id}`",
    "mods/tc-side/confetti.js transition side",
    'mods/tc-side/confetti.js spring "left"',
    'mods/tc-side/confetti.js spring "top"',
    'mods/tc-side/confetti.js spring "width"',
    "mods/tc-side/inbox.js leaving list",
    "mods/tc-side/inbox.js fold foldOf(this.todo",
    'mods/tc-side/main.js transition "height"',
    "mods/tc-side/parts.js aside key",
    'mods/tc-side/usage-foot.js transition "width"',
    'mods/tc-tabs/strip-notice.js transition "width"',
    "mods/tc-tabs/strip-notice.js pop h_flex(",
  ],
  "it's in the row over a page, a view of its own that the probe doesn't see": [
    'shared/page-bar.js transition "width"',
    'shared/small-pins.js transition "opacity"',
    "shared/small-pins.js sprung el",
    "shared/small-pins.js sprung el.w(px",
    'shared/tab-drag.js transition "opacity"',
    'mods/tc-tabs/gone-tab.js transition "opacity"',
    "mods/tc-tabs/gone-tab.js sprung el",
    "shared/tab-drag.js sprung el",
    "shared/tab-drag.js sprung el.relative(",
    "shared/tab-drag.js sprung el.w(from ? Math.max(0",
    'shared/small-pins.js transition "left"',
  ],
  "it follows a drag, which has no two ends to press": [
    "shared/beside.js transition one",
    "shared/pairs.js transition side",
    'shared/tab-drag.js transition "left"',
    'shared/tab-strip.js transition "width"',
    'shared/tab-strip.js transition "left"',
    'mods/tc-docs/groups.js transition "left"',
    "mods/tc-docs/image-view.js transition side",
    "mods/tc-docs/image-view.js pop v_flex(",
    "mods/tc-docs/image-view.js pop div(",
    "mods/tc-docs/pins.js transition side",
  ],
  "it changes with the width of its pane or as a page loads, and not with a press": [
    'shared/float-bar.js transition "left"',
    'shared/float-bar.js transition "width"',
    "shared/page-buttons.js transition side",
    'shared/skeleton.js transition "width"',
    'shared/skeleton.js transition "height"',
    "shared/slides.js sprung div(",
    "mods/tc-docs/home-page.js aside `home-${one}`",
    'mods/tc-docs/main.js aside "outline"',
    'mods/tc-docs/main.js reshaped "text"',
    'mods/tc-docs/main.js transition "left"',
    'mods/tc-docs/main.js transition "width"',
    'mods/tc-tabs/main.js aside "panel-room"',
  ],
  "the made-up sessions and docs have none of it": [
    "mods/tc-docs/main.js fold name(old",
    "mods/tc-docs/main.js fold name(next",
    "shared/page.js eases nameOfBody",
    'mods/tc-docs/changes.js transition "width"',
    "mods/tc-docs/agents-extra.js fold FOLD",
    "mods/tc-docs/home-needs.js fold underOf(many.key",
    "shared/dialog.js pop div(",
    'shared/metal.js transition "top"',
    "mods/tc-changes/reader-view.js fold name",
    'mods/tc-changes/main.js fold "comments"',
    "mods/tc-docs/main.js fold `${id}-fold`",
    "mods/tc-files/code-card.js pop v_flex(",
    'mods/tc-menu/main.js fold "colors"',
    "mods/tc-side/agents.js Slides ",
    "mods/tc-side/inbox.js fold under",
    "mods/tc-side/inbox.js pop v_flex(",
    "mods/tc-side/rail.js pop v_flex(",
    "mods/tc-side/sections.js fold HILLS",
    "mods/tc-side/spaces.js fold under",
  ],
};
export const STILL = Object.fromEntries(
  Object.entries(UNFILMED).flatMap(([why, calls]) => calls.map((call) => [call, why])),
);

// Every control that folds something or picks a view, by its call in the code, and the line that presses it, or why none does. A new one is a line
// here too, so it's looked at for what moves as it's pressed (`film.mjs stays`), and one that folds has a fold of motion.js in its line.
const READER = "in Changes' page, whose folds go by one call: changes-line presses it (reader-view.js, toggle)",
  ASIDE = "the made-up Inbox has nothing set aside and no several picks: motion.js folds it, as decided-for-you shows",
  ALIKE = "it switches as the others in its bar do, and changes-as and files-as press those";
export const CONTROLS = {
  "shared/pick-rows.js foldArrow `${many.key}-arrow`": ASIDE,
  'mods/tc-changes/deeper.js switcher "deeper-name"': "changes-line",
  'mods/tc-changes/focus-view.js switcher "focus"': ALIKE,
  'mods/tc-changes/focus-view.js switcher "focus-part"': ALIKE,
  "mods/tc-changes/focus-view.js foldArrow `arrow-${id}`": READER,
  'mods/tc-changes/main.js switcher "compare"': ALIKE,
  'mods/tc-changes/main.js switcher "view"': "changes-as",
  'mods/tc-changes/main.js foldArrow "comments-arrow"': "the made-up changes have no comments: motion.js folds it",
  "mods/tc-changes/reader-view.js foldArrow `arrow-${key}`": READER,
  "mods/tc-changes/reader-view.js foldArrow `gone-arrow-${item.key}`": READER,
  "mods/tc-changes/report-view.js foldArrow `${id}-arrow`": READER,
  'mods/tc-changes/report-view.js foldArrow "report-left-arrow"': READER,
  'mods/tc-docs/activity-calendar.js switcher "activity-view"': "activity-as",
  "mods/tc-docs/activity-calendar.js foldArrow id":
    "not filmed yet: the page goes back to Day before it can be pressed",
  "mods/tc-docs/activity-page.js foldArrow id":
    "a day's rows are a list that draws only what's in sight, so they're there at once",
  'mods/tc-docs/analytics-page.js switcher "analytics-period"': "analytics-range",
  "mods/tc-docs/agents-extra.js foldArrow FOLD": "the demo has no closed sessions in Finished today",
  'mods/tc-docs/analytics-page.js switcher "analytics-view"': "analytics-view",
  'mods/tc-docs/analytics-page.js switcher "analytics-split"': "analytics-split",
  "mods/tc-docs/comments.js foldArrow `${id}-arrow`":
    "the made-up docs have no picture with a long list: motion.js folds it",
  "mods/tc-docs/doc-chart.js switcher `chart-as-${id}`":
    "the sample docs have no marked tables; analytics-range presses the same switch",
  "mods/tc-docs/home-asked.js foldArrow id": "home-request",
  "mods/tc-docs/home-asked.js foldArrow name": "home-group",
  "mods/tc-docs/home-asked.js foldArrow by": "home-request",
  'mods/tc-docs/home-board.js switcher "asked-as"': "home-requests-as",
  'mods/tc-docs/home-parts.js switcher "agents-by"': "agents-by-project",
  "mods/tc-docs/main.js foldArrow id": "docs-group",
  'mods/tc-docs/main.js foldArrow "all-updates-arrow"': "the made-up docs have no older versions: motion.js folds it",
  "mods/tc-docs/was-view.js foldArrow `${id}-arrow`": "the made-up docs have nothing taken out: motion.js folds it",
  "mods/tc-files/main.js foldArrow `folder-arrow-${row.path}`": "files-folder",
  'mods/tc-files/main.js switcher "as"': "files-as",
  "shared/page.js switcher `draft-${id}`": ALIKE,
  "shared/menu.js switcher row.id": "a press closes its menu, and the page goes where it says",
  'mods/tc-files/main.js switcher "view"': "files-as",
  'mods/tc-menu/main.js foldArrow "colors-arrow"': "the settings are a window of their own: motion.js folds it",
  "mods/tc-side/agents.js foldArrow `helper-arrow-${a.address}`":
    "the made-up agents have no helpers: motion.js folds it",
  "mods/tc-side/inbox.js foldArrow `question-arrow-${name}`": "inbox-question",
  'mods/tc-side/inbox.js foldArrow "set-aside-arrow"': ASIDE,
  "mods/tc-side/parts.js foldArrow id": "sidebar-group",
  "mods/tc-side/request-rows.js foldArrow `${name}-arrow`": "inbox-question",
  'mods/tc-side/spaces.js foldArrow `machine-arrow-${m ?? "local"}`':
    "the made-up sessions are all on this computer: motion.js folds it",
};
const PRESSES = [/(?<![.\w])(?<!function )(switcher|foldArrow)\((?:t, )?/g];
export const controlsIn = (root) => callsIn(root, PRESSES);

// Every call that makes something move, in what our panels draw with, as "<file> <how> <its first words>". Two alike in one file are one.
const HOWS = [
  /(?:[mM]oves?|[mM]otion|motionOf\(t\)|motion\.asked)\??\.(fold|swap|eases|opensItself|leaving|aside|reshaped|arrives)\(/g,
  /\.(transition|spring)\(/g,
  /(?<![.\w])(pop|slid|sprung|fadedIn|loadedIn|swap)\(/g,
  /new (Slides)\(/g,
];
export function callsIn(root, hows = HOWS) {
  const calls = new Map();
  for (const at of ["shared", ...readdirSync(join(root, "mods")).map((mod) => `mods/${mod}`)])
    for (const name of readdirSync(join(root, at))) {
      const file = `${at}/${name}`;
      // The one with the pieces themselves: what uses them is filmed.
      if (!/\.js$/.test(name) || file === "shared/motion.js") continue;
      const text = readFileSync(join(root, file), "utf8").replace(/^\s*(\/\/|import ).*$/gm, "");
      for (const how of hows)
        for (const { 0: all, 1: kind, index } of text.matchAll(how)) {
          const words = text
            .slice(index + all.length, index + all.length + 90)
            .replace(/\s+/g, " ")
            .trim();
          const key = `${file} ${kind} ${words.split(/, |\)|$/)[0].slice(0, 40)}`;
          calls.set(key, (calls.get(key) ?? 0) + 1);
        }
    }
  return calls;
}
