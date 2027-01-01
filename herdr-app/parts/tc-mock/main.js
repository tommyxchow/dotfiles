// The strip at the foot of the made-up Herdr (../../mock.mjs). It says that all of it is made up, and puts every state within reach: which day it
// is, what each session is doing, and whether what a page reads comes, takes forever or fails.
//
// What it can't do from in here it asks the program that keeps the window, by a file in the made-up home's `mock` folder, and that answers in
// another one (state.json). Sessions hear of a new state the same way.

import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import {
  appHome,
  checking,
  home,
  readTextFile,
  run,
  setShared,
  settings,
  spaces,
  theme,
  themes,
  writeTextFile,
} from "herdr";
import { READS, STATES } from "./states.js";
import { OUR_THEMES } from "./shared/bearded.js";
import { switcher, textButton } from "./shared/buttons.js";
import { uiFont } from "./shared/interface-font.js";
import { TEXT, dress, lookOf, mix } from "./shared/look.js";
import { Menu } from "./shared/menu.js";
import { Motion } from "./shared/motion.js";
import { focused, panes, terminals } from "./shared/one-read.js";
import { called } from "./shared/session-name.js";
import { isAgent } from "./shared/sessions.js";
import { fallbackName, nameOf } from "./shared/titles.js";
import { tipOn } from "./shared/tip.js";

const DAYS = [
  { id: "normal", label: "Normal day", named: "normal day", tip: "A usual week's docs, repos and sessions" },
  { id: "crowded", label: "Crowded", named: "crowded day", tip: "Long names, full lists and many sessions" },
  { id: "empty", label: "Nearly empty", named: "nearly empty day", tip: "One session, and hardly any docs" },
];
const MODES = [
  { id: "ok", label: "Loads" },
  { id: "slow", label: "Never loads" },
  { id: "fails", label: "Fails" },
];
// What a session does by itself, in the words of STATES where they fit.
const ALONE = { working: "Working", blocked: "Asking you", done: "Finished", idle: "Idle", error: "Failed" };
const TINT = 0.1; // Of the strip, so it's plain from across the room which window this is.
// Says what was held back, by the command it was.
const HELD = [
  [/^keys$|^terminal\./, "Copy and paste only work outside the made-up window"],
  [/^layout\./, "Only this layout has the made-up window's strip, so the others stay off"],
  [/^/, "That one only works outside the made-up window"],
];
const LOOK_MS = 400,
  SAID_MS = 4000;
const mock = globalThis.__mock; // The seal, which is there before any panel (../../mock/mock-seal.js).
const desk = () => `${home()}/mock`;
// Herdr's own way to write, since a panel may not with the system's. It wants to know what's there.
const put = async (name, what) => {
  const path = `${desk()}/${name}.json`;
  await writeTextFile(path, JSON.stringify({ n: Date.now(), ...what }), await readTextFile(path));
};
const nameFor = (one) => called(nameOf(one), one.address) ?? fallbackName(one.program) ?? "New session";
const themeName = (name) =>
  name
    .split("-")
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");

// The tab that has only the live parts in it (../tc-live), or else a new one.
const partsTab = (all = panes()) =>
  all.find((one) => one.mod === PARTS && all.filter(({ tab }) => tab === one.tab).length === 1)?.tab;
function openParts() {
  const tab = partsTab();
  if (tab) run("tab.select", { id: tab });
  else run("tab.new", { mod: PARTS, name: "Parts" });
}
const PARTS = "tc-live";
// Enough to tell a theme by, since Herdr doesn't say which one it wears.
const COLORS = ["background", "foreground", "accent"];

// What the panels keep of how things look, which goes along to another day.
const LOOKS = new Set([
  "tc.docs.font",
  "tc.docs.opens-in",
  "tc.wide",
  "tc.wrapLines",
  "tc-changes.tabWidth",
  "tc.sideWidth",
  "tc.side.split.px",
]);

