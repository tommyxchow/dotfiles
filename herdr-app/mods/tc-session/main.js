// Modified by tc from Herdr's peek (version in mod.json), under the Apache License 2.0 (herdr-app/LICENSE in the dotfiles repo).
// The row over a session with no tab of its own, in the window it opens in (shared/session-window.js). What's changed:
// - It says what the agents list says of it: its name, what it's for, where its work stands and since when, or what it needs from you, from the
//   same facts (tc-side) and with the same marks. Herdr's says its state, and whose helper it is.
// - One that needs you says "Needs you" and what for, right after its name, in place of its step, which is in the tooltip on that.
// - Its plan and its changes are a press away, where it has them.
// - What its own screen says at the bottom, like the model or how full its context is, isn't said here again. Its folder and branch are in the tooltip on its name.
// - With less room the line of steps goes, then the time, then the button's words, then "Needs you", which leaves its dot. The name and what it needs
//   from you are the last to be cut.

import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, checking, closeOverlay, exec, panes, props, run, spaces, theme } from "herdr";
import { terminals } from "./shared/one-read.js";
import { appIcon } from "./shared/app-icon.js";
import { iconButton, textButton } from "./shared/buttons.js";
import { openDoc } from "./shared/open-page.js";
import { figures } from "./shared/figures.js";
import { duration } from "./shared/format.js";
import { called } from "./shared/session-name.js";
import { textPx } from "./shared/lines.js";
import { ICON, TEXT, dress, isDark, lookOf } from "./shared/look.js";
import { Motion } from "./shared/motion.js";
import { openChange } from "./shared/open-changes.js";
import { SESSION_FACTS, SESSION_SHOWN } from "./shared/session-window.js";
import { machineOf } from "./shared/sessions.js";
import { sinceOf, statusWords, stepLine, whereIn } from "./shared/steps-view.js";
import { folderPath } from "./shared/tab.js";
import { hear, tell, told } from "./shared/tell.js";
import { tipOn, tipRoom } from "./shared/tip.js";
import { fallbackName, nameOf, spoken } from "./shared/titles.js";
import { LIVE, stateMark, stateName, stateSaid, stateWords, stepState } from "./shared/work-states.js";
import { NAME_WIDER, taskWords, whoWords } from "./shared/names.js";
import { namesOf, whoIs, withAnimal } from "./shared/who.js";

const PAD = 14,
  GAP = 10,
  STEPS = 104,
  TIME = 44,
  NEEDS_GAP = 7;
// The least a name and what it's on have before the rest gives way to them.
const WORDS = 260;
const NAME_MOST = 260;

export default class SessionHead extends View {
  init(_props, cx) {
    this.motion = new Motion();
    this.branch = null;
    if (checking()) return;
    const { terminal } = props() ?? {},
      say = () => tell(SESSION_SHOWN, { terminal, at: Date.now() }, { quiet: true });
    say();
    hear(this, cx, [SESSION_FACTS], (cx) => cx.notify());
    cx.timer.every(1000, say);
    cx.timer.every(30_000, (cx) => cx.notify()); // How long it has been.
    cx.spawn(async (cx) => {
      const cwd = this.session()?.cwd;
      if (!cwd) return;
      const { code, stdout } = await exec("git", ["branch", "--show-current"], { cwd, on: machineOf(terminal) }).catch(
        () => ({ code: 1, stdout: "" }),
      );
      if (code === 0) this.branch = stdout.trim();
      cx.notify();
    });
  }

  session() {
    return terminals().find((k) => k.address === props()?.terminal);
  }
  // As the agents list has it, or for a helper, and until the sidebar has said, what Herdr knows.
  facts() {
    const k = this.session(),
      terminal = props()?.terminal,
      known = (told(SESSION_FACTS) ?? []).find((one) => one.address === terminal);
    if (known) return known;
    const says = typeof k?.report === "string" ? k.report : k?.report?.msg;
    return {
      name: (k && nameOf(k)) || k?.template || fallbackName(k?.program) || terminal || "",
      state: agents().find((a) => a.address === terminal)?.status ?? k?.status ?? null,
      says: spoken(says)?.replace(/\s+/g, " ") ?? null,
      since: null,
      steps: null,
      plan: null,
      holds: [],
    };
  }

