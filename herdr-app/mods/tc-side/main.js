// Modified by tc from Herdr's sheet-side (version in mod.json), under the Apache
// License 2.0 (herdr-app/LICENSE in the dotfiles repo). This copy draws all of the sidebar
// in the `tc` layout; the list of machines its foot opens is still Herdr's own. Changes here: folded, the foot's two icons are one
// over the other, on the line of everything over them, there are no lines between its groups, and the only space there is isn't drawn (shared/folded.js); the top row is drawn in top.js, with our five pages in place of Herdr's search box,
// and search as an icon beside the button that folds the sidebar, both with our own tooltips; the agents list gets the sidebar's width and the view's cx, for its
// status lines and its workers' git, and has under it the work that is no agent's here, and Activity (sections.js), each a cell of its own
// on the folded sidebar; over it all stays the heading of the section at the list's top edge, the Agents one first (top-heading.js); a part of its own above Spaces,
// Inbox (inbox.js), has what waits on the person; the Agents heading counts every agent, helpers
// included, folded or not, the same in both views, and grouped by space its "need you"
// counts each Needs you mark, helpers' too (Herdr's counts top-level agents only); the
// sort button dims with no agents to sort, and shows only with two spaces or more; both lists end
// 6px above the end of their part, so a short list's last row doesn't sit on it; the
// text, rows, corners and icons take our mods' shared sizes (shared/look.js), and counts draw
// tabular digits (shared/figures.js); the Spaces and Agents headings' buttons draw a
// glyph the size of the rows' chevrons, centered on the column of the rows' marks and chevrons
// (Herdr's 15px glyph sits 7px left of it), and the sort button's Priority glyph is
// arrow-down-wide-narrow, not Herdr's clock, which reads as history; the sort menu is
// the one our panels' headers open (shared/menu.js), with the button's glyphs, under its button
// with their right edges lined up (Herdr's agents mod draws it at the pointer, across the
// terminals); the folded sidebar has no headings, a count for each state in place of an icon for each agent, and an icon for each section, and pointing at any opens its rows (rail.js); all of it is drawn in our look (shared/look.js); Inbox, Spaces and Agents are one block of the
// layout, so that what is under a fold moves with it (Herdr has a block for each), with the line that drags Spaces
// drawn here, and Spaces takes the height its rows need, up to where a drag left it (sidebar.js); no row of Inbox or Agents moves while the pointer is on either (sidebar.js); what the agents list and Inbox know is shared with the Home page (home.js); the line shown with no agents sits in a status header's slot, its first line
// centered where the header's text is. The lists' own changes are listed in spaces.js and
// agents.js.

import { saveComments } from "./shared/doc-comments.js";
import { dragCursor } from "./shared/drag-cursor.js";
import { SPENT } from "./shared/spent.js";
import { Spent } from "./spent.js";
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import {
  checking,
  layout,
  machines,
  openOverlay,
  panes,
  props,
  run,
  settings,
  shared,
  spaces,
  theme,
  updates,
  window,
} from "herdr";
import { topRow } from "./top.js";
import { hushed } from "./shared/quiet.js";
import { drawGround, groundLook } from "./hills-ground.js";
import { GROUND, HORIZON, groundUnder, placeOf } from "./hills-strip.js";
import { airIn, leastAir, skyTall } from "./hills-sky.js";
import {
  AgentList,
  agentCount,
  canGroup,
  groupedBySpace,
  listedAgents,
  needsYouCount,
  spacesNeeding,
} from "./agents.js";
import { FinishedCard } from "./finished.js";
import { HomeShare, MarkShare, docsShown } from "./home.js";
import { Presses, SHAKES } from "./shared/edges.js";
import { CHANGED, railHasChange, onHeading, changesNow, railChange, forgetChange } from "./shared/changed.js";
import { cornerDot } from "./shared/news-dot.js";
import { projectsIn } from "./projects.js";
import { SHOWN as DOC_SHOWN } from "./shared/doc-tab.js";
import { SHOWS, shownPages } from "./shared/pages.js";
import { PROJECTS } from "./shared/projects.js";
import { TESTING, wantWhy } from "./shared/failures.js";
import { testedAgain } from "./pipeline.js";
import { Inbox } from "./inbox.js";
import {
  GAP,
  INDENT_PX,
  HEADING_BOTTOM,
  HEADING_TOP,
  rowsEnd,
  HOLDING,
  LINE_PX,
  LIST_END,
  SECTION_END,
  cardAs,
  headMark,
  pressHead,
  heading,
  isHq,
  loading,
  nameOf,
  sized,
  headRoom,
  DOT_PX,
  TWO_LINES,
} from "./parts.js";
import { foldedSays } from "./shared/folded-says.js";
import { ACTIVITY_LIST, AGENTS, Rail } from "./rail.js";
import { EVERY_MS } from "./step-times.js";
import { Waits, rowBars } from "./shared/waits.js";
import { ROWS } from "./shared/skeleton.js";
import { SECTION_ICONS } from "./section-icons.js";
import { Sections } from "./sections.js";
import { textPx } from "./shared/lines.js";
import { measureFonts } from "./shared/interface-font.js";
import { Usage } from "./usage-foot.js";
import { saveErrors } from "./shared/error-log.js";
import { BEAT_MS, asksFor, beat, counts, job, laps, partOf, saveDraws } from "./shared/stalls.js";
import { tendEngine } from "./shared/fresh-engine.js";
import { tendPieces } from "./shared/read-ahead.js";
import { CLEAR_MS, clearBetween } from "./clearing.js";
import { TOP, TopHeading, UNDER as TOP_UNDER } from "./top-heading.js";
import { SpaceList } from "./spaces.js";
import {
  sidebarWidth,
  expanded,
  findNode,
  fitRail,
  lightsRoom,
  rememberWidth,
  SIDEBAR,
  Split,
  toggleSidebar,
} from "./sidebar.js";
import { listsAt, SIDEBAR_ROOM } from "./shared/sidebar.js";
import { figures, figuresPx } from "./shared/figures.js";
import {
  BETWEEN,
  CELL,
  FOOT_IN,
  FOOT_OPEN,
  FOOT_SIDE,
  FOOT_TOP,
  FOOT_UNDER,
  GLYPH,
  GROUP,
  UNDER_INBOX,
  PEEK_MS,
} from "./shared/folded.js";
import { firstIcon, inkFirst, inkLast } from "./shared/ink.js";
import { count } from "./shared/format.js";
import { lineInset, sectionLine } from "./shared/gaps.js";
import { standsNow, waitsOnYou } from "./shared/cloud-row.js";
import { NEEDS, STOPPED, TAB_AGENTS, TAB_ASKS, TO_SEND, WORK, onHome } from "./shared/home-data.js";
import { hiddenRepos } from "./shared/hidden-repos.js";
import { openHidden } from "./shared/work-rows.js";
import { SETTLED } from "./shared/asked-settled.js";
import { CLOSED, keepBoxes } from "./shared/one-box.js";
import { STARTED, TURNS } from "./shared/request-do.js";
import { LEAVE, leaveChanged } from "./shared/leave.js";
import {
  distance,
  LINE_TALL,
  TEXT,
  ROW,
  ICON,
  RAIL_W,
  WORDS_TALL,
  dress,
  lookOf,
  textStyle,
  onGround,
  FADE,
} from "./shared/look.js";
import { Menu } from "./shared/menu.js";
import { FRAME, floats, insideOf, onFrame, sidePanel } from "./shared/frame.js";
import { LIGHT } from "./shared/window-light.js";
import { GLIDE, Motion, afterScroll, lights, sprung, swap, windowTall } from "./shared/motion.js";
import { keysFor } from "./shared/shortcut.js";
import { tipOn } from "./shared/tip.js";
import { YOURS, rowMark, stateMark } from "./shared/work-states.js";
import { agents, focused, inDraw, read, setShared, terminals, writes } from "./shared/one-read.js";
import { RowViews, onView } from "./shared/row-views.js";
import { dragBar, scrollBar } from "./shared/scroll-bar.js";
import { down, isOnItsWay, standsAt, staysDown } from "./shared/stays-down.js";
import { SESSION_FACTS, SESSION_SHOWN, SHOWN_LASTS } from "./shared/session-window.js";
import { hear, tell, tellKept, told, wake } from "./shared/tell.js";
import { PAGE_COUNTS, pageTop, sayNews, sayStuck } from "./shared/page-buttons.js";
import { STRIP_LISTS, putList } from "./shared/strip-list.js";
import { takeOver } from "./shared/carry-on.js";
import { pretty } from "./shared/pretty.js";

// Room under each list, the same as the Agents heading's top margin. The last row holds it, so it
// scrolls with the rows and a cut list runs right to the edge, with no empty strip under it. As
// padding on the list, scrolling to the last row would stop short of it.
// Spaces folded to its heading has no rows, so its part holds it.
const UNREAD_MS = 5000; // How long the log may take to be read before what goes by it is told without.
// The same under Spaces, over the line that parts it from Agents.
const SPACES_END = SECTION_END;
/** @type {Transition} */
const SKY_GOES = { duration: 480, easing: "ease-out" }; // How the sky over the hills takes the room a shorter list leaves, or gives it back.
// Folded, each space has what's between two under it, the last one too, and so has the Inbox's cell over them.
const UNDER = GROUP - BETWEEN;
// A list's heading with the space around it, which its rows' heights leave out.
const HEADING = HEADING_TOP + ROW + HEADING_BOTTOM;
// The least of a computer's name that still tells which one it is, about ten letters.
const NAMED = 72;
// Around the computer's name in the foot, and between it and what's beside it, so it starts where the names in the lists do.
const NAME_PAD = 7,
  NAME_GAP = 8;
