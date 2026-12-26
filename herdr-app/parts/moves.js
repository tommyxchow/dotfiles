// What moves in our UI, a line for each, for film.mjs to press and look at. A new thing that moves is a line here: moves.test.mjs fails for a call
// to our motion that no line has in its `moves`, unless `STILL` says why it isn't filmed.
//
// { name, scene, open, close, half, moves } where `open`, `close` and `half` (pressed again halfway, as `close` unless it says, or null) are lists of
// [id, how, event, ms later]: the pointer goes where that id is drawn and presses, or with "hover" only stays there. "run" is a window command. In an
// id, `{nav-flicker}` is that session's terminal and a * any words. In place of one, `at:x,y` presses there, for a list that hears it as a whole, `to:x,y` only goes there, and `key:escape` is a key. And what's so on purpose:
//   waits    it starts by itself a while after the press     atOnce   it changes at once, which is no jump
//   stays    it isn't as before once it's closed             panel    another part of the window than its scene's may move
//   isOpen   the first press closes it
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
  files: panel("files"),
  changes: panel("changes"),
  // Late, since a press here that misses opens an agent. Its list back at its top each time, since a press on a heading at its foot scrolls to that.
  side: { ...page("page=analytics"), panel: "side", each: ({ wheel }) => wheel("220 700", 40) },
  // After the sidebar, since a comment that isn't sent is a row in its Inbox.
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
};

const hover = (id) => ({ open: [[id, "hover"]], close: [["to:1590,990"]], half: null, waits: true, full: 1200 }),
  menu = (id) => ({ open: [[id]], close: [["key:escape"]], half: null }),
  run = (...open) => [open[0], "run", open[1] ?? {}],
  either = (a, b) => ({ open: [[a]], close: [[b]] });