  // As Herdr's: a pane stays on its terminal's machine, so one of another machine goes to its nearest ancestor's space there.
  spaceFor(terminal, parent) {
    const machine = machineOf(terminal),
      all = spaces(),
      shown = all.find((s) => s.active) ?? all[0];
    if ((shown?.machine ?? null) === machine) return shown;
    const there = all.filter((s) => (s.machine ?? null) === machine);
    if (there.length < 2) return there[0];
    const seen = new Set();
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      const tab = panes().find((p) => p.terminal === parent)?.tab,
        space = there.find((s) => s.tabs.some((one) => one.id === tab));
      if (space) return space;
      parent = terminals().find((k) => k.address === parent)?.parent;
    }
    return there[0];
  }

  render(cx) {
    return this.motion.drawing(cx, () => this.draw(cx));
  }
  draw(cx) {
    const t = dress(this.motion.on(theme(), cx)),
      { terminal, overlay } = props() ?? {},
      k = this.session(),
      { name, state, says, steps, since, shippedAt, wrong, plan, holds, task } = this.facts();
    const parent = k?.parent ? terminals().find((one) => one.address === k.parent) : null,
      home = panes().some((p) => p.terminal === terminal),
      space = home ? null : this.spaceFor(terminal, k?.parent),
      from = sinceOf({ state, steps, since, shippedAt }),
      time = from && LIVE.has(state) && Date.now() - from >= 60_000 ? duration(Date.now() - from) : "";
    // What it needs from you is said, or else what it's for, which its own screen doesn't say as it does what it's at now.
    const needs = state === "blocked",
      loud = needs || state === "wrong",
      doing = (loud ? says || task : task || says) || "",
      step = whereIn(steps, state),
      now = stepState(state, wrong),
      { name: at } = (!needs && step) || { name: stateName(state) ?? "" },
      stands = ICON + 4 + textPx(at, TEXT) + (needs ? 8 : 2),
      app = appIcon(withAnimal(k?.program, k?.address), ICON, t),
      where = [
        k?.cwd && folderPath(k.cwd),
        this.branch && `On ${this.branch}`,
        parent && `Started by ${called(nameOf(parent) || parent.address, parent.address)}`,
      ].filter(Boolean),
      // The row's own words come first only where they're cut.
      whole = `${called(name, terminal)}${whoIs(terminal) ? ` (${whoIs(terminal)})` : ""}${doing ? `: ${doing}` : ""}`;
    const close = () => closeOverlay(overlay),
      go = (act) => () => {
        close();
        act();
      };
    const keep = home ? "Go to its tab" : "Keep as tab",
      icons = 28 * (1 + Number(Boolean(plan)) + Number(Boolean(holds?.length))) + 2 * 3;
    // What's left for the name and its words as each part joins, the most useful first.
    let room = (this.width ?? Infinity) - 2 * PAD - icons - 28 - WORDS;
    const fits = (px) => room >= px + GAP && ((room -= px + GAP), true);
    const status = Boolean(state) && fits(stands),
      label = (home || space) && fits(textPx(keep, TEXT)),
      timed = Boolean(time) && fits(TIME),
      line = Boolean(steps) && !needs && status && fits(STEPS);
    const { lead: named, quiet, isTurned } = namesOf(name, terminal),
      nameMost = Math.min(NAME_MOST, (this.width ?? Infinity) * 0.36),
      nameWide = textPx(named, TEXT) * NAME_WIDER,
      // Its animal's name is only on a card. With those first, what it's called comes after, before what it's doing takes the rest.
      beside = isTurned && quiet && nameWide <= nameMost && fits(textPx(quiet, TEXT)) ? quiet : null,
      isCut = nameWide > nameMost || beside !== quiet || nameWide + GAP + textPx(doing, TEXT) > room + WORDS - 8;
    // What the step it's at was before it gave way to that.
    const standing = (el) =>
      el.map(
        tipOn(t, "session-stands", {
          title: stateSaid(state, { since: from }),
          under: needs && step ? step.name : null,
        }),
      );
    const keeps = go(() => {
      if (space && !space.active) run("space.select", { id: space.id });
      run(home ? "pane.focus" : "terminal.keep", { terminal });
    });
    return (
      h_flex()
        .id("session-head")
        .size_full()
        .on_size_change(({ width }, cx) => {
          if (width === this.width) return;
          this.width = width;
          cx.notify();
        })
        .pl(PAD)
        .pr(PAD - 6)
        .gap(GAP)
        .items_center()
        .border_b(1)
        .border_color(t.border)
        // In light what floats is all but as white as the terminal, so the row takes a step of its own.
        .when(!isDark(t), (el) => el.rounded_t(lookOf(t).corner).bg(lookOf(t).card))
        .text_size(TEXT)
        .children([app && div().flex_none().child(app)].filter(Boolean))
        .child(
          h_flex()
            .id("session-words")
            .map(tipRoom(t, "session-words", 8))
            .flex_1()
            .min_w(0)
            .gap(GAP)
            .items_center()
            .child(taskWords(t, div().flex_none().max_w(nameMost).truncate(), { needs: loud }).child(named))
            .when(Boolean(beside), (el) =>
              el.child(
                whoWords(
                  t,
                  div()
                    .flex_none()
                    .ml(6 - GAP),
                ).child(beside),
              ),
            )
            .when(needs, (el) =>
              el.child(
                h_flex()
                  .id("session-needs")
                  .px(3) // Three parts, and not one run of words.
                  .flex_none()
                  .gap(NEEDS_GAP)
                  .items_center()
                  .child(stateMark(t, state))
                  .when(status, (el) => el.child(div().text_color(stateWords(t, state)).child(at)).map(standing)),
              ),
            )
            .when(Boolean(doing), (el) =>
              el.child(
                div()
                  .id("session-doing")
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .text_color(loud ? stateWords(t, state) : t.muted)
                  .child(doing),
              ),
            )
            .map(
              tipOn(t, "session-words", {
                title: isCut || !where.length ? whole : where[0],
                under: (isCut ? where : where.slice(1)).join("\n"),
              }),
            ),
        )
        .when(needs && timed, (el) => el.child(figures(time, TEXT).text_color(lookOf(t).faint)))
        .when(status && !needs, (el) =>
          el.child(
            h_flex()
              .id("session-stands")
              .flex_none()
              .gap(GAP)
              .items_center()
              .child(
                statusWords(t, terminal, { state, steps }, { width: line ? stands - ICON - 4 : stands, mark: !line }),
              )
              .when(line, (el) => el.child(stepLine(t, `session-${terminal}`, steps, now, STEPS)))
              .when(timed, (el) => el.child(figures(time, TEXT).text_color(lookOf(t).faint)))
              .map(standing),
          ),
        )
        .child(
          h_flex()
            .flex_none()
            .gap(2)
            .items_center()
            .children(
              [
                plan &&
                  iconButton(
                    "session-doc",
                    "mods/tc-docs/file-text.svg",
                    true,
                    t,
                    go(() => openDoc(plan)),
                    "Open its doc",
                  ),
                holds?.length > 0 &&
                  iconButton(
                    "session-changes",
                    "mods/tc-docs/git-branch.svg",
                    true,
                    t,
                    go(() =>
                      openChange({
                        id: `session-${terminal}`,
                        folder: k?.cwd,
                        on: machineOf(terminal),
                        target: terminal,
                      }),
                    ),
                    { title: "See its changes", under: holds.join(", ") },
                  ),
                (home || space) &&
                  (label
                    ? textButton("session-keep", keep, t, keeps, null, true)
                    : iconButton("session-keep", "mods/tc-docs/app-window.svg", true, t, keeps, keep)),
                iconButton("session-close", "mods/tc-docs/x.svg", true, t, close, {
                  title: "Close this window",
                  ...(k?.state === "live" && { lesson: { name: "session-close", under: "The session keeps running" } }),
                }),
              ].filter(Boolean),
            ),
        )
    );
  }
}