export default class Strip extends View {
  init(_props, cx) {
    this.motion = new Motion();
    this.now = { set: "normal", busy: "opens", turn: 0 };
    this.put = new Map(); // By session, { state, isIn }: what it was last put in here, and whether it has got there.
    this.said = null;
    if (checking()) return;
    this.menus = Object.fromEntries(
      ["session", "state", "reads", "theme"].map((id) => [id, new Menu(`mock-${id}`, cx)]),
    );
    // It's called from the panel that was typed in, so the next look says it.
    if (mock) mock.flash = (what) => (this.flashed = HELD.find(([name]) => name.test(what))[1]);
    cx.timer.every(LOOK_MS, (cx) => cx.spawn((cx) => this.look(cx)));
  }
  say(words, cx) {
    this.said = words;
    const turn = (this.saidTurn = (this.saidTurn ?? 0) + 1);
    cx.notify();
    cx.timer.after(SAID_MS, (cx) => {
      if (turn !== this.saidTurn) return;
      this.said = null;
      cx.notify();
    });
  }
  async look(cx) {
    if (this.flashed) this.say(this.flashed, cx);
    this.flashed = null;
    this.letGo(cx);
    // Next to another page its strip would show its folder's name.
    const parts = panes().find((one) => one.mod === PARTS && !one.name);
    if (parts) run("pane.rename", { pane: parts.pane, name: "Parts" });
    let next;
    try {
      next = JSON.parse(await readTextFile(`${desk()}/state.json`));
    } catch {
      return; // It's being written.
    }
    const key =
      JSON.stringify(next) + this.target()?.address + this.target()?.status + terminals().length + focused()?.mod;
    if (key === this.key) return;
    this.key = key;
    if (next.turn !== this.now.turn) {
      this.put.clear();
      await this.forget();
      this.now = next; // Done once, whatever becomes of the write.
      // The panels start over once this is there, and not before (mock.mjs). Windows refuses it while the other side is reading it.
      for (let left = 5; left; left--)
        try {
          await put("forgot", { turn: next.turn });
          break;
        } catch (error) {
          if (left === 1) console.log(`tc-mock: ${error?.message ?? error}`);
        }
    }
    this.now = next;
    cx.notify();
  }
  // Does it, or says what it couldn't.
  trying(words, cx, does) {
    cx.spawn(async (cx) => {
      try {
        await does();
      } catch (error) {
        this.say(`Couldn't ${words}. ${error?.message ?? error}`, cx);
      }
    });
  }

  // Before the panels start over: what they remember, so none of them shows yesterday's or last day's answer for a moment.
  async forget() {
    if (mock) mock.turn++;
    for (const name of Object.keys(globalThis)) {
      const kept = /^tc[A-Z]/.test(name) ? globalThis[name] : null;
      if (kept instanceof Map || kept instanceof Set) kept.clear();
    }
    if (globalThis.tcNotices) globalThis.tcNotices.list = [];
    try {
      const all = JSON.parse(await readTextFile(`${appHome()}/shared.json`));
      for (const key of Object.keys(all)) if (/^tc[.-]/.test(key) && !LOOKS.has(key)) setShared(key, null);
    } catch (error) {
      console.log(`tc-mock: ${error?.message ?? error}`);
    }
  }

  // ---- sessions

  sessions = () => terminals().filter((one) => one.state === "live" && isAgent(one));
  // The one picked here, or the one in front.
  target() {
    const all = this.sessions(),
      front = focused();
    return (
      all.find(({ address }) => address === this.picked) ??
      all.find(({ address }) => address === (front?.shown ?? front?.terminal)) ??
      all[0] ??
      null
    );
  }
  // One that went on from there, as when it's typed to, is no longer in the state it was put in.
  letGo(cx) {
    for (const [address, its] of this.put) {
      const last = STATES.find(({ id }) => id === its.state)?.says.at(-1),
        now = terminals().find((one) => one.address === address)?.status;
      if (now === last) its.isIn = true;
      else if (its.isIn && this.put.delete(address)) cx.notify();
    }
  }
  putIn(one, state, cx) {
    this.put.set(one.address, { state, isIn: false });
    this.trying("reach that session", cx, () => put(`sessions/${one.address}`, { state }));
  }
  begin() {
    const space = spaces().find((one) => one.active) ?? spaces()[0];
    run("tab.new", {
      name: "New session",
      argv: ["claude"],
      folder: `${home()}/Developer/shop`,
      ...(space && { space: space.id }),
    });
  }

  // ---- what loads

  setRead(id, mode, cx) {
    if (!mock || mode === (mock.modes[id] ?? "ok")) return;
    if (mode === "ok") delete mock.modes[id];
    else mock.modes[id] = mode;
    this.startOver(cx);
  }
  loadAll(cx) {
    for (const id of Object.keys(mock.modes)) delete mock.modes[id];
    this.startOver(cx);
  }
  startOver(cx) {
    // What they have already would stay on screen, so the panels start over and ask again.
    this.trying("change how that loads", cx, async () => {
      await this.forget();
      await put("ask", { reload: true });
    });
    cx.notify();
  }

  // ---- the look

  async side(dark) {
    const file = `${appHome()}/settings.json`,
      was = await readTextFile(file);
    await writeTextFile(
      file,
      `${JSON.stringify({ ...JSON.parse(was), appearance: dark ? "dark" : "light" }, null, 2)}\n`,
      was,
    );
  }
  wear({ name, light }, cx) {
    run("app.theme", { name });
    this.trying("change the theme", cx, () => this.side(!light));
  }