export const MOVES = [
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
    name: "sidebar-cloud",
    scene: "side",
    open: [["section-cloud"]],
    half: null,
    moves: [
      "mods/tc-side/sections.js fold `rows-${id}`",
      "mods/tc-side/main.js sprung block.h(under.off ? this.goes.from - und",
    ],
  },
  { name: "sidebar-unpushed", scene: "side", open: [["section-folder"]], half: null, moves: [] },
  { name: "sidebar-activity", scene: "side", open: [["section-activity"]], half: null, moves: [] },
  {
    name: "sidebar-fold",
    scene: "side",
    open: [["sheet-sidebar-toggle"]],
    panel: "all",
    atOnce: true,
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
    open: [["at:120,427"]],
    half: null,
    moves: ["mods/tc-side/inbox.js fold PAST", "mods/tc-side/reads-row.js fold READS_FOLD"],
  },
  {
    name: "inbox-question",
    scene: "side",
    open: [["at:200,262"]],
    half: null,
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
  { name: "card-usage", scene: "side", ...hover("usage"), panel: "all", moves: [] },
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
    name: "home-needs",
    scene: "home",
    open: [["needs-question 41*-card"]],
    close: [["needs-agent {nav-flicker}-card"]],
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
    name: "agents-as",
    scene: "agents",
    ...either("agents-view-steps", "agents-view-cards"),
    atOnce: true,
    moves: ["shared/steps-view.js transition side", 'shared/steps-view.js transition "opacity"'],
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
  { name: "activity-entry", scene: "activity", open: [["entry-2026*tax-rules@shop"]], atOnce: true, moves: [] },
  {
    name: "analytics-split",
    scene: "analytics",
    ...either("analytics-split-project", "analytics-split-who"),
    atOnce: true,
    moves: [],
  },
  // Docs
  { name: "docs-group", scene: "docs", open: [["more-working"]], moves: ["mods/tc-docs/main.js fold path"] },
  { name: "docs-by", scene: "docs", ...either("view-kind", "view-day"), atOnce: true, moves: [] },
  {
    name: "page-turns",
    scene: "docs",
    open: [run("tc-docs.open=tax-rules/plan.md")],
    close: [run("tc-docs.home")],
    atOnce: true,
    moves: ["mods/tc-docs/main.js arrives way"],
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
    moves: ['shared/choice-letter.js transition "opacity"', 'mods/tc-docs/answers.js transition "opacity"'],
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
  "not filmed yet: the page goes back to Day before it can be pressed": [
    "mods/tc-docs/activity-calendar.js fold `activity-ran-${was}`",
    "mods/tc-docs/activity-calendar.js fold `activity-ran-${day}`",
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
    'shared/scroll-bar.js transition "opacity"',
    'shared/skeleton.js transition "opacity"',
    'shared/slides.js transition "opacity"',
    'shared/soft-marks.js transition "opacity"',
    "mods/tc-changes/main.js swap t",
    'mods/tc-docs/answer-rows.js transition "opacity"',
    'mods/tc-docs/characters.js transition "opacity"',
    'mods/tc-docs/clip.js transition "opacity"',
    'mods/tc-docs/glow.js transition "opacity"',
    'mods/tc-docs/home-cards.js transition "opacity"',
    'mods/tc-docs/home-needs.js transition "opacity"',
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
    'mods/tc-side/town-alive.js transition "opacity"',
    'mods/tc-side/town-strip.js transition "opacity"',
    'mods/tc-tabs/main.js transition "opacity"',
    'mods/tc-tabs/strip-notice.js transition "opacity"',
  ],
  "nobody presses it: it's the hills, the pets and what they wear, which move by a clock of their own": [
    'mods/tc-docs/characters.js transition "top"',
    'mods/tc-docs/home-cards.js transition "left"',
    'mods/tc-docs/home-hq.js transition "left"',
    'mods/tc-docs/home-hq.js transition "top"',
    'mods/tc-docs/parade.js transition "left"',
    'mods/tc-side/shipped-card.js transition "top"',
    'mods/tc-side/town-strip.js transition "left"',
    'mods/tc-side/town-strip.js transition "top"',
    "mods/tc-side/town-strip.js pop div(",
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
    'shared/page-bar.js transition "left"',
    "shared/page-buttons.js transition side",
    'shared/skeleton.js transition "width"',
    'shared/skeleton.js transition "height"',
    "shared/slides.js sprung div(",
    "mods/tc-docs/home-page.js aside `home-${one}`",
    "mods/tc-docs/main.js fold name(at",
    'mods/tc-docs/main.js aside "outline"',
    'mods/tc-docs/main.js reshaped "text"',
    'mods/tc-docs/main.js transition "left"',
    'mods/tc-docs/main.js transition "width"',
    'mods/tc-tabs/main.js aside "panel-room"',
  ],
  "the made-up sessions and docs have none of it": [
    "shared/dialog.js pop div(",
    'shared/metal.js transition "top"',
    "mods/tc-changes/reader-view.js fold name",
    'mods/tc-changes/main.js fold "comments"',
    "mods/tc-docs/main.js fold `${id}-fold`",
    "mods/tc-files/code-card.js pop v_flex(",
    'mods/tc-menu/main.js fold "colors"',
    "mods/tc-side/agents.js Slides ",
    "mods/tc-side/inbox.js pop v_flex(",
    "mods/tc-side/rail.js pop v_flex(",
    "mods/tc-side/sections.js fold HILLS",
    "mods/tc-side/spaces.js fold under",
  ],
};
export const STILL = Object.fromEntries(
  Object.entries(UNFILMED).flatMap(([why, calls]) => calls.map((call) => [call, why])),
);

// Every call that makes something move, in what our panels draw with, as "<file> <how> <its first words>". Two alike in one file are one.
const HOWS = [
  /(?:[mM]oves?|[mM]otion|motionOf\(t\)|motion\.asked)\??\.(fold|swap|eases|opensItself|leaving|aside|reshaped|arrives)\(/g,
  /\.(transition|spring)\(/g,
  /(?<![.\w])(pop|slid|sprung|fadedIn|loadedIn|swap)\(/g,
  /new (Slides)\(/g,
];
export function callsIn(root) {
  const calls = new Map();
  for (const at of ["shared", ...readdirSync(join(root, "mods")).map((mod) => `mods/${mod}`)])
    for (const name of readdirSync(join(root, at))) {
      const file = `${at}/${name}`;
      // The one with the pieces themselves: what uses them is filmed.
      if (!/\.js$/.test(name) || file === "shared/motion.js") continue;
      const text = readFileSync(join(root, file), "utf8").replace(/^\s*(\/\/|import ).*$/gm, "");
      for (const how of HOWS)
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
