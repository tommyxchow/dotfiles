// Modified by tc from Herdr's sheet-side (version in mod.json), under the Apache
// License 2.0 (herdr-app/LICENSE in the dotfiles repo). This copy draws the spaces
// and agents parts of the `tc` layout and its top; the foot stays on Herdr's own
// sheet-side. Changes here: the top row is drawn in top.js, where the search box looks like every other
// text box of ours, with a magnifier in place of Herdr's picture, and the button beside it has our own tooltip; both lists' scroll edges fade into the sidebar while
// more of the list sits past them, as overlays that take no room (Herdr's lists
// have none); the agents list gets the sidebar's width and the view's cx, for its
// status lines and its workers' git, and has under it the work that is no agent's here, which the folded
// sidebar counts with them, and Activity (sections.js); a part of its own above Spaces,
// Inbox (inbox.js), has what waits on the person; the Agents heading counts every agent, helpers
// included, folded or not, the same in both views, and grouped by space its "need you"
// counts each Needs you mark, helpers' too (Herdr's counts top-level agents only); the
// sort button dims with no agents to sort; both lists end
// 6px above the divider below them, so a short list's last row doesn't sit on it; the
// text, rows, corners and icons take our mods' shared sizes (shared/look.js), and counts draw
// tabular digits (shared/figures.js); the Spaces and Agents headings' buttons draw a
// glyph the size of the rows' chevrons, centered on the column of the rows' marks and chevrons
// (Herdr's 15px glyph sits 7px left of it), and the sort button's Priority glyph is Lucide's
// (ISC) arrow-down-wide-narrow, not Herdr's clock, which reads as history; the sort menu is
// the one our panels' headers open (shared/menu.js), with the button's glyphs, under its button
// with their right edges lined up (Herdr's agents mod draws it at the pointer, across the
// terminals); the folded sidebar has no headings, and a count for each state in place of an icon for each agent (rail.js); all of it is drawn in our look (shared/look.js); the Spaces part takes the height its rows need, up to the height a drag set
// (sidebar.js); what the agents list and Inbox know is shared with the Home page (home.js); the line shown with no agents sits in a status header's slot, its first line
// centered where the header's text is. The lists' own changes are listed in spaces.js and
// agents.js.

import { View, div } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { checking, layout, openOverlay, props, run, setShared, settings, shared, spaces, terminals, theme, updates, window } from "herdr";
import { searchBox, topRow } from "./top.js";
import { AgentList, agentCount, groupedBySpace, listedAgents, needsYouCount } from "./agents.js";
import { HomeShare, MarkShare } from "./home.js";
import { Inbox } from "./inbox.js";
import { SORT_GLYPHS, icon } from "./menus.js";
import { CARD_AS, HOLDING, LIST_FADE, loading } from "./parts.js";
import { Rail } from "./rail.js";
import { Sections } from "./sections.js";
import { SpaceList } from "./spaces.js";
import { DEFAULT_SIDEBAR_WIDTH, expanded, findNode, fitRail, fitSpaces, NO_CEILING, rememberWidth, SIDEBAR, spacesFitKey, spacesRoom, tellSplit, toggleSidebar } from "./sidebar.js";
import { afterScroll, fadeEdges, fades } from "./shared/fade.js";
import { figures } from "./shared/figures.js";
import { count } from "./shared/format.js";
import { NEEDS, STOPPED, WORK } from "./shared/home-data.js";
import { TEXT, ROW, ICON, dress, lookOf } from "./shared/look.js";
import { Menu } from "./shared/menu.js";
import { Motion, lights } from "./shared/motion.js";
import { tipOn } from "./shared/tip.js";

// Room under each list, the same as the Agents heading's top margin. The last row holds it, so it
// scrolls with the rows and a cut list fades right at the edge, with no empty strip under it. As
// padding on the list, scrolling to the last row would stop short of it and leave that row faded.
// Spaces folded to its heading has no rows, so its part holds it.
const LIST_END = 6;