// From there to the meters, over what's between two of them, or its arrow looks like a part of the first.
const METERS_APART = 12;
// The sort button shows the current order's glyph, and its menu lists both with the same glyphs.
const SORT_GLYPHS = { priority: "mods/tc-side/arrow-down-wide-narrow.svg", grouped: "layers" };
// `name` is the name of an icon in tc-docs, or a path.
const icon = (name, size) =>
  svg(name.endsWith(".svg") ? name : `mods/tc-docs/${name}.svg`)
    .size(size)
    .flex_none();
// How high the hills are at the sidebar's bottom as each of their forms: with the sky they always have, by how high the window is (`leastAir`).
const hillsHigh = (form) => placeOf(form) + (form === "hills" ? leastAir(windowTall()) : 0);
// How far over and under the line under Spaces a press takes hold of it, which is the space its last row has under it, and less than the next
// heading has over it.
const GRIP = 6;
// How often it's checked whether a panel failed to draw, so the log of it is written soon and in one go.
const ERRORS_MS = 2000;

const LISTS = ["inbox", "spaces", "agents"];

// What changes as you go to another tab, of all that wakes the parts over the agents.
const PLACES = new Set(["the focus", "panes", "spaces"]);
// And what each that shows it hears of by itself.
const WRITE = "a write";

// The ring of a pick being worked on, in the column of its row's mark: past the list's 8px and the row's, and centered in the mark's 14.
const pickRing = (t, { y }) =>
  div().absolute().left(17).top(y).h(LINE_PX).flex().items_center().child(stateMark(t, "working"));

// What stands for the agents with none to list.
const noAgents = (t) =>
  div()
    .mt(distance.near)
    .py(distance.near)
    .pl(8 + INDENT_PX)
    .pr(distance.side)
    .line_height(WORDS_TALL)
    .text_color(t.dim)
    .map(
      tipOn(t, "agents-block", {
        title: "One that runs can be missing here",
        under: "Older versions, and agents inside tmux, may not say they're running",
      }),
    )
    .child(pretty("No agents to show yet. Each one you start shows here."));

export default class SheetSide extends View {
  init(options, cx) {
    this.motion = new Motion();
    const finished = options?.finished ?? props()?.finished;
    if (finished) {
      this.card = new FinishedCard(finished, cx);
      return;
    } // Opened by the Nothing new heading's button.
    this.part = options?.part ?? props()?.part ?? "lists";
    if (["top", "lists", "foot"].includes(this.part)) hear(this, cx, [SIDEBAR_ROOM], (cx) => cx.notify());
    if (options?.part) this.motion.panel = `tc-side ${this.part}`; // Which Herdr has as the lists, with whom it's in one panel.
    if (this.part === "top") hear(this, cx, [...PAGE_COUNTS, SHOWS], (cx) => cx.notify()); // On their buttons.
    if (this.part === "foot") hear(this, cx, [GROUND], (cx) => asksFor("the ground under the hills", cx));
    if (["top", "lists"].includes(this.part))
      hear(this, cx, [LIGHT], (cx) => asksFor("the light behind the window", cx)); // It's behind both.
    // All three are Agents' view, with Inbox and Spaces over it as views of their own, so what changes in one of those draws
    // only that one. Agents can't be one in it: Herdr lays out the whole sidebar at each step of a mark that turns in a view
    // in a view, eight times a second for as long as any agent works. It does the same for one in this view while a scroll bar
    // or a menu is in it too, so those are views of their own (agentList).
    let onList = null;
    const redraw = () => {
      this.asked = true;
      onList(() => {});
    };
    if (this.part === "lists") {
      this.part = "agents";
      this.split = new Split();
      if (!checking())
        takeOver(
          "the sidebar's split",
          this.split,
          ["counts", "other", "narrow", "shut", "light"],
          ["total", "spaces", "inbox"],
        );
      this.inside = []; // What's in the two views, which Herdr gives only a handle to.
      this.over = ["inbox", "spaces"].map((part) =>
        cx.new(SheetSide, { part, split: this.split, told: redraw, inside: this.inside }),
      );
      this.split.still.told = (cx) => {
        for (const view of this.over) cx.notify(view);
        redraw();
      };
    }
    this.split ??= options?.split ?? new Split(true);
    this.gripped = new Presses(); // On the line under Spaces.
    this.told = options?.told ?? ((_cx) => {});
    this.drew = 0;
    // What the last draw had, for the next one to say what changed: none of it until there's been one.
    this.narrow = this.drawnFolded = this.moved = this.under = this.shut = this.revealedAt = undefined;
    this.toldAt = this.toldOf = this.toldInTab = undefined;
    options?.inside?.push(this);
    const persist = !checking();
    this.persist = persist;
    if (this.part === "inbox") {
      // Only on the card of one, and they change each second.
      hear(this, cx, [SPENT], (cx) => this.inbox.cards.on?.startsWith("stopped-") && this.inbox.cards.tell(cx));
      hear(this, cx, [STOPPED], (cx) => this.inbox.cards.on?.startsWith("stopped-") && cx.notify());
      hear(this, cx, [SETTLED], (cx) => asksFor("what you just settled", cx));
      hear(this, cx, [CLOSED], (cx) => asksFor("a box that closed", cx));
      hear(this, cx, [DOC_SHOWN], (cx) => {
        if (this.inbox.leavesOut() !== this.leftOut) asksFor("the doc that's up", cx);
      });
      hear(this, cx, [STARTED], (cx) => {
        cx.notify();
        cx.timer.after(TURNS, (cx) => cx.notify()); // Its button says something else by then.
      });
      this.inbox = new Inbox(cx, persist, this.split, this.told);
      const home = new HomeShare(NEEDS, () => this.inbox.forHome(), { away: true }),
        leave = new MarkShare(() => this.inbox.forLeave(), LEAVE, undefined, { readers: true }), // HQ's row and Home's headline.
        yours = new MarkShare(() => this.inbox.forYou(), YOURS, undefined, { readers: true }),
        docs = new HomeShare(TO_SEND, () => this.inbox.forDocs(), { shown: docsShown, keeps: false, away: true });
      // `yours` first, since the others count by it.
      const tellAll = (soon) => {
        // All in one stretch, so what they start from is worked out once (`answersOnce`), and another one where that told what the others read.
        const others = () => {
            for (const one of [leave, home, docs]) one.tick(Date.now(), soon);
          },
          isNews = inDraw(() => yours.tick(Date.now(), soon) || void others());
        if (isNews) inDraw(others);
      };
      let owes = false; // Whether that waits for a page that slides in, whose frames it would take.
      if (persist) {
        this.inbox.turned = () => {
          owes = hushed() > 0;
          if (!owes) tellAll(true);
        };
        this.inbox.sharesAhead = () => {
          home.tick(Date.now(), true, true);
          docs.tick(Date.now(), true, true);
        };
      }
      if (persist)
        cx.timer.every(250, (cx) => {
          saveComments();
          if (window()?.visible) this.motion.seen(); // An Inbox at rest draws nothing, and would pass for one you were away from.
          if (hushed()) return;
          if (window()?.visible) {
            job("the Inbox's tick", () => {
              this.split.still.tick(cx);
              this.inbox.tick(cx);
              this.inbox.closeIfLeft(cx);
              this.inbox.fromHome(cx);
              tellAll(owes);
              owes = false;
            });
          } else {
            this.inbox.card.without = 0;
            // For the first look as you're back.
            job("what needs you, behind another app", () => {
              this.inbox.fromHome(cx); // What was typed there is kept nowhere else yet.
              for (const one of [yours, home, docs]) one.tick();
              this.inbox.lights(cx); // A green ends there too, or its last bit would show as you're back.
            });
          }
        });
    }
    if (this.part === "foot") {
      this.views = new RowViews();
      this.usage = new Usage(cx, persist);
      this.spent = new Spent(cx, persist);
      if (persist) {
        cx.timer.every(CLEAR_MS, () => clearBetween());
        cx.timer.every(BEAT_MS, () => beat());
        cx.timer.every(ERRORS_MS, (cx) => {
          saveErrors();
          saveDraws();
          tendEngine(cx);
          tendPieces(cx);
        });
      }
    }
    if (this.part === "spaces") {
      this.spaces = new SpaceList(cx, persist);
      this.rowHeights = new Map();
      this.rowKeys = [];
      if (persist) takeOver("spaces' rows", this, ["rowKeys"], ["rowHeights"]);
    } else if (this.part === "agents") {
      this.agents = new AgentList(cx, persist);
      this.agentWait = new Waits();
      this.sections = new Sections(cx, persist);
      if (persist) takeOver("the list's room", this, [], ["listHeight", "agentsHeight"]);
      this.agents.work = this.sections.work;
      this.agents.shipped.gists = this.sections.gists;
      this.agents.elsewhere = this.sections.cloud;
      this.agents.still = this.split.still;
      this.split.asks = (k) => this.sections.work.asks(k);
      this.split.cloud = () => this.sections.cloud.rows.filter(waitsOnYou);
      for (const { cards } of [this.agents, this.sections]) this.split.still.cards.add(cards);
      this.views = this.agents.views = this.sections.views = new RowViews();
      this.views.ahead(cx, "agents");
      hear(this, cx, [SPENT], (cx) => {
        for (const { cards } of [this.agents, this.sections]) if (cards.on) cards.tell(cx);
      });
      this.agents.hasTimes = () => this.sections.cloud.rows.length + this.sections.reviews.rows.length > 0;
      this.agents.strip.turned = (cx) => {
        const button = this.views.views.get("hills-fold")?.entity;
        if (button) cx.notify(button);
      };
      onList = this.onList = this.agents.onList = onView(cx);
      this.agents.redraw = this.agents.cards.redraw = this.sections.cards.redraw = redraw;
      this.rail = new Rail(this.split);
      this.rail.cards.redraw = () => {
        redraw();
        // A page's button is lit by its list, and is another panel's.
        const lit = this.rail.cards.live(ACTIVITY_LIST);
        if (lit !== this.litPage) wake(STRIP_LISTS);
        this.litPage = lit;
      };
      this.sortMenu = new Menu("sheet-agent-sort-menu", cx);
      this.rail.cards.keeps = () => this.sortMenu.open || Boolean(this.agents?.leaveOpen);
    }
    if (this.part === "spaces" || this.part === "agents") {
      this.scroll = ScrollHandle.new();
      if (persist)
        takeOver(`${this.part}' scroll`, this, [], ["spacesRoom"], (was) => {
          staysDown(this.scroll, was.scroll);
          this.stood = standsAt(was.scroll)?.[1].height >= 1; // At its very top too, where it has nowhere to go.
        });
      if (this.sections) this.sections.top = this.top = new TopHeading(cx, this.scroll, this.sections, onList);
      const home =
        this.agents &&
        new HomeShare(
          WORK,
          () => {
            if (loading()) return null;
            const agents = this.agents.dressed(this.agents.forHome());
            return {
              agents,
              loose: this.sections.forHome(agents),
              reviews: this.sections.reviews.rows,
              githubNotice: this.sections.reviews.notice,
              signOut: this.sections.reviews.signOut,
              cloud: this.sections.cloud.rows.map((row) => ({ ...row, stands: standsNow(row) })),
            };
          },
          {
            away: () =>
              loading()
                ? null
                : [
                    this.agents.states(),
                    this.sections.reviews.notice,
                    this.sections.reviews.signOut,
                    ...this.sections.reviews.rows.map(({ id, state }) => `${id} ${state}`),
                    ...this.sections.cloud.rows.map((row) => `${row.id} ${standsNow(row)} ${row.note?.step}`),
                    ...(this.sections.work.all ?? []).map(({ row, owner }) => `${row.id} ${row.state} ${owner}`),
                  ].join("|"),
            // What only an opened card has moves every few seconds, and that card looks for it by itself.
            shows: (value, said) => (shownPages().includes("agents") ? said : JSON.stringify(onHome(value))),
          },
        );
      // What shipped is only known with the log read. Until then the last run's marks stay, or they'd go and come back two seconds later.
      const began = Date.now(),
        unread = () => loading() || (!this.sections.log.ready && Date.now() - began < UNREAD_MS);
      const marks = this.agents
        ? [
            new MarkShare(() => (this.sections.log.ready ? changesNow(this.sections.log) : null), CHANGED),
            new MarkShare(() => (unread() ? null : this.agents.tabMarks()), undefined, undefined, { readers: true }),
            new MarkShare(() => (loading() ? null : this.agents.stopped()), STOPPED, undefined, { tells: true }),
            new MarkShare(
              () => (loading() ? null : this.agents.forHome()),
              TAB_AGENTS,
              () => told(TAB_ASKS),
              { tells: true },
            ),
            new MarkShare(
              () =>
                loading()
                  ? null
                  : this.agents.forHome((a) => a.address === told(SESSION_SHOWN)?.terminal, { helpers: true }),
              SESSION_FACTS,
              () => (Date.now() - (told(SESSION_SHOWN)?.at ?? 0) < SHOWN_LASTS ? told(SESSION_SHOWN).terminal : null),
              { tells: true },
            ),
            new MarkShare(() => (unread() ? null : this.projects()), PROJECTS, undefined, { readers: true }),
          ]
        : [];
      if (persist && this.agents)
        cx.timer.every(EVERY_MS, (cx) => {
          this.agents.watch(cx);
          const moved = this.sections.work.time();
          if (inDraw(() => this.agents.progress.look(terminals()))) asksFor("how long one has been quiet", cx);
          else if (moved) asksFor("a time on a piece of work", cx);
        });
      if (persist)
        cx.timer.every(250, (cx) => {
          if (!window()?.visible) {
            return void job("the agents, behind another app", () => home?.tick());
          }
          this.motion.seen();
          if (hushed()) return;
          this.split.still.tick(cx);
          this.sections?.lookAgain(cx, !this.split.narrow);
          // Together, since most of them start from the same list of agents.
          job("the sidebar's tick", () =>
            inDraw(() => {
              home?.tick();
              for (const one of marks) one.tick();
            }),
          );
          if (this.agents) {
            if ((this.wasRail ? this.agentsUp : !this.folded()) && leaveChanged(this.agents)) cx.notify();
            this.sayCounts();
            fitRail();
            this.sections.work.ahead(cx);
            this.sections.work.tick(cx);
            this.sections.tellLinks();
            this.sections.work.tellStages(cx);
            this.agents.countDay(cx);
            this.animals(cx);
            this.agents.strip.tick(cx, { log: this.agents.work?.log.entries ?? [], scrolled: this.top?.turned ?? 0 });
            tellKept(TESTING, testedAgain(this.sections.pipeline.found), true);
            wantWhy(this.sections.failures(), cx);
          }
          this.sortMenu?.closeIfLeft(cx);
          if (this.rail?.cards.unused) this.rail.cards.hide(cx); // Kept for the menu, which has closed.
          this.sections?.moved(cx);
          if (this.top?.stale()) asksFor("the headings over the lists", cx); // The bar was dragged, say.
        });
    }
  }