  render(cx) {
    if (checking()) return div();
    return this.motion.drawing(cx, () => {
      const t = dress(this.motion.on(theme(), cx)),
        { now, menus } = this,
        one = this.target(),
        dark = Boolean(settings().dark),
        off = READS.filter(({ id }) => mock?.modes[id]);
      const states = STATES.map(({ id, label }) => ({
        id: `mock-state-${id}`,
        label,
        checked: this.put.get(one?.address)?.state === id,
        line: id === STATES.at(-2).id,
        action: (cx) => this.putIn(one, id, cx),
      }));
      const reads = [
        ...READS.map(({ id, label }, i) => ({
          id: `mock-read-${id}`,
          label: div().text_color(t.foreground).child(label),
          line: i === READS.length - 1,
          end: switcher(`mock-read-${id}`, MODES, mock?.modes[id] ?? "ok", t, (mode, cx) => this.setRead(id, mode, cx)),
        })),
        // Always there, or the rows over it would move as one is set.
        {
          id: "mock-read-all",
          label: "Load everything again",
          ...(off.length && { action: (cx) => this.loadAll(cx) }),
        },
      ];
      const looks = themes()
        .filter(({ name }) => OUR_THEMES.includes(name))
        .map((its) => ({
          id: `mock-theme-${its.name}`,
          label: themeName(its.name),
          note: /light|dark/.test(its.name) ? null : its.light ? "light" : "dark",
          checked: COLORS.every((name) => its.colors[name] === theme()[name]),
          action: (cx) => this.wear(its, cx),
        }));
      const mark = h_flex()
        .id("mock-mark")
        .flex_none()
        .items_center()
        .px(6)
        .child(div().font_medium().text_color(t.foreground).child("Made up"))
        .map(tipOn(t, "mock-mark", "Nothing here is yours, and nothing you do here reaches your own work"));
      const words =
        this.said ??
        now.failed ??
        (now.busy ? `Setting up the ${DAYS.find(({ id }) => id === now.busy)?.named ?? "day"}…` : null);
      return (
        h_flex()
          .id("mock-strip")
          .size_full()
          .px(8)
          .gap(6)
          .items_center()
          .bg(mix(t.background, t.working, TINT))
          .border_t_1()
          .border_color(lookOf(t).line)
          .font_family(uiFont())
          .text_size(TEXT)
          .text_color(t.muted)
          .child(mark)
          .child(
            switcher(
              "mock-day",
              DAYS.map((day) => ({ ...day, off: Boolean(now.busy) })),
              DAYS.some(({ id }) => id === now.busy) ? now.busy : now.set,
              t,
              (set, cx) => {
                if (set === now.set) return;
                this.now = { ...now, busy: set };
                this.picked = null;
                this.trying("switch to that day", cx, () =>
                  put("ask", { set }).catch((error) => {
                    this.now = now;
                    throw error;
                  }),
                );
                cx.notify();
              },
            ),
          )
          .child(
            menus.reads.render(t, off.length ? `${off.length} not loading` : "Everything loads", reads, {
              width: 380,
              tip: "Make a page load forever or fail",
              tint: off.length ? t.selected : null,
            }),
          )
          .child(
            menus.theme.render(t, looks.find((one) => one.checked)?.label ?? (dark ? "Dark" : "Light"), looks, {
              width: 200,
              tip: "Theme",
            }),
          )
          .child(textButton("mock-parts", "Parts", t, () => openParts(), null, true))
          // After the rest, which a longer name would push along.
          .when(Boolean(one) && !now.busy, (e) =>
            e
              .child(div().flex_none().w(1).h(14).mx(4).bg(lookOf(t).line))
              .child(
                menus.session.render(
                  t,
                  div().max_w(180).truncate().child(nameFor(one)),
                  [
                    ...this.sessions().map((its) => ({
                      id: `mock-session-${its.address}`,
                      label: nameFor(its),
                      checked: its.address === one.address,
                      action: () => void (this.picked = its.address),
                    })),
                    { id: "mock-session-new", label: "Start a new one", action: () => this.begin() },
                  ].map((row, i, all) => ({ ...row, line: i === all.length - 2 })),
                  { width: 260, tip: "Which session to change" },
                ),
              )
              .child(
                menus.state.render(
                  t,
                  STATES.find(({ id }) => id === this.put.get(one.address)?.state)?.label ??
                    ALONE[one.status] ??
                    "State",
                  states,
                  {
                    width: 220,
                    tip: "What that session is doing",
                  },
                ),
              ),
          )
          // Last, since Herdr's notices come up over this corner.
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_color(now.failed && !this.said ? t.error_words : t.muted)
              .px(6)
              .child(words ?? ""),
          )
      );
    });
  }
}