export default class SheetSide extends View {
  init(_props, cx) {
    const options = props();
    this.motion = new Motion();
    this.part = options?.part ?? "spaces";
    const persist = !checking();
    this.persist = persist;
    if (this.part === "inbox") {
      this.inbox = new Inbox(cx, persist);
      // For what a row's own size doesn't report: one that went, and the room it shares changing.
      const home = new HomeShare(NEEDS, () => this.inbox.forHome());
      if (persist) cx.timer.every(250, (cx) => { if (window()?.visible) { this.inbox.fit(); this.inbox.moved(cx); this.inbox.closeIfLeft(cx); home.tick(); } });
    }
    if (this.part === "spaces") { this.spaces = new SpaceList(cx, persist); this.rowHeights = new Map(); this.rowsKey = ""; this.rowsDrawn = 0; this.partHeight = 0; }
    else if (this.part === "agents") { this.agents = new AgentList(cx, persist); this.sections = new Sections(cx, persist); this.agents.work = this.sections.work; this.rail = new Rail(); this.sortMenu = new Menu("sheet-agent-sort-menu", cx); }
    if (this.part === "spaces" || this.part === "agents") {
      this.scroll = ScrollHandle.new();
      this.fadesDrawn = "";
      // A fade comes or goes when rows or the list's height change, which the
      // list's own events don't all report.
      const home = this.agents && new HomeShare(WORK, () => { if (loading()) return null; const agents = this.agents.forHome(); return { agents, loose: this.sections.forHome(agents) }; });
      const marks = this.agents ? [new MarkShare(() => (loading() ? null : this.agents.tabMarks())), new MarkShare(() => (loading() ? null : this.agents.stopped()), STOPPED)] : [];
      if (persist) cx.timer.every(250, cx => {
        if (!window()?.visible) return;
        home?.tick();
        for (const one of marks) one.tick();
        if (this.agents) { fitRail(); this.rail.moved(cx); }
        this.sortMenu?.closeIfLeft(cx);
        if (this.part === "spaces") this.fitSpaces();
        if (fadeEdges(this.scroll) !== this.fadesDrawn) cx.notify();
        this.sections?.moved(cx);
      });
    }
  }