  // Every session's project, for the pages and the Inbox (shared/projects.js).
  projects() {
    const agents = terminals()
      .filter((k) => k.state === "live" && k.program?.agent && k.cwd)
      .map((k) => ({ address: k.address, name: nameOf(k), folder: k.cwd, isHq: isHq(k) }));
    return projectsIn({
      agents,
      folders: this.sections.pipeline.folders,
      entries: this.sections.log.entries,
      clouds: this.sections.cloud.found,
      asks: this.sections.log.asks,
      own: this.sections.log.own,
      spaces: spaces(),
      panes: panes(),
    });
  }

  // `glyph` is the name of an icon in tc-docs, or the path of one of this mod's own svgs.
  button(t, id, glyph, label, action, size = ICON, keys = []) {
    return h_flex()
      .id(id)
      .size(ROW)
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(lookOf(t).corner)
      .text_color(t.muted)
      .map(lights(t, id))
      .hover((s) => s.text_color(t.foreground))
      .cursor_pointer()
      .map(tipOn(t, id, { title: label, keys }))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(action)
      .child(icon(glyph, size));
  }
  // One on the folded sidebar.
  cell(t, id, glyph, label, action, _size, keys) {
    return this.button(t, id, glyph, label, action, GLYPH, keys).w(RAIL_W).h(CELL);
  }

  // A list heading's button, at its end.
  headingButton(t, id, glyph, label, action, keys) {
    const press = (e, cx) => {
      cx?.stop_propagation();
      action(e, cx);
    };
    return this.button(t, id, glyph, label, press, ICON, keys).map(inkLast(`${glyph}.svg`));
  }

  // The numbers on the pages' buttons that only the sidebar knows. Nothing is said before it's known, so the last run's stay until then.
  sayCounts(now = Date.now()) {
    if (this.sections.log.ready) sayNews(this.sections.hasNews());
    if (loading() || now - (this.countedAt ?? 0) < EVERY_MS) return;
    this.countedAt = now;
    const all = terminals();
    sayStuck(needsYouCount(listedAgents(all), all));
  }
  // "Agents 12": the window has no status row to count them. Grouped by space, no
  // "Needs you" group says how many need you, so the heading does, one per Needs you mark.
  // Folded, no row says it either.
  agentsSays(closed = false) {
    const all = terminals();
    const list = listedAgents(all);
    // HQ hands the work out and has a row of its own, so it isn't one of them, as on Home.
    // What it started is counted, which by space is found through its row.
    const hqs = new Set(all.filter(isHq).map((k) => k.address)),
      total = agentCount(list, all) - list.filter((agent) => hqs.has(agent.address)).length;
    const needs = closed || groupedBySpace() ? needsYouCount(list, all) : 0;
    return { total, needs };
  }
  agentsTitle(t, { total, needs } = this.agentsSays()) {
    return h_flex()
      .gap(distance.icon)
      .items_center()
      .child(div().map(textStyle.section).text_color(t.foreground).child("Agents"))
      .when(total > 0, (el) => el.child(div().text_color(t.dim).child(figures(total, TEXT))))
      .when(needs > 0, (el) =>
        el.child(rowMark(t, "blocked")).child(
          div()
            .text_color(t.foreground)
            .child(count(needs, "needs you", "need you")),
        ),
      );
  }

