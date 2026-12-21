// Modified by tc from Herdr's sheet-side (version in mod.json), under the Apache
// License 2.0 (herdr-app/LICENSE in the dotfiles repo). This copy draws the spaces
// and agents parts of the `tc` layout and its top; the foot stays on Herdr's own
// sheet-side. Changes here: the search box takes the rows' inset, corners, text size and icon
// column, with a magnifier in place of Herdr's picture (which sits 2 to 5px off them); both lists' scroll edges fade into the sidebar while
// more of the list sits past them, as overlays that take no room (Herdr's lists
// have none); the agents list gets the sidebar's width and the view's cx, for its
// status lines and its workers' git, and has under it the work that is no agent's here, whose worst state stays on the folded
// sidebar, and Activity (sections.js); a part of its own above Spaces,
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
// this mod's own (menus.js), with the button's glyphs and the arrow keys, and opens 4px
// under its button with their right edges lined up, inside the sidebar where it fits and
// beside it where it doesn't (Herdr's agents mod draws it at the pointer, across the
// terminals); the Spaces part takes the height its rows need, up to the height a drag set
// (sidebar.js); what the agents list and Inbox know is shared with the Home page (home.js); the line shown with no agents sits in a status header's slot, its first line
// centered where the header's text is. The lists' own changes are listed in spaces.js and
// agents.js.

import { View, div } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { checking, keys, layout, openOverlay, props, run, setShared, settings, shared, spaces, terminals, theme, updates, window } from "herdr";
import { AgentList, agentCount, groupedBySpace, listedAgents, needsYouCount } from "./agents.js";
import { HomeShare } from "./home.js";
import { Inbox } from "./inbox.js";
import { SORT_GLYPHS, SidebarMenu, formatShortcut, icon } from "./menus.js";
import { LIST_FADE, loading } from "./parts.js";
import { popupSpot } from "./popup-spot.js";
import { Sections } from "./sections.js";
import { SpaceList } from "./spaces.js";
import { NO_CEILING, SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, fitSpaces, sidebarMode, rememberWidth, spacesFitKey, tellSplit, toggleSidebar } from "./sidebar.js";
import { afterScroll, fadeEdges, fades } from "./shared/fade.js";
import { figures } from "./shared/figures.js";
import { NEEDS, WORK } from "./shared/home-data.js";
import { TEXT, ROW, RADIUS, ICON } from "./shared/look.js";
import { Motion, lights, more } from "./shared/motion.js";

// Room under each list, the same as the Agents heading's top margin. The last row holds it, so it
// scrolls with the rows and a cut list fades right at the edge, with no empty strip under it. As
// padding on the list, scrolling to the last row would stop short of it and leave that row faded.
// Spaces folded to its heading has no rows, so its part holds it.
const LIST_END = 6;

export default class SheetSide extends View {
  init(_props, cx) {
    const options = props();
    this.motion = new Motion();
    if (options?.menu) { this.menu = new SidebarMenu(options, cx); return; }
    this.part = options?.part ?? "spaces";
    const persist = !checking();
    this.persist = persist;
    if (this.part === "inbox") {
      this.inbox = new Inbox(cx, persist);
      // For what a row's own size doesn't report: one that went, and the room it shares changing.
      const home = new HomeShare(NEEDS, () => this.inbox.forHome());
      if (persist) cx.timer.every(250, (cx) => { if (window()?.visible) { this.inbox.fit(); this.inbox.moved(cx); home.tick(); } });
    }
    if (this.part === "spaces") { this.spaces = new SpaceList(cx, persist); this.rowHeights = new Map(); this.rowsKey = ""; this.rowsDrawn = 0; this.partHeight = 0; }
    else if (this.part === "agents") { this.agents = new AgentList(cx, persist); this.sections = new Sections(cx, persist); this.agents.work = this.sections.work; }
    if (this.part === "spaces" || this.part === "agents") {
      this.scroll = ScrollHandle.new();
      // The folded agents list scrolls on its own, so folding and unfolding each come back to their place.
      if (this.part === "agents") { this.openScroll = this.scroll; this.railScroll = ScrollHandle.new(); }
      this.fadesDrawn = "";
      // A fade comes or goes when rows or the list's height change, which the
      // list's own events don't all report.
      const home = this.agents && new HomeShare(WORK, () => (loading() ? null : { agents: this.agents.forHome(), loose: this.sections.forHome() }));
      if (persist) cx.timer.every(250, cx => {
        if (!window()?.visible) return;
        home?.tick();
        if (this.part === "spaces") this.fitSpaces();
        if (fadeEdges(this.scroll) !== this.fadesDrawn) cx.notify();
        this.sections?.moved(cx);
      });
    }
  }