  // `glyph` is a workspace-chrome icon's name, or the path of one of this mod's own svgs.
  button(t, id, glyph, label, action) {
    return h_flex().id(id).size(ROW).flex_none().items_center().justify_center().rounded(lookOf(t).corner)
      .text_color(t.muted).map(lights(t, id)).hover(s => s.text_color(t.foreground)).cursor_pointer().map(tipOn(t, id, label))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action)
      .child(icon(glyph, ICON));
  }

  // A list heading's button: its glyph the size of the rows' chevrons and pin, centered on the
  // column their marks and chevrons share 23px in from the sidebar's edge. mr(-7) lets the 28px
  // box reach past the heading's padding to get there, and a folded list's heading has its own chevron there.
  headingButton(t, id, glyph, label, action) {
    return this.button(t, id, glyph, label, (e, cx) => { cx?.stop_propagation(); action(e, cx); }).when(!this.folded(), el => el.mr(-7));
  }

  // "Agents 12": the window has no status row to count them. Grouped by space, no
  // "Needs you" group says how many need you, so the heading does, one per Needs you mark.
  // Folded, no row says it either.
  agentsTitle(t, closed = false) {
    const all = terminals();
    const list = listedAgents(all);
    const total = agentCount(list, all);
    const needs = closed || groupedBySpace() ? needsYouCount(list, all) : 0;
    return h_flex().gap(6).items_center().child(div().text_color(t.muted).child("Agents"))
      .when(total > 0, el => el.child(div().text_color(t.dim).opacity(0.8).child(figures(total, TEXT))))
      .when(needs > 0, el => el.child(div().text_color(t.ansi9).child(count(needs, "needs you", "need you"))));
  }

  // Spaces and Agents fold by their heading as the sections under them do (parts.js), each
  // remembered. The folded sidebar has no headings.
  folded() { return localStorage.getItem(`${this.part}.folded`) === "true"; }
  heading(t, title, button) {
    const closed = this.folded();
    return h_flex().id(`section-${this.part}`).h(ROW).mb(2).flex_none().px(8).gap(6).items_center().rounded(lookOf(t).corner).font_medium().text_color(t.dim)
      .map(lights(t, `section-${this.part}`)).cursor_pointer().on_click((_e, cx) => { localStorage.setItem(`${this.part}.folded`, String(!closed)); cx.notify(); })
      .child(title).child(div().flex_1()).when(Boolean(button), el => el.child(button))
      .when(closed, el => el.child(icon("chevron-right", ICON)));
  }

  footer(t, narrow) {
    const machine = spaces().find(s => s.active)?.machine ?? null;
    const label = machine ?? "This computer";
    const openMachines = () => openOverlay({ mod: "sheet-side", kind: "popup", width: 220, height: 320,
      props: { menu: "machines" } });
    const { app, mode } = updates();
    const settings = this.button(t, "sheet-settings", "settings", "Settings", () => run("app.settings"))
      .relative().when(Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading))), el => el.child(div().absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
    if (narrow) return h_flex().size_full().items_center().justify_center()
      .child(this.button(t, "sheet-machines", machine ? "server" : "monitor", label, openMachines).w(22))
      .child(settings.w(22));

    // A hairline like the one over Agents: a long list ends here instead of running into the footer.
    return h_flex().size_full().px(8).items_center().justify_between().border_t(1).border_color(t.border)
      .child(h_flex().id("sheet-machines").h(28).min_w(0).px(8).gap(9).items_center().rounded(7)
        .text_size(12.5).text_color(t.muted).map(lights(t, "sheet-machines", { radius: 7 })).hover(s => s.text_color(t.foreground)).cursor_pointer().on_click(openMachines)
        .child(icon(machine ? "server" : "monitor", 15))
        .child(div().min_w(0).truncate().child(label)).child(icon("chevron-down", 13)))
      .child(settings);
  }

  // Gives the Spaces part the height its rows need, under the ceiling a drag set (sidebar.js).
  // That is the part's height less the list's viewport plus the rows' own heights, so the
  // heading and a search row count too. The rows are measured one by one (spaceList), since
  // the scroll handle's content is never shorter than its viewport. It runs from the timer,
  // so a drag stores its ceiling a few times a second, not every frame. A resize lands a frame
  // or two later; a size change before then is a drag (sizeChanged), and none within a second
  // means Herdr refused it, like a height under the part's least: the part stays
  // where Herdr kept it, that height counts as the fit's own, and it isn't asked for again.
  fitSpaces() {
    const part = this.partHeight, view = this.scroll.viewport_size().height, folded = this.folded() && !this.narrow;
    const rows = [...this.rowHeights.values()].reduce((sum, h) => sum + h, 0);
    if (!this.persist || !part || (!folded && !rows)) return;
    const key = spacesFitKey();
    if (this.fitAsked) {
      if (Math.abs(part - this.fitAsked.px) > 1) {
        if (Date.now() - this.fitAsked.at < 1000) return;
        this.refused = { px: this.fitAsked.px, kept: part };
        setShared(key, { ...shared(key), set: part });
      }
      this.fitAsked = null;
    }
    const saved = shared(key);
    const { px, save } = fitSpaces(part, part - view + rows, saved, spacesRoom());
    // What a drag gives a folded list isn't room for its rows.
    if (folded) save.cap = saved?.cap ?? NO_CEILING;
    if (px !== null && this.refused && px === this.refused.px && Math.abs(part - this.refused.kept) <= 1) return;
    if (saved?.cap !== save.cap || saved?.set !== save.set) setShared(key, save);
    if (px === null) return;
    this.fitAsked = { px, at: Date.now() };
    run("layout.resize", { id: "spaces", px });
  }

  // The part's height, in script px (GPUI reports window px). A change that isn't the height a
  // fit asked for is a drag, which ends the wait for that resize and any refusal.
  sizeChanged(height) {
    this.partHeight = height / (settings().zoom ?? 1);
    if (this.fitAsked && Math.abs(this.partHeight - this.fitAsked.px) > 1) this.fitAsked = this.refused = null;
  }

  revealSpace() {
    if (this.spaces.activeAt >= 0 && !this.drawnFolded) this.scroll.scroll_to_item(this.spaces.activeAt);
  }

  cancelSpaceDrag(cx) {
    if (this.spaces.pressed === null) return;
    this.spaces.pressed = this.spaces.over = null;
    cx.notify();
  }

  spaceList(t, narrow, mac, width) {
    const searchRow = mac && !narrow && !window()?.fullscreen;
    const allSpaces = spaces();
    this.spaces.width = width;
    const spaceRows = this.spaces.rows(t, narrow, allSpaces);
    // GPUI reports an element's size when it first lays out and when its size changes, by id.
    // Each row is measured through a wrapper whose id changes with the set of rows, so when a
    // row comes or goes every row reports again, rather than leaving heights under the wrong row.
    const folded = !narrow && this.folded();
    const rowsKey = `${narrow}|${folded}|${spaceRows.length}|${allSpaces.map(s => s.id).join(",")}`;
    if (rowsKey !== this.rowsKey) { this.rowsKey = rowsKey; this.rowsDrawn++; this.rowHeights.clear(); }
    const active = allSpaces.find(s => s.active)?.id;
    if (active !== this.revealed || this.spaces.activeAt !== this.revealedAt || this.narrow !== narrow || this.drawnFolded !== folded) {
      this.revealed = active;
      this.revealedAt = this.spaces.activeAt;
      this.narrow = narrow;
      this.drawnFolded = folded;
      this.revealSpace();
    }
    return v_flex().id("sheet-spaces-part").size_full().min_h(0).when(folded, el => el.pb(LIST_END)).text_size(TEXT)
      .on_size_change((size) => this.sizeChanged(size.height))
      // The part's box, for a space's menu to stay inside; the pointer crosses it to reach a row.
      .on_mouse_move(e => { this.spaces.area = e.bounds; })
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button !== "left") this.cancelSpaceDrag(cx);
      })
      .when(searchRow, el => el.child(h_flex().flex_none().px(8).child(searchBox(t, width))))
      .when(!narrow, el => el.child(this.heading(t, h_flex().gap(6).child(div().text_color(t.muted).child("Spaces")).when(folded, el => el.child(figures(allSpaces.length, TEXT))),
        this.headingButton(t, "sheet-new-space", "plus", "New space", () => run("space.new"))).mt(LIST_END).mx(8)))
      .when(narrow, el => el.pt(LIST_END))
      .child(div().relative().flex_1().min_h(0)
        .child(v_flex().id("sheet-spaces").size_full().px(narrow ? 0 : 8)
          .overflow_y_scrollbar().mode("hover").track_scroll(this.scroll)
          .on_size_change((_size, cx) => {
            if (this.spaces.activeAt < 0) return;
            this.revealSpace();
            cx.notify();
          })
          // Redraw only when an edge's fade comes or goes, not on every wheel step.
          .on_scroll_wheel((_e, cx) => afterScroll(cx, (cx) => { if (fadeEdges(this.scroll) !== this.fadesDrawn) cx.notify(); }))
          .on_mouse_up("left", (_e, cx) => this.cancelSpaceDrag(cx))
          .children((folded ? [] : spaceRows).map((row, i) => div().id(`space-fit-${this.rowsDrawn}-${i}`)
            .when(i === spaceRows.length - 1, (el) => el.pb(LIST_END)).on_size_change((size) => this.rowHeights.set(i, size.height / (settings().zoom ?? 1))).child(row))))
        .children(fades(t.chrome, this.fadesDrawn = fadeEdges(this.scroll))));
  }

  // How the list is ordered. Its button is a heading's, as wide, on the same column.
  sort(t, empty) {
    const grouped = groupedBySpace(), choose = (id) => () => setShared("agents.sort", id);
    const rows = [
      { id: "sort-priority", title: "Sort agents", label: "Priority", lead: icon(SORT_GLYPHS.priority, ICON), checked: !grouped, action: choose("priority") },
      { id: "sort-grouped", label: "Grouped by space", lead: icon(SORT_GLYPHS.grouped, ICON), checked: grouped, action: choose("grouped") },
    ];
    return div().id("sheet-agent-sort").flex_none().mr(-7).font_normal().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => cx.stop_propagation())
      // With no agents there is nothing to sort: dimmed like the Changes panel's idle switches, still working.
      .when(empty, el => el.opacity(0.4))
      .child(this.sortMenu.render(t, icon(SORT_GLYPHS[grouped ? "grouped" : "priority"], ICON), rows, { width: 200, tip: `Sort agents: ${grouped ? "Grouped by space" : "Priority"}`, align: "right", icon: true }));
  }

  // The folded sidebar's: a count for each state, and the list itself beside it while they're pointed at (rail.js).
  agentRail(t, cx) {
    this.sections.pipeline.due(cx);
    Object.assign(this.agents, { git: this.sections.pipeline.folders, width: CARD_AS });
    this.sections.look = null; // Nothing is kept at the bottom, so nothing there can change.
    const { agents, sections } = this, at = agents.arrange(cx), counts = agents.counts(at), more = sections.counts();
    for (const state of Object.keys(more)) counts[state] = (counts[state] ?? 0) + more[state];
    agents.within = sections.within = this.rail.cards;
    const cell = this.rail.render(t, counts, agents.face(t, at), Boolean(shared(HOLDING)) && at.list.some(a => agents.isHq(a)), () => [...agents.rows(t, at), ...sections.loose(t, CARD_AS)], () => toggleSidebar());
    // macOS keeps the window's own buttons where the fold button is, so there's one down here.
    const mac = window()?.platform === "macos" && window()?.titlebar === "none" && !window()?.fullscreen;
    return v_flex().id("sheet-agents-part").size_full().min_h(0).items_center().pt(LIST_END).pb(LIST_END).text_size(TEXT)
      .on_size_change((size) => this.tellSplit(size))
      .children([cell, div().flex_1(), mac && this.button(t, "sheet-agents-expand", "sidebar", "Expand sidebar", () => toggleSidebar())].filter(Boolean));
  }
  tellSplit(size) { if (this.persist) tellSplit(size.height / (settings().zoom ?? 1)); }

  agentList(t, width, cx) {
    this.agents.width = width;
    this.agents.within = this.sections.within = null;
    if (this.rail.cards.on) { this.rail.cards.reset(); this.agents.hovered = null; } // Unfolded with its card open.
    // The agents' rows show the git the pipeline looked up, so one lookup serves both.
    this.sections.pipeline.due(cx);
    this.agents.git = this.sections.pipeline.folders;
    const rows = this.agents.rows(t, this.agents.arrange(cx)), loose = this.sections.loose(t, width);
    const sectionRows = this.sections.rows(t, width);
    this.sections.scrollTo(this.scroll, 1, cx);
    const folded = this.folded(), below = this.sections.bottom(t, this.scroll, this.agentsHeight, this.listHeight);
    const zoom = settings().zoom ?? 1, empty = listedAgents().length === 0;
    return v_flex().id("sheet-agents-part").size_full().min_h(0).text_size(TEXT)
      .on_size_change((size) => this.tellSplit(size))
      .child(v_flex().id("sheet-agents-room").min_h(0).flex_1().on_size_change((size, cx) => { this.listHeight = size.height / zoom - LIST_END; cx.notify(); })
        .child(div().relative().min_h(0).flex_1()
        .child(v_flex().id("sheet-agents").w_full().h_full().px(8)
          .overflow_y_scrollbar().mode("hover").track_scroll(this.scroll)
          // Redraw only when an edge's fade comes or goes, not on every wheel step.
          .on_scroll_wheel((_e, cx) => afterScroll(cx, (cx) => { if (fadeEdges(this.scroll) !== this.fadesDrawn) cx.notify(); this.sections.moved(cx); }))
          // In one block, whose height says where the sections under it start. The heading scrolls
          // with its rows, since over the other sections it would name the wrong list.
          .child(v_flex().id("agents-block").flex_none().when(!sectionRows.length, block => block.pb(LIST_END))
            .child(this.heading(t, this.agentsTitle(t, folded), folded ? null : this.sort(t, empty)).mt(LIST_END))
            // In the slot of the status header it stands in for: 5px above and below an 18px line make
            // its 28px, so the first line centers where that header's text would, wrapped or not.
            .when(empty && !folded && !loading(), block => block.child(div().mt(4).py(5).px(8).line_height("18px").text_color(t.dim)
              .map(tipOn(t, "agents-block", "Older versions and agents inside tmux may not report it."))
              .child("No agents to show yet. Each one you start shows here.")))
            // What no agent has stays when they're folded away, since their count doesn't say it.
            .children(folded ? loose : [...rows, ...loose])
            .on_size_change((size, cx) => { this.agentsHeight = size.height / zoom; cx.notify(); }))
          .children(sectionRows.map((row, i) => (i < sectionRows.length - 1 ? row : div().w_full().flex_none().pb(LIST_END).child(row)))))
        .children(fades(t.chrome, this.fadesDrawn = fadeEdges(this.scroll), LIST_FADE)))
        .when(Boolean(below), el => el.child(below.pb(LIST_END))));
  }

  render(cx) { return this.motion.drawing(cx, () => this.draw(cx)); }
  draw(cx) {
    const t = dress(this.motion.on(theme(), cx));
    const root = layout();
    const node = findNode(root, SIDEBAR.id);
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    this.motion.tipsWithin = width; // Its tooltips keep to the sidebar.
    if (this.part === "top") rememberWidth(root, node);
    switch (this.part) {
      case "top": return topRow(t, { narrow, mac: window()?.platform === "macos", width });
      case "foot": return this.footer(t, narrow);
      case "inbox": return this.inbox.render(t, narrow, width, cx);
      case "agents": return !this.agents ? div().size_full() : narrow ? this.agentRail(t, cx) : this.agentList(t, width, cx);
      default: return this.spaces ? this.spaceList(t, narrow, window()?.platform === "macos", width) : div().size_full();
    }
  }
}