  // Spaces and Agents fold by their heading as the sections under them do (parts.js), each
  // remembered. The folded sidebar has no headings.
  folded() {
    return localStorage.getItem(`${this.part}.folded`) === "true";
  }
  fold(cx) {
    const closed = this.folded();
    if (!closed) this.top?.goes(0, cx);
    localStorage.setItem(`${this.part}.folded`, String(!closed));
    if (this.part === "agents" && this.listHeight) this.motion.rooms.set("agents", this.listHeight);
    this.motion.fold(this.part, closed, cx, this.part === "spaces" ? this.rowsTall() : null);
    cx.notify();
  }
  // `press` is null for its look alone, where nothing can be pressed.
  // `says` is what it says at its end while it's folded, with how wide its title is.
  heading(t, title, button, press = (cx) => this.fold(cx), says = null) {
    const closed = this.folded();
    return (
      h_flex()
        .id(`section-${this.part}`)
        .h(ROW)
        .mb(distance.set)
        .flex_none()
        .px(distance.side)
        .gap(distance.icon)
        .items_center()
        .rounded(lookOf(t).corner)
        .line_height(WORDS_TALL)
        .map(textStyle.detail)
        .relative()
        .text_color(t.dim)
        .when(Boolean(press), (el) =>
          el
            .map(lights(t, `section-${this.part}`))
            .cursor_pointer()
            .on_click((_e, cx) => {
              pressHead(t, `arrow-${this.part}`);
              press(cx);
            }),
        )
        .children(
          headMark(t, `arrow-${this.part}`, !closed, {
            icon: SECTION_ICONS[this.part],
            words: t.foreground,
            press,
            says: this.part === "spaces" ? "Spaces" : "Agents",
          }),
        )
        .child(title)
        .children(press ? [onHeading(t, this.part)].filter(Boolean) : [])
        .child(div().flex_1())
        // Its glyph ends where the rows under it do, and the room round it goes past.
        .when(Boolean(button), (el) =>
          el.child(
            div()
              .flex_none()
              .mr((ICON - ROW) / 2)
              .child(button),
          ),
        )
        .children(
          [
            says &&
              foldedSays(t, `${this.part}${press ? "" : "-look"}`, says.rows, {
                open: !closed,
                fold: this.part,
                room: headRoom(says.width, "", 0, says.titled + (says.after ?? 0)),
                right: 8 + (says.after ?? 0),
                dot: says.dot ?? true,
                tip: Boolean(press),
                gives: says.gives,
                all: says.all,
              }),
          ].filter(Boolean),
        )
    );
  }