  // `glyph` is a workspace-chrome icon's name, or the path of one of this mod's own svgs.
  button(t, id, glyph, label, action) {
    return h_flex().id(id).size(ROW).flex_none().items_center().justify_center().rounded(RADIUS)
      .text_color(t.dim).map(lights(t, id)).hover(s => s.text_color(t.foreground)).cursor_pointer().tooltip(label)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action)
      .child(icon(glyph, ICON));
  }

  // A list heading's button: its glyph the size of the rows' chevrons and pin, centered on the
  // column their marks and chevrons share 23px in from the sidebar's edge. mr(-7) lets the 28px
  // box reach past the heading's padding to get there; the rail centers it instead, and a folded
  // list's heading has its own chevron there.
  headingButton(t, narrow, id, glyph, label, action) {
    return this.button(t, id, glyph, label, (e, cx) => { cx?.stop_propagation(); action(e, cx); }).when(!narrow && !this.folded(), el => el.mr(-7));
  }

  search(t, mac, width) {
    const hint = formatShortcut(keys().find(k => k.section === "global" && k.action === "app.palette")?.keys, mac);
    return h_flex().id("sheet-search").h(ROW).flex_1().min_w(0).items_center().px(8).gap(8).rounded(RADIUS)
      .bg(t.hover).text_color(t.dim).map(lights(t, "sheet-search", more(t))).hover(s => s.text_color(t.foreground)).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => run("app.palette"))
      .child(icon("mods/tc-side/search.svg", ICON).flex_none())
      .child(div().flex_1().min_w(0).truncate().text_size(TEXT).child("Search or run"))
      .when(Boolean(hint) && width >= 210, el => el.child(div().flex_none().text_size(11).child(hint)));
  }

  top(t, narrow, mac, width) {
    const label = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
    const toggle = this.button(t, "sheet-sidebar-toggle", "sidebar", label,
      toggleSidebar);
    const hasLights = mac && !window()?.fullscreen;
    if (narrow) {
      // The bottom expand button stays clear of the native title bar at any zoom.
      const rail = h_flex().size_full().justify_center();
      return hasLights && window()?.titlebar === "none" ? rail : rail.pt(11).items_center().child(toggle);
    }

    // The window buttons take this row's left side, so the search field sits under them.
    // pt(11): the row's middle meets the tab labels' (46 - 35/2), one line across the top.
    if (hasLights) return h_flex().size_full().pt(11).pr(8).items_center().justify_end().child(toggle);
    return h_flex().size_full().pt(11).px(8).gap(4).items_center().child(this.search(t, mac, width)).child(toggle);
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
      .when(needs > 0, el => el.child(div().text_color(t.ansi9).child(figures(`${needs} ${needs === 1 ? "needs" : "need"} you`, TEXT))));
  }

  // Spaces and Agents fold by their heading as the sections under them do (parts.js), each
  // remembered. The folded sidebar shows its icons either way, so there it is only the button.
  folded() { return localStorage.getItem(`${this.part}.folded`) === "true"; }
  heading(t, narrow, title, button) {
    if (narrow) return h_flex().h(30).flex_none().items_center().justify_center().child(button);
    const closed = this.folded();
    return h_flex().id(`section-${this.part}`).h(ROW).mb(2).flex_none().px(8).gap(6).items_center().rounded(RADIUS).font_medium().text_color(t.dim)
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
    const { px, save } = fitSpaces(part, part - view + rows, saved);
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
      .when(searchRow, el => el.child(h_flex().flex_none().px(8).child(this.search(t, mac, width))))
      .child(this.heading(t, narrow, h_flex().gap(6).child(div().text_color(t.muted).child("Spaces")).when(folded, el => el.child(figures(allSpaces.length, TEXT))),
        this.headingButton(t, narrow, "sheet-new-space", "plus", "New space", () => run("space.new"))).mt(narrow ? 1 : LIST_END).mx(narrow ? 0 : 8))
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

  // Opens under the sort button, right edges lined up, inside the Agents part of the sidebar
  // (less the rows' 8px inset) where it fits and beside the sidebar where it doesn't; Herdr
  // would open it at the pointer, across the terminals. Activated with no press, it falls
  // back to Herdr's pointer spot.
  openSortMenu() {
    const zoom = settings().zoom ?? 1;
    const width = 200;
    const at = this.sortButton && this.agentsArea
      && popupSpot(this.sortButton, this.agentsArea, { width: width * zoom }, { align: "end", gap: 4 * zoom, inset: 8 * zoom });
    openOverlay({ mod: "tc-side", kind: "popup", width, height: 140, ...(at && { at }), props: { menu: "sort" } });
  }

  agentList(t, narrow, width, cx) {
    this.agents.width = width;
    this.scroll = narrow ? this.railScroll : this.openScroll;
    // The agents' rows show the git the pipeline looked up, so one lookup serves both.
    this.sections.pipeline.due(cx);
    this.agents.git = this.sections.pipeline.folders;
    const rows = this.agents.rows(t, narrow, cx), loose = narrow ? [] : this.sections.loose(t, width);
    // Folded, nothing is kept at the bottom, so nothing there can change.
    if (narrow) this.sections.look = null;
    const rail = narrow ? this.sections.rail(t, () => toggleSidebar()) : null;
    const sectionRows = narrow ? [] : this.sections.rows(t, width);
    if (!narrow) this.sections.scrollTo(this.scroll, 1, cx);
    const folded = !narrow && this.folded();
    const below = narrow ? null : this.sections.bottom(t, this.scroll, this.agentsHeight, this.listHeight);
    const zoom = settings().zoom ?? 1;
    const grouped = groupedBySpace(), empty = listedAgents().length === 0;
    const sort = this.headingButton(t, narrow, "sheet-agent-sort", SORT_GLYPHS[grouped ? "grouped" : "priority"],
      `Sort agents: ${grouped ? "Grouped by space" : "Priority"}`, () => this.openSortMenu())
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.sortButton = e.bounds; })
      // With no agents there is nothing to sort: dimmed like the Changes panel's idle switches, still working.
      .when(empty, el => el.opacity(0.4));
    return v_flex().id("sheet-agents-part").size_full().min_h(0).when(narrow, el => el.pb(LIST_END)).text_size(TEXT)
      .on_size_change((size) => { if (this.persist) tellSplit(size.height / zoom); })
      // The part's box, for the sort menu to stay inside; the pointer crosses it on the way to the button.
      .on_mouse_move(e => { this.agentsArea = e.bounds; })
      // Folded, the list is as tall as its icons, so what the sections keep there sits right under them, and no heading
      // holds the first one off the line.
      .child(v_flex().id("sheet-agents-room").min_h(0).when(!narrow, el => el.flex_1().on_size_change((size, cx) => { this.listHeight = size.height / zoom - LIST_END; cx.notify(); }))
        .child(div().relative().min_h(0).when(!narrow, el => el.flex_1()).when(narrow, el => el.mt(LIST_END).flex().flex_col())
        .child(v_flex().id(narrow ? "sheet-agents-rail" : "sheet-agents").w_full().when(!narrow, el => el.h_full()).when(narrow, el => el.min_h(0)).px(narrow ? 0 : 8)
          .overflow_y_scrollbar().mode("hover").track_scroll(this.scroll)
          // Redraw only when an edge's fade comes or goes, not on every wheel step.
          .on_scroll_wheel((_e, cx) => afterScroll(cx, (cx) => { if (fadeEdges(this.scroll) !== this.fadesDrawn) cx.notify(); this.sections.moved(cx); }))
          .when(narrow, el => el.children(rows))
          // In one block, whose height says where the sections under it start. The heading scrolls
          // with its rows, since over the other sections it would name the wrong list.
          .when(!narrow, el => el.child(v_flex().id("agents-block").flex_none().when(!sectionRows.length, block => block.pb(LIST_END))
            .child(this.heading(t, false, this.agentsTitle(t, folded), folded ? null : sort).mt(LIST_END))
            // In the slot of the status header it stands in for: 5px above and below an 18px line make
            // its 28px, so the first line centers where that header's text would, wrapped or not.
            .when(empty && !folded, block => block.child(div().mt(4).py(5).px(8).line_height("18px").text_color(t.dim)
              .tooltip("Older versions and agents inside tmux may not report it.")
              .child("No agents are reporting their status yet.")))
            // What no agent has stays when they're folded away, since their count doesn't say it.
            .children(folded ? loose : [...rows, ...loose])
            .on_size_change((size, cx) => { this.agentsHeight = size.height / zoom; cx.notify(); }))
            .children(sectionRows.map((row, i) => (i < sectionRows.length - 1 ? row : div().w_full().flex_none().pb(LIST_END).child(row))))))
        .children(fades(t.chrome, this.fadesDrawn = fadeEdges(this.scroll), LIST_FADE)))
        .when(Boolean(below), el => el.child(below.pb(LIST_END))))
      // Under the list, not in it, so what waits on you stays in sight however many agents there are.
      .when(Boolean(rail), el => el.child(rail))
      .when(narrow, el => el.child(div().flex_1()).child(h_flex().h(28).flex_none().items_center().justify_center()
        .child(div().id("sheet-agents-expand").text_color(t.dim).hover(s => s.text_color(t.foreground)).tooltip("Expand sidebar")
          .on_click(toggleSidebar).child("»"))));
  }

  render(cx) {
    const t = this.motion.on(theme(), cx);
    if (this.menu) return this.menu.render(t);
    const root = layout();
    const node = findNode(root, SIDEBAR.id);
    const width = node?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    const narrow = !expanded(width);
    if (this.part === "top") rememberWidth(root, node);
    switch (this.part) {
      case "top": return this.top(t, narrow, window()?.platform === "macos", width);
      case "foot": return this.footer(t, narrow);
      case "inbox": return this.inbox.render(t, narrow, width, cx);
      case "agents": return this.agents ? this.agentList(t, narrow, width, cx) : div().size_full();
      default: return this.spaces ? this.spaceList(t, narrow, window()?.platform === "macos", width) : div().size_full();
    }
  }
}