  footer(plain, narrow, width) {
    // It stands right on the ground of the hills, in ink for that color.
    const t = !narrow && told(GROUND) ? onGround(plain, told(GROUND)) : plain;
    const machine = spaces().find((s) => s.active)?.machine ?? null;
    const label = machine ?? "This computer";
    // With one computer its name tells nothing apart, so it's only an icon, and the meters have room for their names.
    const alone = !machine && !machines().some((m) => m.name !== null);
    const opens = "Switch or add a computer";
    const openMachines = () =>
      openOverlay({ mod: "sheet-side", kind: "popup", width: 220, height: 320, props: { menu: "machines" } });
    const { app, mode } = updates();
    const settings = (narrow ? this.cell : this.button)
      .call(this, t, "sheet-settings", "settings", "Settings", () => run("app.settings"), ICON, keysFor("app.settings"))
      .relative()
      .when(Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading))), (el) =>
        el.child(cornerDot(t, (narrow ? RAIL_W : ROW) / 2, (narrow ? CELL : ROW) / 2, { ground: t.chrome })),
      );
    if (narrow)
      return v_flex()
        .size_full()
        .items_center()
        .justify_end()
        .pb(FOOT_UNDER)
        .gap(BETWEEN)
        .child(this.usage.draw(t, { narrow }))
        .child(this.cell(t, "sheet-machines", machine ? "server" : "monitor", alone ? opens : label, openMachines))
        .child(settings);

    // The meters say what fits past the computer's name and its arrow, so narrower their names go, then their numbers, and only
    // then anything of it. One longer than "This computer" is cut before the numbers go, and never for the meters' names.
    const room = width - 2 * FOOT_SIDE - ROW,
      past = (name) =>
        room - (alone ? ROW : 2 * NAME_PAD + ICON + name + 2 * NAME_GAP + ICON) - (alone ? 2 : METERS_APART),
      name = textPx(label, TEXT),
      meters = this.usage.fit({ names: past(name), numbers: past(Math.min(name, textPx("This computer", TEXT))) });
    this.grass = told(GROUND) ?? this.grass;
    // The meadow under them has something in their rows only where none of them stands.
    const meadow = {
      color: this.grass,
      wide: width,
      now: Date.now(),
      free: floats(narrow),
      gap: alone ? [FOOT_SIDE + ROW, width - FOOT_SIDE - ROW - meters] : null,
    };
    return h_flex()
      .relative()
      .id("sidebar-foot")
      .size_full()
      .px(FOOT_SIDE)
      .items_center()
      .pt(FOOT_TOP)
      .pb(FOOT_IN + (floats(narrow) ? FRAME : 0)) // Its panel ends that far over the window's bottom.
      .children(
        groundUnder(told(GROUND), this.grass, {
          wide: width,
          high: FOOT_OPEN,
          free: floats(narrow),
          // A picture that's kept, so a number that changes draws none of it.
          meadow: (box) =>
            this.views.part(t, "hills-meadow", () => div().relative().size_full().children(drawGround(meadow)), box, {
              look: groundLook(meadow),
            }),
        }),
      )
      .child(
        alone
          ? this.button(t, "sheet-machines", "monitor", opens, openMachines, ICON).map(inkFirst("monitor.svg"))
          : this.machineButton(t, machine, label, room - meters, openMachines),
      )
      .child(div().flex_1())
      .child(this.usage.draw(t, { narrow }))
      .child(settings);
  }
  // Which computer this is, in `room` px. The arrow goes first where that's short, then the end of a long name, and then the
  // name, which its tooltip says.
  machineButton(t, machine, label, room, action) {
    const id = "sheet-machines",
      [pad, gap] = [NAME_PAD, NAME_GAP],
      name = textPx(label, TEXT),
      plain = 2 * pad + ICON + gap,
      arrow = room >= plain + name + gap + ICON,
      left = room - plain - (arrow ? gap + ICON : 0),
      named = left >= Math.min(name, NAMED);
    return h_flex()
      .id(id)
      .h(ROW)
      .min_w(0)
      .px(pad)
      .gap(gap)
      .items_center()
      .rounded(lookOf(t).corner)
      .text_size(TEXT)
      .text_color(t.muted)
      .map(lights(t, id))
      .hover((s) => s.text_color(t.foreground))
      .cursor_pointer()
      .map(tipOn(t, id, label, named ? { cut: TEXT, adds: room - left } : {}))
      .on_click(action)
      .child(firstIcon(`mods/tc-docs/${machine ? "server" : "monitor"}.svg`))
      .when(named, (el) => el.child(div().min_w(0).truncate().child(label)))
      .when(arrow, (el) => el.child(icon("chevron-down", ICON)));
  }

  // Says when the pointer is on the lists, for what waits for it to go. Folded, only the card beside them counts, and with that
  // up Herdr doesn't tell what's behind it that the pointer went.
  rested(e) {
    const { still } = this.split,
      on = (over, cx, box) => still.rests("lists", over && !this.split.narrow, cx, box);
    return e.on_hover(on).on_mouse_move(({ bounds }, cx) => on(true, cx, bounds));
  }
  // The column all three are in. One that grows or shrinks moves the ones under it as it does.
  column(agents, /** @type {import("gpui-kit").NativeElement[]} */ [inbox, spaces], { t, narrow, width }) {
    return v_flex()
      .id("sheet-lists")
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .map((e) => this.rested(e))
      .on_size_change((size, cx) => {
        const tall = size.height / (settings().zoom ?? 1);
        if (tall === this.split.total) return;
        this.split.total = tall;
        asksFor("the sidebar's height", cx);
      }) // Not for its width, which each step of a drag changes.
      .child(
        div()
          .relative()
          .w_full()
          .flex_none()
          .child(inbox)
          .children((narrow ? [] : (this.inside[0]?.inbox?.spins ?? [])).map((ring) => pickRing(t, ring))),
      )
      .child(div().w_full().flex_none().child(spaces))
      .child(v_flex().w_full().flex_1().min_h(0).child(agents));
  }

  // One small draw while opening. Herdr would otherwise show the children's last drawings, two centered counts.
  opening(t, width, cx) {
    const first = (name, rows, height = 0, tall = ROW) =>
      v_flex()
        .id(`${name.toLowerCase()}-opening`)
        .px(distance.side)
        .when(height >= HEADING, (el) => el.h(height).overflow_hidden())
        .child(
          h_flex()
            .h(HEADING)
            .flex_none()
            .pt(TOP_UNDER)
            .pl(distance.side)
            .gap(GAP)
            .items_center()
            .text_size(TEXT)
            .map(textStyle.section)
            .text_color(t.foreground)
            .child(svg(SECTION_ICONS[name.toLowerCase()]).size(ICON).flex_none())
            .child(name),
        )
        .child(rowBars(t, { pad: 0, gap: GAP, rows, tall }));
    const { split, drew } = this;
    this.ground(null, cx);
    // RowViews normally creates the rows after a complete draw. Prepare any it reached before a cut, too.
    const reached = this.motion.finished ? [] : [...(this.views.now?.keys() ?? [])];
    cx.timer.after(0, (cx) => {
      if (this.wasNarrow || this.drew > drew + 1) return;
      // Remember what the children are about to see, so the first agent draw doesn't wake them again.
      this.toldOf = this.listFacts(sidebarWidth());
      this.toldInTab = JSON.stringify(this.inside[0]?.inbox?.inTab());
      this.lastCloud = this.sections.cloud.found;
      this.asked = false;
      this.toldAt = Date.now();
      this.inside[0]?.inbox?.openingRows(cx);
      for (const view of this.over) cx.notify(view);
      for (const id of [...reached, ...agents().map((a) => `agent-${a.address}`), ...this.sections.openingRows()]) {
        if (!this.views.views.has(id)) this.views.make(cx, id, {});
      }
      cx.notify();
    });
    // Folded, what it has is its cell's, which says nothing about its rows.
    const inbox = split.inbox > CELL + UNDER_INBOX ? split.inbox : (this.inside[0]?.inbox?.openingHeight() ?? 0);
    const over = this.wasRail
      ? [
          first("Inbox", Math.min(ROWS, Math.floor(inbox / TWO_LINES)), Math.min(inbox, split.below() / 2), TWO_LINES),
          this.inside[1]?.spaces?.alone ? div() : first("Spaces", 1, Math.min(split.spaces, split.spacesMost())),
        ]
      : this.over;
    return this.column(first("Agents", 3), over, { t, narrow: false, width });
  }

  listFacts(width) {
    return partOf("tc-side lists", "what's new", () =>
      Object.entries({
        [WRITE]: writes(),
        "its width": width,
        "its height": this.split.total,
        "the focus": focused(),
        "the window": window(),
        settings: settings(),
        theme: theme(),
        "the agents": agents().map(({ focused: _in, ...one }) => one), // The one you're in is the focus.
        panes: panes(),
        spaces: spaces(),
        computers: machines(),
        "the layout": layout(),
      }).map(([name, one]) => [name, JSON.stringify(one)]),
    );
  }

  // Each takes its room by how tall the other is that way, which is known only once both have been drawn that way before. The
  // first time, they're drawn again with what the first try says.
  flipped(cx) {
    const { split, inside } = this,
      [inbox, spaces] = inside,
      draw = () => inside.map((view) => view.render(cx)),
      was = [split.inbox, split.spaces];
    const drawn = draw();
    Object.assign(split, { inbox: inbox.inbox.need(), spaces: spaces.spacesTall() });
    const resized = split.inbox !== was[0] || Math.abs(split.spaces - was[1]) >= 1;
    return { over: resized ? draw() : drawn, resized };
  }

  // How tall Spaces' rows are together, each measured where it's drawn (spaceList).
  rowsTall() {
    return this.rowKeys.reduce(
      (sum, key) => sum + (this.rowHeights.get(key) ?? (this.narrow ? CELL + BETWEEN : ROW)),
      0,
    );
  }
  overSpaces() {
    return this.split.inbox ? UNDER : 0; // Folded, that is the Inbox's cell or nothing.
  }
  spacesTall() {
    if (this.spaces.alone) return 0;
    return this.narrow
      ? this.rowKeys.length
        ? this.overSpaces() + this.rowsTall() + UNDER
        : 0
      : HEADING + this.rowsTall() + SPACES_END + 1;
  } // The 1 is the line under it.
  measured(cx, soon = false) {
    const tall = this.spacesTall();
    // Folded from the start, its rows were never drawn, so they count as plain ones.
    if (
      this.motion.folds.size ||
      Math.abs(tall - this.split.spaces) < 1 ||
      !(this.drawnFolded || this.rowKeys.every((key) => this.rowHeights.has(key)))
    )
      return;
    if (soon) {
      cx.timer.after(0, (cx) => this.measured(cx));
      return;
    }
    this.split.spaces = tall;
    this.told(cx);
  }

  // How tall the agents' block is while rows of it trade places, so the sections under it go along with them (shared/slides.js).
  agentsGo(block) {
    const { under, turn } = this.agents.slides;
    if (!under || this.agentsHeight === undefined) return block;
    if (this.goes?.turn !== turn) this.goes = { turn, from: this.agentsHeight + under.stood };
    return sprung(block.h(under.off ? this.goes.from - under.px : this.goes.from), under.off ? GLIDE : null, "height");
  }

  // The line under Spaces, which drags it taller or shorter. Folded it has nothing to give room to, and the folded sidebar has no line.
  grip(t) {
    const id = "spaces-grip",
      held = this.split.dragged !== null;
    return div()
      .id(id)
      .absolute()
      .left(0)
      .right(0)
      .bottom(-GRIP)
      .h(2 * GRIP)
      .cursor_row_resize()
      .on_hover(this.motion.hovering(id))
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        this.grabbed = {
          y: e.position.y,
          px: Math.min(this.split.spaces, this.split.spacesMost()),
          twice: this.gripped.count(e) === 2,
        };
      })
      .child(
        div()
          .id("spaces-grip-line")
          .absolute()
          .left(lineInset())
          .right(lineInset())
          .bottom(GRIP)
          .h(1)
          .bg(t.picked)
          .opacity(held || this.motion.has(id) ? 1 : 0),
      )
      .when(held, (el) => el.child(dragCursor("row")));
  }
  dragSpaces(e, cx) {
    if (!this.grabbed) return;
    if (e.pressed_button !== "left") return this.dropSpaces(cx);
    // A hand moves a little in a double click, and that's no drag yet.
    if (this.grabbed.twice && Math.abs(e.position.y - this.grabbed.y) <= SHAKES) return;
    this.grabbed.twice = false;
    this.split.drag(this.grabbed.px + (e.position.y - this.grabbed.y) / (settings().zoom ?? 1));
    this.told(cx);
  }
  dropSpaces(cx) {
    if (!this.grabbed) return;
    const { twice } = this.grabbed;
    this.grabbed = null;
    // A double click puts it back, as on Herdr's own edges (shared/edges.js), and one held on to is a drag.
    if (twice) this.split.reset();
    else this.split.drop();
    this.told(cx);
  }

  revealSpace() {
    if (isOnItsWay(this.scroll)) return; // You'd scrolled it, and an update doesn't take it from there.
    if (this.spaces.activeAt >= 0 && !this.drawnFolded && !this.motion.folds.size)
      this.scroll.scroll_to_item(this.spaces.activeAt);
  }

  cancelSpaceDrag(cx) {
    if (this.spaces.pressed === null) return;
    this.spaces.pressed = this.spaces.over = null;
    cx.notify();
  }

  spaceList(t, narrow, width, cx) {
    const allSpaces = spaces(),
      keyed = (key) => (narrow ? `rail-${key}` : key);
    Object.assign(this.spaces, {
      width,
      heightOf: (key) => this.rowHeights.get(keyed(key)) ?? ROW,
      asking: () => spacesNeeding(listedAgents(), terminals()),
      agents: listedAgents,
    });
    const spaceRows = this.spaces.rows(t, narrow, allSpaces);
    // GPUI reports an element's size when it first lays out and when its size changes, by id. So each row is measured
    // through a wrapper with an id of its own, and its height is kept by that, whatever comes or goes around it.
    this.rowKeys = this.spaces.keys.map(keyed);
    const folded = !narrow && this.folded(),
      folds = this.motion.folds.size > 0,
      own = this.motion.folds.has("spaces"),
      under = folds && !own; // `under` is a machine's.
    const active = allSpaces.find((s) => s.active)?.id;
    // A machine that folds moves the active one's place and the list's end, which is no reason to scroll to it.
    const shut = JSON.stringify([...this.spaces.folded]); // This computer is null in it.
    this.pressedMachine = under || this.under || (this.shut !== undefined && shut !== this.shut);
    const moved = this.spaces.activeAt !== this.revealedAt && !this.pressedMachine;
    const reveals =
      active !== this.revealed || moved || this.narrow !== narrow || this.drawnFolded !== folded || this.moved !== own;
    if (!folds) this.revealed = active;
    Object.assign(this, { revealedAt: this.spaces.activeAt, narrow, drawnFolded: folded, moved: own, under, shut });
    this.split.shut = folded;
    if (reveals && !this.stood) this.revealSpace();
    this.stood = false;
    if (this.persist) this.measured(cx, true); // For what no row's size says: one that went, or a fold that ended.
    // Past its room the list scrolls, and its last row holds the space over the line, so a cut list runs right down to it. Folded
    // there's no line, only the gap to the next group, which stays.
    if (this.spaces.alone || (narrow && !this.rowKeys.length)) return div();
    const end = narrow ? UNDER : SPACES_END,
      keys = this.rowKeys,
      most = this.split.spacesMost(),
      cut = !folded && !folds && this.spacesTall() > most + 1;
    const last = (i) => cut && !narrow && i === spaceRows.length - 1;
    return (
      v_flex()
        .id("sheet-spaces-part")
        .relative()
        .w_full()
        .min_h(0)
        .max_h(most)
        .pb((narrow || !cut ? end : 0) + (narrow ? 0 : 1))
        .when(narrow, (el) => el.pt(this.overSpaces()))
        .when(!narrow, (el) => el.child(sectionLine(t).bottom(0)))
        .text_size(TEXT)
        // The part's box, for a space's menu to stay inside; the pointer crosses it to reach a row.
        .on_mouse_move((e) => {
          this.spaces.area = e.bounds;
        })
        .on_window_mouse_move((e, cx) => {
          if (e.pressed_button !== "left") this.cancelSpaceDrag(cx);
          this.spaces.dragged(e, cx);
          this.dragSpaces(e, cx);
        })
        .when(this.spaces.holds(), (el) =>
          this.spaces.outside ? el.child(dragCursor("grabbing")) : el.cursor_grabbing(),
        )
        .on_window_mouse_up("left", (_e, cx) => this.dropSpaces(cx))
        .when(!narrow, (el) =>
          el.child(
            this.heading(
              t,
              h_flex()
                .gap(distance.icon)
                .child(div().map(textStyle.section).text_color(t.foreground).child("Spaces"))
                .when(folded, (el) => el.child(figures(allSpaces.length, TEXT))),
              this.headingButton(
                t,
                "sheet-new-space",
                "plus",
                "New space",
                () => run("space.new"),
                keysFor("space.new"),
              ),
              undefined,
              {
                width,
                rows: () => this.spaces.worth(allSpaces),
                all: true,
                titled: textPx("Spaces", TEXT) * 1.04 + 6 + figuresPx(allSpaces.length, TEXT),
                after: ICON + 16, // The button, and enough that the name isn't read as its own.
              },
            )
              .mt(HEADING_TOP)
              .mx(distance.side),
          ),
        )
        .child(
          v_flex()
            .relative()
            .w_full()
            .min_h(0)
            .child(
              v_flex()
                .id("sheet-spaces")
                .w_full()
                .min_h(0)
                .px(narrow ? 0 : 8)
                .overflow_y_scroll()
                .track_scroll(this.scroll)
                .children(down(this.scroll))
                .on_size_change((size, cx) => {
                  if (size.height === this.spacesRoom) return;
                  this.spacesRoom = size.height;
                  if (this.spaces.activeAt < 0 || this.motion.folds.size || this.pressedMachine) return;
                  this.revealSpace();
                  cx.notify();
                })
                .on_mouse_up("left", (_e, cx) => this.cancelSpaceDrag(cx))
                .children(
                  this.motion.spread("spaces", !folded, () =>
                    spaceRows.map((row, i) =>
                      div()
                        .id(`space-fit-${keys[i]}`)
                        .w_full()
                        .flex_none()
                        .when(last(i), (el) => el.pb(SPACES_END))
                        .on_size_change((size, cx) => {
                          this.rowHeights.set(
                            keys[i],
                            size.height / (settings().zoom ?? 1) - (last(i) ? SPACES_END : 0),
                          );
                          this.measured(cx);
                        })
                        .child(row),
                    ),
                  ),
                ),
            )
            .children(
              scrollBar(t, "sheet-spaces", this.scroll, { fades: t.chrome, lit: () => this.split.lit(HEADING) }),
            ),
        )
        .when(!folded && !narrow && !this.split.own, (el) => el.child(this.grip(t)))
        .when(narrow, railChange(t, "spaces", null, t.chrome, Boolean(this.overSpaces())))
    );
  }

  sortGlyph() {
    return icon(SORT_GLYPHS[groupedBySpace() ? "grouped" : "priority"], ICON);
  }
  // How the list is ordered. Its button is a heading's, as wide, on the same column.
  sort(t, empty) {
    const grouped = groupedBySpace(),
      choose = (id) => () => {
        this.split.still.free();
        setShared("agents.sort", id);
      };
    const rows = [
      {
        id: "sort-priority",
        title: "Sort agents",
        label: "Priority",
        lead: icon(SORT_GLYPHS.priority, ICON),
        checked: !grouped,
        action: choose("priority"),
      },
      {
        id: "sort-grouped",
        label: "Grouped by space",
        lead: icon(SORT_GLYPHS.grouped, ICON),
        checked: grouped,
        action: choose("grouped"),
      },
    ];
    return (
      div()
        .id("sheet-agent-sort")
        .flex_none()
        .map(textStyle.detail)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => cx.stop_propagation())
        // With no agents there is nothing to sort: dimmed like the Changes panel's idle switches, still working.
        .when(empty, (el) => el.opacity(FADE.off))
        .child(
          this.sortMenu.render(
            t,
            swap(t, "sort-icon", grouped, icon(SORT_GLYPHS.priority, ICON), icon(SORT_GLYPHS.grouped, ICON)),
            rows,
            {
              width: 200,
              tip: { title: "Sort agents", ends: [{ text: grouped ? "grouped by space" : "by priority" }] },
              align: "right",
              icon: true,
            },
          ),
        )
    );
  }

  // Once every repo is hidden, Your PRs is gone. A right click in empty space still brings them back.
  restoreMenu(el) {
    return el.when(hiddenRepos().length > 0, (el) =>
      el.on_mouse_down("right", (e, cx) => {
        this.sections.cards.goes(cx);
        openHidden(e.position);
      }),
    );
  }
  // The folded sidebar's: a count for each state, and the list itself beside it while they're pointed at (rail.js).
  agentRail(t, cx) {
    this.ground(null, cx);
    this.wasRail = true;
    this.agents.strip.leave();
    this.sections.pipeline.due(cx);
    Object.assign(this.agents, { git: this.sections.pipeline.folders, width: cardAs() });
    this.sections.look = this.top.drawn = null; // Nothing is kept at either end, so nothing there can change.
    const { agents, sections } = this,
      wasUp = this.agentsUp;
    this.agentsUp = this.rail.cards.shows(AGENTS);
    const at = agents.arrange(cx, this.agentsUp && !wasUp);
    agents.folds(at);
    this.stand(this.rail.cards);
    // macOS keeps the window's own buttons where the fold button is, so there's one down here.
    const ends = lightsRoom() > 0,
      { split } = this,
      most = split.spacesMost();
    const cell = this.rail.render(t, {
      counts: agents.counts(at),
      // With no agents at all, what's new of them still needs a mark for its dot.
      face:
        agents.face(t, at) ??
        (railHasChange(t, "agents") ? icon(SECTION_ICONS.agents, GLYPH).text_color(t.muted) : null),
      holding: Boolean(shared(HOLDING)) && at.list.some((a) => agents.isHq(a)),
      cells: sections.cells(),
      list: (id, width) => (id === AGENTS ? this.agentsCard(t, at) : sections.inCard(t, id, width)),
      unfold: (id) => {
        if (id !== AGENTS) sections.opensAt(id);
        toggleSidebar();
      },
      roomFor: (tall, close) => split.countsRoom(tall, BETWEEN + (ends ? CELL : 0), close),
    });
    if (this.persist && split.spacesMost() !== most) cx.timer.after(0, (cx) => this.told(cx));
    const lists = sections.listsActivity();
    putList("activity", lists ? { cards: this.rail.cards, id: ACTIVITY_LIST } : null);
    return v_flex()
      .id("sheet-agents-part")
      .relative()
      .map((el) => this.restoreMenu(el))
      .size_full()
      .min_h(0)
      .items_center()
      .pb(BETWEEN)
      .text_size(TEXT)
      .line_height(LINE_TALL)
      .children(
        [
          cell,
          div().flex_1(),
          ends && this.cell(t, "sheet-agents-expand", "sidebar", "Expand sidebar", () => toggleSidebar()),
          lists &&
            this.rail.hung(t, "activity", pageTop("activity") - this.partTop(), () =>
              sections.inCard(t, "activity", cardAs()),
            ),
        ].filter(Boolean),
      );
  }

  // How far down the window this part starts.
  partTop() {
    const { split } = this;
    return listsAt(findNode(layout(), SIDEBAR.id)) + split.inbox + Math.min(split.spaces, split.spacesMost());
  }

  // Check the scroll and layout only when a turn is due. A row out of sight doesn't take a turn from one in sight.
  animals(cx) {
    const { cards, pointed, slides } = this.agents;
    if (cards.live(cards.on) || pointed || slides.moves) return;
    let shown, tops, from, height;
    cards.plays.tick(
      cx,
      (cx, id) => cards.tell(cx, id),
      (id) => {
        shown ??=
          (this.wasRail ? this.rail.cards.shows(AGENTS) : !this.folded()) && !findNode(layout(), SIDEBAR.id)?.hidden;
        if (!shown) return false;
        if (!tops) {
          const scroll = this.wasRail ? this.rail.rows[AGENTS].scroll : this.scroll;
          height = this.wasRail ? scroll.viewport_size().height : this.listHeight;
          from = scroll.offset().y;
          const { beside } = this.agents;
          tops = this.wasRail ? slides.tops(beside.keys(), beside) : slides.tops(slides.order ?? []);
        }
        const y = tops.get(id.slice("agent-".length)) - from;
        return y >= 0 && y + ROW <= height;
      },
    );
  }

  // All the agents, under the open sidebar's heading with its sort button.
  agentsCard(t, at) {
    const its = this.agents.rows(t, at),
      rows = its.length ? its : [noAgents(t)];
    return {
      top: this.heading(t, this.agentsTitle(t), canGroup() ? this.sort(t, !at.ordered.length) : null, null),
      rows,
    };
  }
  // Folded, the lists' rows are in the cards of the strip's cells, which `holder` has, and it's null where they stand in the sidebar.
  stand(holder) {
    for (const one of [this.agents, this.sections]) {
      one.within = holder;
      one.cards.standIn(holder);
    }
  }

  skyOver(t, hills, tall, width) {
    const room = div()
      .id("hills-sky-room")
      .absolute()
      .left(0)
      .bottom(HORIZON)
      .w(width)
      .h(tall)
      .overflow_hidden()
      .transition("height", SKY_GOES);
    return this.views
      .part(t, "hills-sky", () => hills.sky(tall), room, { look: `${tall} ${hills.look("sky")}` })
      .child(
        this.views.part(t, "hills-falls", (t) => hills.falls(t, tall), div().absolute().inset_0(), {
          look: `${tall} ${hills.look("falls")}`,
        }),
      )
      .children(hills.lives("sky", tall));
  }
  // Tells the foot, which goes on with the hills' ground (`groundUnder`). By a timer, since a draw tells nobody, and one that was cut off by then
  // has shown no hills: on a full computer the foot was a dark bar under the gray ones of `opening` (2027-01-01).
  ground(color, cx) {
    if (color !== (told(GROUND) ?? null) && this.persist)
      cx.timer.after(0, () => {
        if (!this.motion.whole) return;
        tell(GROUND, color, { quiet: true });
        wake(GROUND);
      });
  }
  // The hills at the bottom, or their heading while they're folded away. `goes` is how they get from one to the other, and null once they're
  // away: then none of them is drawn, and nothing there has a timer.
  hills(t, hills, { isShut, givesWay, goes, sky, width }) {
    const room = div()
      .id("hills-room")
      .relative()
      .flex_none()
      .w(width)
      .h(hillsHigh(isShut ? "shut" : this.sections.form));
    const head = () =>
      div()
        .id("hills-shut")
        .absolute()
        .bottom(LIST_END)
        .left(8)
        .right(8)
        .child(
          heading(t, "hills", "Hills", {
            label: t.foreground,
            closed: true,
            icon: SECTION_ICONS.hills,
            onClick: (cx) => this.sections.foldHills(cx),
          }),
        );
    if (!goes || !hills) return room.child(head());
    const strip = div()
      .id("hills-strip-all")
      .absolute()
      .left(0)
      .bottom(0)
      .w(width)
      .h(hills.high)
      .on_hover(hills.points)
      .on_mouse_move(({ bounds }) => (this.agents.strip.box = bounds))
      .children(
        // Each in a view of its own, so a step draws the fog, and neither the hills nor what can be pointed at.
        ["back", "fog", "front", "more", "crew", "fliers", "people"].flatMap((layer) => [
          // In this view and no other, or Herdr would lay out all of the sidebar at each step they turn.
          ...(layer === "crew"
            ? partOf("tc-side lists", "the moving lights on the hills", () => hills.lives("land"))
            : []),
          this.views.part(t, `hills-${layer}`, hills[layer], div().absolute().inset_0(), {
            look: hills.look(layer),
          }),
        ]),
      )
      .child(
        this.views.part(
          t,
          "hills-fold",
          (t) => this.agents.strip.foldButton(t, () => this.onList((cx) => this.sections.foldHills(cx))),
          div().absolute().top(0).right(0).size(40),
        ),
      );
    return goes
      .box(room)
      .child(goes.fades(goes.inside(strip)))
      .children(!givesWay && this.motion.folds.has("hills") ? [goes.comes(head())] : []);
  }
  // `lap` names each piece of it in the log (`laps` in stalls.js).
  agentList(t, width, cx, lap) {
    if (this.wasRail) {
      this.sections.cameAt = Date.now();
      for (const { cards } of [this.agents, this.sections]) cards.sweeps();
    }
    this.wasRail = false;
    putList("activity", null);
    this.agents.width = width;
    this.agents.scrolled = this.top.turned;
    this.stand(null);
    if (this.rail.cards.on) {
      this.rail.cards.reset();
      this.agents.hovered = null;
      this.agents.leaveOpen = null;
    } // Unfolded with its card open.
    // The agents' rows show the git the pipeline looked up, so one lookup serves both.
    this.sections.pipeline.due(cx);
    this.agents.git = this.sections.pipeline.folders;
    lap("getting ready");
    const folded = this.folded(),
      at = this.agents.arrange(cx);
    lap("their order");
    const rows = this.agents.rows(t, at);
    lap("the agents");
    const sectionRows = this.sections.rows(t, width);
    lap("the rows under them");
    this.sections.scrollTo(this.scroll, 2, cx);
    const below = this.sections.bottom(t, this.scroll, this.agentsHeight, this.listHeight);
    // Folded away it's not drawn at all, but on its way there it's still what it was.
    const { form } = this.sections,
      isShut = form === "shut",
      { givesWay } = this.sections,
      hillsGo =
        form || (givesWay && this.motion.folds.has("hills"))
          ? this.motion.part("hills", "hills", Boolean(form) && !isShut, givesWay ? 0 : placeOf("shut"))
          : null,
      hills = this.agents.hillsAt(t, form && !isShut ? form : hillsGo ? this.sections.wasHills : null, width);
    Object.assign(this.sections, {
      hillsHigh: hillsHigh,
      airIn: (whole) => Math.max(0, airIn(whole) - leastAir(windowTall())),
      skyIn: (form, whole, free) =>
        form === "hills" ? skyTall({ hills: hillsHigh(form), horizon: HORIZON, free, whole, wide: width }) : null,
    });
    this.ground((!isShut && !this.motion.folds.has("hills") && hills?.foot) || null, cx);
    lap("the hills and what's under the list");
    const sky = hills ? this.sections.sky : null;
    const empty = !at.ordered.length, // One that closed under the pointer still has its row.
      says = this.agentsSays(folded);
    const waiting = this.agentWait;
    if (empty || waiting.wait) waiting.look(!folded && empty && loading(), cx);
    // Its look alone has the sort button's glyph where the button has it.
    this.sections.faces.set("agents", {
      press: (cx) => this.fold(cx),
      draw: (live, t) =>
        this.heading(
          t,
          this.agentsTitle(t, says),
          folded || !canGroup()
            ? null
            : live
              ? this.sort(t, empty)
              : h_flex()
                  .size(ROW)
                  .flex_none()
                  .items_center()
                  .justify_center()
                  .text_color(t.muted)
                  .when(empty, (el) => el.opacity(FADE.off))
                  .child(this.sortGlyph()),
          live ? (cx) => this.top.press("agents", cx) : null,
          {
            width,
            rows: () => this.agents.worth(at),
            all: true,
            titled:
              textPx(`Agents ${says.total}`, TEXT) * 1.04 +
              (says.needs ? DOT_PX + textPx(count(says.needs, "needs you", "need you"), TEXT) + 12 : 0),
            dot: !says.needs,
            gives: canGroup(), // The sort button is there.
          },
        ),
    });
    // While Agents opens or closes, a heading the footer has isn't in the moving list too. Its rows still slide.
    const moved = below && this.motion.folds.has("agents") ? this.sections.kept.split("|") : [];
    const inList = sectionRows.map((row, i) => {
      const { section, heading } = this.sections.laid[i];
      if (heading && moved.includes(section)) row = row.invisible();
      return i < sectionRows.length - 1 ? row : div().w_full().flex_none().pb(LIST_END).child(row);
    });
    return (
      v_flex()
        .id("sheet-agents-part")
        .relative()
        .size_full()
        .min_h(0)
        .pt(TOP)
        .text_size(TEXT)
        .map((el) => this.restoreMenu(el))
        .map(
          sized("sheet-agents-part", (tall, cx) => {
            this.sections.whole = tall - TOP - LIST_END;
            this.sections.moved(cx);
          }),
        )
        // Behind the list, or its words would be under the sky.
        .children(
          sky
            ? [
                hillsGo.fades(
                  div()
                    .id("hills-sky-goes")
                    .absolute()
                    .inset_0()
                    .child(this.skyOver(t, hills, sky, width)),
                ),
              ]
            : [],
        )
        .child(
          v_flex()
            .id("sheet-agents-room")
            .min_h(0)
            .flex_1()
            .map(
              sized("sheet-agents-room", (tall, cx) => {
                const first = !this.listHeight;
                this.listHeight = tall - LIST_END;
                if (first) asksFor("the room for the list", cx);
                else this.sections.moved(cx, { room: this.listHeight });
              }),
            )
            .child(
              div()
                .relative()
                .min_h(0)
                .flex_1()
                .child(
                  v_flex()
                    .id("sheet-agents")
                    .w_full()
                    .h_full()
                    .px(distance.side)
                    .overflow_y_scroll()
                    .track_scroll(this.scroll)
                    .on_scroll_wheel((_e, cx) => {
                      this.top.turns(cx);
                      afterScroll(cx, (cx) => this.sections.moved(cx));
                    })
                    .children(down(this.scroll))
                    .child(this.top.marker)
                    // In one block, whose height says where the sections under it start.
                    .child(
                      v_flex()
                        .id("agents-block")
                        .flex_none()
                        .on_mouse_move(() => this.split.still.moves("agents"))
                        .on_hover((over, cx) => {
                          this.agents.pointed = over;
                          if (over) this.split.still.moves("agents");
                          else this.split.still.leaves("agents", cx);
                        })
                        .map((block) => this.agentsGo(block))
                        .child(
                          v_flex()
                            .id("agents-rows")
                            .flex_none()
                            .when(!sectionRows.length, (block) => block.pb(LIST_END))
                            // In the slot of the status header it stands in for: 5px above and below an 18px line make
                            // its 28px, so the first line centers where that header's text would, wrapped or not.
                            .children(
                              this.motion.folded("agents", !folded, () => {
                                const shown = empty && !loading() ? [noAgents(t), rowsEnd("agents", "line")] : rows;
                                if (!waiting.wait) return shown;
                                return [
                                  waiting.wait
                                    .around("agents-loading", v_flex().children(shown), () =>
                                      rowBars(t, { pad: 0, gap: GAP, rows: 3 }),
                                    )
                                    .flex_none()
                                    .when(!waiting.wait.over, (el) => el.h(3 * ROW)),
                                ];
                              }),
                            )
                            .map(
                              sized("agents-rows", (tall, cx) => {
                                const first = this.agentsHeight === undefined;
                                this.agentsHeight = tall;
                                if (first) asksFor("the height of the agents", cx);
                                else this.sections.moved(cx, { above: this.agentsHeight });
                              }),
                            ),
                        ),
                    )
                    .children(inList),
                )
                .child(dragBar("sheet-agents", this.scroll))
                .child(
                  this.views.part(
                    t,
                    "bar",
                    (t) =>
                      div()
                        .size_full()
                        .children(
                          // Into the plain color even where the light over a short Inbox just reaches: it has all but ended there, and a row
                          // cut under the heading with no fade says nothing of the ones above it.
                          scrollBar(t, "sheet-agents", this.scroll, { fades: t.chrome, stays: true, drags: false }),
                        ),
                    div().absolute().inset_0(),
                  ),
                ),
            )
            .when(Boolean(below), (el) => el.child(below)),
        )
        // Under the list and what's kept there, and never of its room, so it's there however long the list is.
        .children(hills || isShut ? [this.hills(t, hills, { isShut, givesWay, goes: hillsGo, sky, width })] : [])
        // After the list, since Herdr then places it once the list has moved, or it'd be a step behind.
        .child(
          this.views.part(
            t,
            "top",
            (t) => this.top.draw(t, this.sections.faces),
            div()
              .absolute()
              .top(0)
              .left(0)
              .right(0)
              .h(TOP + TOP_UNDER),
          ),
        )
    );
  }

  // Herdr is closing, or this sidebar is.
  close() {
    keepBoxes();
    saveComments(true);
  }
  render(cx) {
    const drawn = this.motion.drawing(cx, () => this.draw(cx));
    this.drew++; // Only here, since one that's cut off never gets this far.
    return LISTS.includes(this.part) && this.split.alone
      ? this.rested(v_flex().id("sheet-alone").size_full().min_h(0)).child(drawn)
      : drawn; // As tall as its block, past which it scrolls.
  }
  draw(cx) {
    if (window()?.visible) this.motion.seen(); // Before the steps are drawn, since the first draw back can come before the tick.
    const t = dress(this.motion.on(theme(), cx));
    if (this.card) return this.card.render(t);
    const root = layout();
    const node = findNode(root, SIDEBAR.id);
    const width = sidebarWidth(node);
    const narrow = (this.split.narrow = !expanded(width)),
      inside = insideOf(width, narrow), // What the panel leaves of it.
      blockTall = (id) => findNode(root, id)?.size?.px ?? 0,
      panel = (y, el) => sidePanel(t, { y, width, narrow }, el);
    if (onFrame(narrow)) t.chrome = t.canvas; // What fades into the sidebar's color fades into the frame's there.
    this.motion.tipsWithin = width; // Its tooltips keep to the sidebar.
    this.motion.tipsAfter = narrow && !this.inbox?.card.open && !this.rail?.cards.warm ? PEEK_MS : undefined; // Not in an open list.
    const flipped = this.wasNarrow !== undefined && this.wasNarrow !== narrow;
    if (flipped) forgetChange(this.motion);
    this.wasNarrow = narrow;
    if (this.part === "top") rememberWidth(root, node);
    switch (this.part) {
      case "top":
        return panel(0, topRow(t, { narrow, width: inside })).children(measureFonts());
      case "foot":
        return panel(
          windowTall() - blockTall("sidebar-footer"),
          this.views.drawing(cx, () => this.footer(t, narrow, inside)),
        );
      case "inbox":
        this.leftOut = this.inbox.leavesOut();
        return this.inbox.render(t, narrow, inside, cx);
      case "agents": {
        if (!this.agents) return div().size_full();
        const flips = this.over && flipped && !checking();
        if (flips) this.split.folds(narrow);
        // Opening used to draw the agent list, Inbox and Spaces (sometimes twice) in one 50 ms turn.
        // Let the two views lay themselves out. If the last draw was interrupted, Herdr still has its
        // previous picture even though `wasNarrow` and the split have already changed.
        const unmeasured = !this.drew && !this.split.total && !this.listHeight;
        const retry = !this.motion.finished && (!this.loadedWide || this.motion.missed > 1);
        if (this.over && !narrow && (flips || retry || unmeasured) && !checking()) {
          const why = retry ? "the gray bars after a cut" : "the opening bars";
          return partOf("tc-side lists", why, () => panel(listsAt(node), this.opening(t, inside, cx)));
        }
        const draw = () =>
          this.views.drawing(cx, () => (narrow ? this.agentRail(t, cx) : this.agentList(t, inside, cx, lap)));
        const lap = laps("tc-side lists");
        let list = draw();
        lap("the list around them");
        if (!this.over) return list;
        // A new cloud list doesn't change any terminal, so wake the Inbox ourselves, even with Cloud folded.
        if (this.lastCloud !== this.sections.cloud.found) {
          this.lastCloud = this.sections.cloud.found;
          this.asked = true;
        }
        // Only the folded counts need both heights in this frame.
        let over = this.over;
        if (flips && narrow) {
          const now = this.flipped(cx);
          over = now.over;
          if (now.resized) list = draw();
        }
        // Herdr draws only the views it placed when a doc, a session or anything shared changes, so the ones in here are told.
        // Not in the middle of a slide, which another draw of the window would take a frame from. A fold can't wait for that: the
        // next draw would show the lists as they were.
        // News of the terminals and a write wake them by themselves, where they show any of it (shared/lists.js), and what the pointer does to a group's
        // heading is nothing to them, so with nothing else new they're left alone. Ten seconds is for what this can't see.
        const { byLists } = this.motion,
          rest = this.listFacts(width),
          changed = rest.flatMap(([name, one], i) => (one === this.toldOf?.[i][1] ? [] : [name])),
          news = changed.filter((name) => name !== WRITE),
          onlyLists = !this.asked && !news.length && Date.now() - this.toldAt < 10_000,
          // Going to another tab is news to Spaces, and to the Inbox only by what it says goes with the tab.
          inTab = JSON.stringify(this.inside[0]?.inbox?.inTab()),
          onlySpaces = !this.asked && news.length && news.every((name) => PLACES.has(name)) && inTab === this.toldInTab;
        if (this.toldOf)
          counts(
            `the sidebar's lists, for ${changed.join(" and ") || (this.asked ? "a part over them" : byLists || "one of their own")}`,
          );
        this.motion.byLists = this.asked = false;
        this.toldOf = rest;
        if (!onlyLists) this.toldInTab = inTab;
        // How often each had drawn by now. One that draws after this has the news already, as the Inbox does in the same frame where it was
        // what saved something, like an answer from Home, and telling it had the window drawn once more.
        const drawn = this.inside.map(({ drew }) => drew);
        if (!onlyLists) this.owes = [onlySpaces ? (this.owes?.[0] ?? null) : drawn[0], drawn[1]];
        if (!onlyLists && !onlySpaces) this.toldAt = Date.now();
        const tells = (cx) => {
          // A fold drew them right in here, and Herdr's own ones are still the old.
          this.over.forEach((view, i) => {
            if (flips || this.owes?.[i] === this.inside[i].drew) cx.notify(view);
          });
          this.telling = this.owes = null;
        };
        if (!checking()) {
          if (flips) cx.timer.after(0, tells);
          else if (!onlyLists) this.telling ??= cx.timer.after(hushed(), tells);
        }
        const column = panel(listsAt(node), this.column(list, over, { t, narrow, width: inside }));
        this.loadedWide = !narrow;
        return column;
      }
      default:
        return this.spaces ? this.spaceList(t, narrow, inside, cx) : div().size_full();
    }
  }
}
